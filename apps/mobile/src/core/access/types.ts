import type { ModulePermission } from '@/core/domain';

export const KNOWN_MODULES = ['expenses'] as const;
export type ModuleKey = (typeof KNOWN_MODULES)[number];

export const MODULE_LABELS: Record<ModuleKey, string> = {
  expenses: 'Expense Tracker',
};

export type ShareRole = 'viewer' | 'editor';
export type MemberStatus = 'active' | 'revoked';

export interface SharedModulePointer {
  ownerUid: string;
  role: ShareRole;
}

export type SharedModulesMap = Partial<Record<ModuleKey, SharedModulePointer>>;
export type ModuleRolesMap = Partial<Record<ModuleKey, ShareRole>>;

export interface MemberDoc {
  uid: string;
  email: string;
  displayName: string | null;
  status: MemberStatus;
  isolatedSpace: boolean;
  sharedModules: SharedModulesMap;
  onboardedAt: string;
  updatedAt: string;
}

export interface InviteDoc {
  emailLower: string;
  targetOwnerUid: string | null;
  modules: ModuleRolesMap;
  invitedByUid: string;
  createdAt: string;
}

export interface ModuleGrantDoc {
  granteeUid: string;
  email: string;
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
}
