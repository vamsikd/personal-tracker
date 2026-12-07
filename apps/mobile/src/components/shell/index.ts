export { AppDrawer, type AppDrawerProps } from './AppDrawer';
export { AppLockOverlay } from './AppLockOverlay';
export { AppTopBar, type AppTopBarProps } from './AppTopBar';
export {
  getRegisteredModule,
  REGISTERED_MODULES,
  type RegisteredModule,
} from './moduleRegistry';
export {
  ModuleShell,
  type ModuleShellProps,
  type ModuleTabItem,
} from './ModuleShell';
export {
  ModuleTabIcon,
  type ModuleTabIconProps,
  useModuleTabScreenOptions,
} from './moduleTabs';
export {
  getWorkspaceModeMeta,
  resolveWorkspaceMode,
  type WorkspaceMode,
  type WorkspaceModeMeta,
} from './workspaceMode';
