export { AccessProvider, useAccess } from './AccessProvider';
export { accessRepository, type ResolveAccessResult, setModuleRole } from './accessRepository';
export { detectShareChanges, resolveModuleAccess } from './shareChangeDetector';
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
  type ResolvedModuleAccess,
  type ShareChangeItem,
  type ShareChangeKind,
  type SharedModulePointer,
  type SharedModulesMap,
  type ShareRole,
} from './types';
