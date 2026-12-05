import { type ResolvedModuleAccess } from '@/core/access';

export type WorkspaceMode = 'personal' | 'family-editor' | 'family-viewer';

export interface WorkspaceModeMeta {
  label: string;
  isFamily: boolean;
  tone: 'muted' | 'primary' | 'warning';
}

export function resolveWorkspaceMode(access: ResolvedModuleAccess): WorkspaceMode {
  if (access.isSharedSpace && access.permission === 'editor') {
    return 'family-editor';
  }
  if (access.isSharedSpace && access.permission === 'viewer') {
    return 'family-viewer';
  }
  return 'personal';
}

export function getWorkspaceModeMeta(mode: WorkspaceMode): WorkspaceModeMeta {
  if (mode === 'family-editor') {
    return { label: 'Family · Editor', isFamily: true, tone: 'primary' };
  }
  if (mode === 'family-viewer') {
    return { label: 'Family · Read-only', isFamily: true, tone: 'warning' };
  }
  return { label: 'Personal', isFamily: false, tone: 'muted' };
}
