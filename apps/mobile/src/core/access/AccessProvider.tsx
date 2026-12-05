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

import { accessRepository } from './accessRepository';
import { detectShareChanges, resolveModuleAccess } from './shareChangeDetector';
import {
  type AccessStatus,
  type MemberDoc,
  type ModuleKey,
  type ResolvedModuleAccess,
  type ShareChangeItem,
  type SharedModulesMap,
} from './types';

function getSnapshotStorageKey(uid: string): string {
  return `personal-tracker.access.sharedModules.${uid}`;
}

interface AccessContextValue {
  status: AccessStatus;
  member: MemberDoc | null;
  isOwner: boolean;
  ownerUid: string | null;
  accessError: string | null;
  pendingShareChanges: ShareChangeItem[];
  refreshAccess: () => Promise<void>;
  acknowledgeShareChanges: () => Promise<void>;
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
      const result = await accessRepository.resolveMemberAccess(user, ownerUid);
      if (result.status === 'not-onboarded') {
        setMember(null);
        setStatus('not-onboarded');
        return;
      }

      if (result.status === 'revoked') {
        setMember(result.member);
        setStatus('revoked');
        queryClient.clear();
        return;
      }

      setMember(result.member);
      setStatus('active');
      latestSharedRef.current = result.member.sharedModules;

      if (user.uid !== ownerUid) {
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

  // Single-read foreground resume check for mid-flight share grants/changes/revocations (ADR-0003 §4).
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

  const effectiveStatus: AccessStatus = user ? status : 'loading';
  const effectiveMember: MemberDoc | null = user ? member : null;
  const effectiveError: string | null = user ? accessError : null;
  const effectivePendingChanges: ShareChangeItem[] = useMemo(
    () => (user ? pendingShareChanges : []),
    [pendingShareChanges, user],
  );

  const getModuleAccess = useCallback(
    (moduleKey: ModuleKey): ResolvedModuleAccess => {
      return resolveModuleAccess({
        callerUid: user?.uid ?? '',
        isOwner,
        member: effectiveMember,
        moduleKey,
      });
    },
    [effectiveMember, isOwner, user?.uid],
  );

  const value = useMemo<AccessContextValue>(
    () => ({
      status: effectiveStatus,
      member: effectiveMember,
      isOwner,
      ownerUid,
      accessError: effectiveError,
      pendingShareChanges: effectivePendingChanges,
      refreshAccess,
      acknowledgeShareChanges,
      getModuleAccess,
    }),
    [
      effectiveStatus,
      effectiveMember,
      isOwner,
      ownerUid,
      effectiveError,
      effectivePendingChanges,
      refreshAccess,
      acknowledgeShareChanges,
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
