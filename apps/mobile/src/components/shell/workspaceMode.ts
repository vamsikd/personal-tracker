import { type ResolvedModuleAccess } from '@/core/access';

export type WorkspaceMode = 'personal' | 'shared-owner' | 'shared-editor' | 'shared-viewer';

export interface WorkspaceModeMeta {
  label: string;
  isShared: boolean;
  tone: 'muted' | 'primary' | 'warning';
}

export function resolveWorkspaceMode(access: ResolvedModuleAccess): WorkspaceMode {
  if (access.isSharedSpace && access.permission === 'owner') {
    return 'shared-owner';
  }
  if (access.isSharedSpace && access.permission === 'editor') {
    return 'shared-editor';
  }
  if (access.isSharedSpace && access.permission === 'viewer') {
    return 'shared-viewer';
  }
  return 'personal';
}

export function getWorkspaceModeMeta(mode: WorkspaceMode, spaceName?: string): WorkspaceModeMeta {
  const prefix = spaceName?.trim() ? spaceName.trim() : 'Shared';
  if (mode === 'shared-owner') {
    return { label: `${prefix} · Owner`, isShared: true, tone: 'primary' };
  }
  if (mode === 'shared-editor') {
    return { label: `${prefix} · Editor`, isShared: true, tone: 'primary' };
  }
  if (mode === 'shared-viewer') {
    return { label: `${prefix} · Read-only`, isShared: true, tone: 'warning' };
  }
  return { label: 'Personal', isShared: false, tone: 'muted' };
}
