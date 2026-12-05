import {
  KNOWN_MODULES,
  type MemberDoc,
  type ModuleKey,
  type ResolvedModuleAccess,
  type ShareChangeItem,
  type SharedModulesMap,
} from './types';

/**
 * Compares the previously acknowledged `sharedModules` snapshot against the latest server state.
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
 * Resolves the effective permission and target data space (`spaceOwnerUid`) for a module.
 */
export function resolveModuleAccess(params: {
  callerUid: string;
  isOwner: boolean;
  member: MemberDoc | null;
  moduleKey: ModuleKey;
}): ResolvedModuleAccess {
  const { callerUid, isOwner, member, moduleKey } = params;

  if (isOwner) {
    return {
      permission: 'owner',
      spaceOwnerUid: callerUid,
      isSharedSpace: false,
    };
  }

  if (!member || member.status !== 'active') {
    return {
      permission: 'none',
      spaceOwnerUid: callerUid,
      isSharedSpace: false,
    };
  }

  const sharedPointer = member.sharedModules[moduleKey];
  if (sharedPointer) {
    return {
      permission: sharedPointer.role,
      spaceOwnerUid: sharedPointer.ownerUid,
      isSharedSpace: sharedPointer.ownerUid !== callerUid,
    };
  }

  if (member.isolatedSpace) {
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
