import type { ModulePermission } from '@/core/domain';
import { KNOWN_MODULES, MODULE_LABELS, type ModuleKey } from '@/core/modules';

export { KNOWN_MODULES, MODULE_LABELS, type ModuleKey };

export type ShareRole = 'viewer' | 'editor';
export type MemberStatus = 'active' | 'revoked';
export type ShareInviteStatus = 'pending' | 'accepted' | 'declined' | 'revoked';

export interface SharedModulePointer {
  ownerUid: string;
  role: ShareRole;
  shareInviteId?: string;
  ownerEmail?: string;
  ownerDisplayName?: string;
  ownerPhotoUrl?: string;
  spaceName?: string;
}

export interface OutgoingShareSummary {
  activeCount: number;
  spaceName?: string;
}

export interface SharedModuleMemberEntry {
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  role: ShareRole;
}

export type OutgoingSharesByModule = Partial<Record<ModuleKey, OutgoingShareSummary>>;

export type SharedModulesMap = Partial<Record<ModuleKey, SharedModulePointer>>;
export type ModuleRolesMap = Partial<Record<ModuleKey, ShareRole>>;

export interface MemberDoc {
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  status: MemberStatus;
  sharedModules: SharedModulesMap;
  invitedByUid: string | null;
  invitedAt: string | null;
  onboardedAt: string;
  updatedAt: string;
}

export interface InviteDoc {
  emailLower: string;
  invitedByUid: string;
  createdAt: string;
}

export interface ShareInviteDoc {
  id: string;
  fromUid: string;
  fromEmail: string;
  fromDisplayName: string | null;
  fromPhotoUrl: string | null;
  toEmailLower: string;
  toUid: string | null;
  toDisplayName: string | null;
  toPhotoUrl: string | null;
  moduleKey: ModuleKey;
  role: ShareRole;
  spaceName: string | null;
  status: ShareInviteStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ModuleGrantDoc {
  granteeUid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  modules: ModuleRolesMap;
  grantedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type AccessStatus = 'loading' | 'active' | 'not-onboarded' | 'revoked' | 'error';

export type ShareChangeKind = 'granted' | 'role_changed' | 'revoked';

export interface ShareChangeItem {
  moduleKey: ModuleKey;
  kind: ShareChangeKind;
  previousRole: ShareRole | null;
  nextRole: ShareRole | null;
  ownerUid: string | null;
}

export interface ResolvedModuleAccess {
  permission: ModulePermission;
  spaceOwnerUid: string;
  isSharedSpace: boolean;
  ownerEmail?: string;
  shareInviteId?: string;
  spaceName?: string;
}
