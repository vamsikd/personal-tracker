import { Wallet } from 'lucide-react-native';

import { KNOWN_MODULES, MODULE_CATALOG, type ModuleCatalogEntry, type ModuleKey } from '@/core/modules';

const MODULE_ICONS: Record<ModuleKey, typeof Wallet> = {
  expenses: Wallet,
};

export interface RegisteredModule extends ModuleCatalogEntry {
  Icon: typeof Wallet;
}

export const REGISTERED_MODULES: readonly RegisteredModule[] = KNOWN_MODULES.map((key) => ({
  ...MODULE_CATALOG[key],
  Icon: MODULE_ICONS[key],
}));

export function getRegisteredModule(key: ModuleKey): RegisteredModule | undefined {
  return REGISTERED_MODULES.find((mod) => mod.key === key);
}
