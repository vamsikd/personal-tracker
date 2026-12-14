import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/core/auth';
import { getEnvConfigResult } from '@/core/config';
import {
  DEFAULT_NOTIFICATION_CHANNEL_ID,
  sendLocalNotification,
} from '@/core/notifications';
import { syncNativeActiveExpenseSpaceOwnerUid } from '@/core/sms';

import { inviteRepository } from './inviteRepository';
import {
  detectShareChanges,
  resolveModuleAccess,
  resolveNativeSmsSpaceOwnerUid,
} from './shareChangeDetector';
import { sharingRepository } from './sharingRepository';
import {
  type AccessStatus,
  type MemberDoc,
  MODULE_LABELS,
  type ModuleKey,
  type OutgoingSharesByModule,
  type ResolvedModuleAccess,
  type ShareChangeItem,
  type SharedModulesMap,
  type ShareInviteDoc,
} from './types';

function summarizeOutgoingShares(invites: ShareInviteDoc[]): OutgoingSharesByModule {
  const summary: OutgoingSharesByModule = {};
  for (const invite of invites) {
    if (invite.status !== 'accepted') {
      continue;
    }
    const prev = summary[invite.moduleKey];
    summary[invite.moduleKey] = {
      activeCount: (prev?.activeCount ?? 0) + 1,
      spaceName: prev?.spaceName ?? invite.spaceName ?? undefined,
    };
  }
  return summary;
}

function getSnapshotStorageKey(uid: string): string {
  return `personal-tracker.access.sharedModules.${uid}`;
}

function getNotifiedShareEventsKey(uid: string): string {
  return `personal-tracker.access.notifiedShares.v1.${uid}`;
}

interface AccessContextValue {
  status: AccessStatus;
  member: MemberDoc | null;
  isOwner: boolean;
  ownerUid: string | null;
  accessError: string | null;
  pendingShareChanges: ShareChangeItem[];
  pendingIncomingShares: ShareInviteDoc[];
  acceptedOutgoingShares: ShareInviteDoc[];
  refreshAccess: () => Promise<void>;
  acknowledgeShareChanges: () => Promise<void>;
  acceptIncomingShare: (invite: ShareInviteDoc) => Promise<void>;
  declineIncomingShare: (invite: ShareInviteDoc) => Promise<void>;
  leaveSharedModule: (moduleKey: ModuleKey) => Promise<void>;
  getModuleAccess: (moduleKey: ModuleKey) => ResolvedModuleAccess;
}

const AccessContext = createContext<AccessContextValue | null>(null);

