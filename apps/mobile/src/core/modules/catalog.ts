export const KNOWN_MODULES = ['expenses'] as const;
export type ModuleKey = (typeof KNOWN_MODULES)[number];

export interface ModuleCatalogEntry {
  key: ModuleKey;
  title: string;
  subtitle: string;
  route: '/(tabs)';
}

export const MODULE_CATALOG: Record<ModuleKey, ModuleCatalogEntry> = {
  expenses: {
    key: 'expenses',
    title: 'Expense Tracker',
    subtitle: 'Spending & monthly summaries',
    route: '/(tabs)',
  },
};

export const MODULE_LABELS: Record<ModuleKey, string> = {
  expenses: MODULE_CATALOG.expenses.title,
};
