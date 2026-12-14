import {
  type AccessStatus,
  KNOWN_MODULES,
  type MemberDoc,
  type ModuleKey,
  type OutgoingSharesByModule,
  type ResolvedModuleAccess,
  type ShareChangeItem,
  type SharedModulesMap,
} from './types';

/**
 * Compares the previously acknowledged `sharedModules` snapshot against the latest reconciled server state.
 * Returns `[]` on initial onboarding (`previous === null`) so first-time users do not see
 * a spurious mid-flight change dialog.
 */
export function detectShareChanges(
  previous: SharedModulesMap | null,
  current: SharedModulesMap,
): ShareChangeItem[] {
  if (previous === null) {
    return [];
  }

  const changes: ShareChangeItem[] = [];

  for (const moduleKey of KNOWN_MODULES) {
    const prev = previous[moduleKey];
    const next = current[moduleKey];

    if (!prev && next) {
      changes.push({
        moduleKey,
        kind: 'granted',
        previousRole: null,
        nextRole: next.role,
        ownerUid: next.ownerUid,
      });
    } else if (prev && !next) {
      changes.push({
        moduleKey,
        kind: 'revoked',
        previousRole: prev.role,
        nextRole: null,
        ownerUid: prev.ownerUid,
      });
    } else if (prev && next && (prev.role !== next.role || prev.ownerUid !== next.ownerUid)) {
      changes.push({
        moduleKey,
        kind: 'role_changed',
        previousRole: prev.role,
        nextRole: next.role,
        ownerUid: next.ownerUid,
      });
    }
  }

  return changes;
}

/**
 * Resolves the effective permission and target data space (`spaceOwnerUid`) for a module (ADR-0004).
 * Every active member owns their personal `users/{callerUid}/*` space by default unless
 * they have accepted a peer-to-peer share pointer for that module.
 */
export function resolveModuleAccess(params: {
  callerUid: string;
  isOwner: boolean;
  member: MemberDoc | null;
  moduleKey: ModuleKey;
  outgoingShares?: OutgoingSharesByModule;
}): ResolvedModuleAccess {
  const { callerUid, isOwner, member, moduleKey, outgoingShares } = params;

  if (!member) {
    if (isOwner) {
      return {
        permission: 'owner',
        spaceOwnerUid: callerUid,
        isSharedSpace: false,
      };
    }
    return {
      permission: 'none',
      spaceOwnerUid: callerUid,
      isSharedSpace: false,
    };
  }

  if (member.status !== 'active') {
    return {
      permission: 'none',
      spaceOwnerUid: callerUid,
      isSharedSpace: false,
    };
  }

  const sharedPointer = member.sharedModules[moduleKey];
  if (sharedPointer && sharedPointer.ownerUid !== callerUid) {
    return {
      permission: sharedPointer.role,
      spaceOwnerUid: sharedPointer.ownerUid,
      isSharedSpace: true,
      ownerEmail: sharedPointer.ownerEmail,
      shareInviteId: sharedPointer.shareInviteId,
      spaceName: sharedPointer.spaceName,
    };
  }

  const outgoingSummary = outgoingShares?.[moduleKey];
  if (outgoingSummary && outgoingSummary.activeCount > 0) {
    return {
      permission: 'owner',
      spaceOwnerUid: callerUid,
      isSharedSpace: true,
      spaceName: outgoingSummary.spaceName,
    };
  }

  return {
    permission: 'owner',
    spaceOwnerUid: callerUid,
    isSharedSpace: false,
  };
}

/**
 * Resolves what `activeExpenseSpaceOwnerUid` should be synced to native Android prefs
 * for background SMS WorkManager sync (BOW-11):
 * - Returns `undefined` while initializing or transiently offline (`loading`/`error`) so existing
 *   cached prefs are preserved across cold starts.
 * - Returns `null` when signed out, unboarded, revoked, or lacking Expenses access.
 * - Returns `spaceOwnerUid` when active with `owner`, `editor`, or `viewer` access.
 */
export function resolveNativeSmsSpaceOwnerUid(params: {
  isInitializing: boolean;
  hasUser: boolean;
  status: AccessStatus;
  expenseAccess: ResolvedModuleAccess;
}): string | null | undefined {
  if (params.isInitializing) {
    return undefined;
  }
  if (!params.hasUser || params.status === 'revoked' || params.status === 'not-onboarded') {
    return null;
  }
  if (params.status !== 'active') {
    return undefined;
  }
  const { permission, spaceOwnerUid } = params.expenseAccess;
  if (
    (permission === 'owner' || permission === 'editor' || permission === 'viewer') &&
    spaceOwnerUid
  ) {
    return spaceOwnerUid;
  }
  return null;
}