export function AccessProvider({ children }: { children: React.ReactNode }) {
  const { user, isInitializing } = useAuth();
  const queryClient = useQueryClient();

  const envResult = getEnvConfigResult();
  const ownerUid = envResult.ok ? envResult.config.ownerUid : null;
  const isOwner = Boolean(user && ownerUid && user.uid === ownerUid);

  const [status, setStatus] = useState<AccessStatus>('loading');
  const [member, setMember] = useState<MemberDoc | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [pendingShareChanges, setPendingShareChanges] = useState<ShareChangeItem[]>([]);
  const [pendingIncomingShares, setPendingIncomingShares] = useState<ShareInviteDoc[]>([]);
  const [acceptedOutgoingShares, setAcceptedOutgoingShares] = useState<ShareInviteDoc[]>([]);
  const [outgoingSharesByModule, setOutgoingSharesByModule] = useState<OutgoingSharesByModule>({});
  const latestSharedRef = useRef<SharedModulesMap>({});
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  const loadPreviousSnapshot = useCallback(async (uid: string): Promise<SharedModulesMap | null> => {
    try {
      const raw = await AsyncStorage.getItem(getSnapshotStorageKey(uid));
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as SharedModulesMap;
    } catch {
      return null;
    }
  }, []);

  const persistSnapshot = useCallback(async (uid: string, snapshot: SharedModulesMap) => {
    try {
      await AsyncStorage.setItem(getSnapshotStorageKey(uid), JSON.stringify(snapshot));
    } catch {
      // Ignore storage persistence failures; in-memory state still reflects latest server doc.
    }
  }, []);

  const refreshAccess = useCallback(async () => {
    if (!user) {
      setMember(null);
      setStatus('loading');
      setAccessError(null);
      setPendingShareChanges([]);
      setPendingIncomingShares([]);
      setAcceptedOutgoingShares([]);
      setOutgoingSharesByModule({});
      return;
    }

    if (!ownerUid) {
      setStatus('error');
      setAccessError(
        'Missing EXPO_PUBLIC_OWNER_UID configuration. Copy apps/mobile/.env.example to apps/mobile/.env.',
      );
      return;
    }

    setAccessError(null);

    try {
      const result = await inviteRepository.resolveMemberAccess(user, ownerUid);
      if (result.status === 'not-onboarded') {
        setMember(null);
        setPendingIncomingShares([]);
        setAcceptedOutgoingShares([]);
        setOutgoingSharesByModule({});
        setStatus('not-onboarded');
        return;
      }

      if (result.status === 'revoked') {
        setMember(result.member);
        setPendingIncomingShares([]);
        setAcceptedOutgoingShares([]);
        setOutgoingSharesByModule({});
        setStatus('revoked');
        queryClient.clear();
        return;
      }

      setMember(result.member);
      setStatus('active');
      latestSharedRef.current = result.member.sharedModules;

      const previousSnapshot = await loadPreviousSnapshot(user.uid);
      if (previousSnapshot === null) {
        await persistSnapshot(user.uid, result.member.sharedModules);
      } else {
        const changes = detectShareChanges(previousSnapshot, result.member.sharedModules);
        if (changes.length > 0) {
          queryClient.clear();
          setPendingShareChanges(changes);
        }
      }

      try {
        const [incoming, outgoing] = await Promise.all([
          sharingRepository.listIncomingShareInvites(user.email),
          sharingRepository.listOutgoingShareInvites(user.uid),
        ]);
        const nextPendingIncoming = incoming.filter((item) => item.status === 'pending');
        const nextAcceptedOutgoing = outgoing.filter((item) => item.status === 'accepted');
        setPendingIncomingShares(nextPendingIncoming);
        setAcceptedOutgoingShares(nextAcceptedOutgoing);
        setOutgoingSharesByModule(summarizeOutgoingShares(outgoing));

        // Notify locally once per newly received invite or newly accepted outgoing share.
        try {
          const rawNotified = await AsyncStorage.getItem(getNotifiedShareEventsKey(user.uid));
          const notifiedSet = new Set<string>(
            rawNotified ? (JSON.parse(rawNotified) as string[]) : [],
          );
          let mutated = false;

          for (const invite of nextAcceptedOutgoing) {
            const eventKey = `accepted:${invite.id}:${invite.updatedAt}`;
            if (!notifiedSet.has(eventKey)) {
              notifiedSet.add(eventKey);
              mutated = true;
              const recipient = invite.toDisplayName ?? invite.toEmailLower;
              void sendLocalNotification({
                title: `${MODULE_LABELS[invite.moduleKey]} share accepted`,
                body: `${recipient} joined your shared space as ${invite.role === 'editor' ? 'Editor' : 'Read-only'}.`,
                channelId: DEFAULT_NOTIFICATION_CHANNEL_ID,
              }).catch(() => undefined);
            }
          }

          for (const invite of nextPendingIncoming) {
            const eventKey = `incoming:${invite.id}`;
            if (!notifiedSet.has(eventKey)) {
              notifiedSet.add(eventKey);
              mutated = true;
              const sender = invite.fromDisplayName ?? invite.fromEmail;
              void sendLocalNotification({
                title: `Share invite: ${MODULE_LABELS[invite.moduleKey]}`,
                body: `${sender} invited you as ${invite.role === 'editor' ? 'Editor' : 'Read-only'}.`,
                channelId: DEFAULT_NOTIFICATION_CHANNEL_ID,
              }).catch(() => undefined);
            }
          }

          if (mutated) {
            await AsyncStorage.setItem(
              getNotifiedShareEventsKey(user.uid),
              JSON.stringify(Array.from(notifiedSet).slice(-100)),
            );
          }
        } catch {
          // Ignore notification tracking errors.
        }
      } catch {
        // Non-blocking: module access stays active even if share checks fail offline.
      }
    } catch (error) {
      setStatus('error');
      setAccessError(
        error instanceof Error ? error.message : 'Unable to verify account access right now.',
      );
    }
  }, [loadPreviousSnapshot, ownerUid, persistSnapshot, queryClient, user]);

  useEffect(() => {
    if (isInitializing || !user) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        return refreshAccess();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isInitializing, refreshAccess, user]);

  // Foreground resume reconciliation for share role changes, revocations, and incoming share offers (ADR-0004).
  useEffect(() => {
    if (!user) {
      return;
    }
    const subscription = AppState.addEventListener('change', (nextState) => {
      const wasBackground =
        appStateRef.current === 'background' || appStateRef.current === 'inactive';
      appStateRef.current = nextState;
      if (wasBackground && nextState === 'active') {
        void refreshAccess();
      }
    });
    return () => subscription.remove();
  }, [refreshAccess, user]);

  const acknowledgeShareChanges = useCallback(async () => {
    if (user) {
      await persistSnapshot(user.uid, latestSharedRef.current);
    }
    setPendingShareChanges([]);
  }, [persistSnapshot, user]);

  const acceptIncomingShare = useCallback(
    async (invite: ShareInviteDoc) => {
      if (!user || !member) {
        throw new Error('Must be signed in as an active member to accept a share.');
      }
      const nextSharedModules = await sharingRepository.acceptShareInvite({
        user,
        member,
        invite,
      });
      latestSharedRef.current = nextSharedModules;
      await persistSnapshot(user.uid, nextSharedModules);
      setMember((prev) =>
        prev
          ? {
              ...prev,
              sharedModules: nextSharedModules,
              updatedAt: new Date().toISOString(),
            }
          : prev,
      );
      setPendingIncomingShares((prev) => prev.filter((item) => item.id !== invite.id));
      queryClient.clear();
    },
    [member, persistSnapshot, queryClient, user],
  );

  const declineIncomingShare = useCallback(
    async (invite: ShareInviteDoc) => {
      if (!user) {
        throw new Error('Must be signed in to decline a share.');
      }
      await sharingRepository.declineShareInvite({ user, invite });
      setPendingIncomingShares((prev) => prev.filter((item) => item.id !== invite.id));
    },
    [user],
  );

  const leaveSharedModule = useCallback(
    async (moduleKey: ModuleKey) => {
      if (!user || !member) {
        throw new Error('Must be signed in as an active member to leave a share.');
      }
      const nextSharedModules = await sharingRepository.leaveSharedModule({
        user,
        member,
        moduleKey,
      });
      latestSharedRef.current = nextSharedModules;
      await persistSnapshot(user.uid, nextSharedModules);
      setMember((prev) =>
        prev
          ? {
              ...prev,
              sharedModules: nextSharedModules,
              updatedAt: new Date().toISOString(),
            }
          : prev,
      );
      queryClient.clear();
    },
    [member, persistSnapshot, queryClient, user],
  );

  const effectiveStatus: AccessStatus = user ? status : 'loading';
  const effectiveMember: MemberDoc | null = user ? member : null;
  const effectiveError: string | null = user ? accessError : null;
  const effectivePendingChanges: ShareChangeItem[] = useMemo(
    () => (user ? pendingShareChanges : []),
    [pendingShareChanges, user],
  );
  const effectivePendingIncoming: ShareInviteDoc[] = useMemo(
    () => (user ? pendingIncomingShares : []),
    [pendingIncomingShares, user],
  );
  const effectiveAcceptedOutgoing: ShareInviteDoc[] = useMemo(
    () => (user ? acceptedOutgoingShares : []),
    [acceptedOutgoingShares, user],
  );

  const effectiveOutgoingShares: OutgoingSharesByModule = useMemo(
    () => (user ? outgoingSharesByModule : {}),
    [outgoingSharesByModule, user],
  );

  const getModuleAccess = useCallback(
    (moduleKey: ModuleKey): ResolvedModuleAccess => {
      return resolveModuleAccess({
        callerUid: user?.uid ?? '',
        isOwner,
        member: effectiveMember,
        moduleKey,
        outgoingShares: effectiveOutgoingShares,
      });
    },
    [effectiveMember, effectiveOutgoingShares, isOwner, user?.uid],
  );

  useEffect(() => {
    const nextOwnerUid = resolveNativeSmsSpaceOwnerUid({
      isInitializing,
      hasUser: Boolean(user),
      status: effectiveStatus,
      expenseAccess: getModuleAccess('expenses'),
    });
    if (nextOwnerUid !== undefined) {
      syncNativeActiveExpenseSpaceOwnerUid(nextOwnerUid);
    }
  }, [effectiveStatus, getModuleAccess, isInitializing, user]);

  const value = useMemo<AccessContextValue>(
    () => ({
      status: effectiveStatus,
      member: effectiveMember,
      isOwner,
      ownerUid,
      accessError: effectiveError,
      pendingShareChanges: effectivePendingChanges,
      pendingIncomingShares: effectivePendingIncoming,
      acceptedOutgoingShares: effectiveAcceptedOutgoing,
      refreshAccess,
      acknowledgeShareChanges,
      acceptIncomingShare,
      declineIncomingShare,
      leaveSharedModule,
      getModuleAccess,
    }),
    [
      effectiveStatus,
      effectiveMember,
      isOwner,
      ownerUid,
      effectiveError,
      effectivePendingChanges,
      effectivePendingIncoming,
      effectiveAcceptedOutgoing,
      refreshAccess,
      acknowledgeShareChanges,
      acceptIncomingShare,
      declineIncomingShare,
      leaveSharedModule,
      getModuleAccess,
    ],
  );

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess(): AccessContextValue {
  const ctx = useContext(AccessContext);
  if (!ctx) {
    throw new Error('useAccess must be used within AccessProvider');
  }
  return ctx;
}
