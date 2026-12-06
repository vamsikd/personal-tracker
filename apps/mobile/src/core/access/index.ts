export { AccessProvider, useAccess } from './AccessProvider';
export { inviteRepository, type ResolveAccessResult } from './inviteRepository';
export { detectShareChanges, resolveModuleAccess } from './shareChangeDetector';
export { buildShareInviteId, sharingRepository } from './sharingRepository';
export {
  type AccessStatus,
  type InviteDoc,
  KNOWN_MODULES,
  type MemberDoc,
  type MemberStatus,
  MODULE_LABELS,
  type ModuleGrantDoc,
  type ModuleKey,
  type ModuleRolesMap,
  type OutgoingSharesByModule,
  type OutgoingShareSummary,
  type ResolvedModuleAccess,
  type ShareChangeItem,
  type ShareChangeKind,
  type SharedModuleMemberEntry,
  type SharedModulePointer,
  type SharedModulesMap,
  type ShareInviteDoc,
  type ShareInviteStatus,
  type ShareRole,
} from './types';
