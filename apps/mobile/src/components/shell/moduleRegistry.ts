import { Wallet } from 'lucide-react-native';

import { type ModuleKey } from '@/core/access';

export interface RegisteredModule {
  key: ModuleKey;
  title: string;
  subtitle: string;
  route: '/(tabs)';
  Icon: typeof Wallet;
}

export const REGISTERED_MODULES: readonly RegisteredModule[] = [
  {
    key: 'expenses',
    title: 'Expense Tracker',
    subtitle: 'Spending & monthly summaries',
    route: '/(tabs)',
    Icon: Wallet,
  },
];

export function getRegisteredModule(key: ModuleKey): RegisteredModule | undefined {
  return REGISTERED_MODULES.find((mod) => mod.key === key);
}
