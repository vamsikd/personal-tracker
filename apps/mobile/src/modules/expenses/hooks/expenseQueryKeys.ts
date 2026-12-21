export const expenseQueryKeys = {
  all: (spaceOwnerUid: string) => ['expenses', spaceOwnerUid] as const,
  list: (spaceOwnerUid: string, startDate?: string, endDate?: string) =>
    ['expenses', spaceOwnerUid, 'list', startDate ?? 'all', endDate ?? 'all'] as const,
  detail: (spaceOwnerUid: string, id: string) =>
    ['expenses', spaceOwnerUid, 'detail', id] as const,
  categories: (spaceOwnerUid: string) => ['expenses', spaceOwnerUid, 'categories'] as const,
  paymentSources: (spaceOwnerUid: string) =>
    ['expenses', spaceOwnerUid, 'paymentSources'] as const,
  aliases: (spaceOwnerUid: string) => ['expenses', spaceOwnerUid, 'aliases'] as const,
  budgets: (spaceOwnerUid: string) => ['expenses', spaceOwnerUid, 'budgets'] as const,
  allocationBuckets: (spaceOwnerUid: string) =>
    ['expenses', spaceOwnerUid, 'allocationBuckets'] as const,
  allocationEntries: (spaceOwnerUid: string) =>
    ['expenses', spaceOwnerUid, 'allocationEntries'] as const,
  monthlySnapshots: (spaceOwnerUid: string) =>
    ['expenses', spaceOwnerUid, 'monthlySnapshots'] as const,
  monthlySnapshot: (spaceOwnerUid: string, monthKey: string) =>
    ['expenses', spaceOwnerUid, 'monthlySnapshots', monthKey] as const,
  smsDrafts: (spaceOwnerUid: string) => ['expenses', spaceOwnerUid, 'smsDrafts'] as const,
  smsQueue: (userUid: string) => ['expenses', 'localSmsQueue', userUid] as const,
};
