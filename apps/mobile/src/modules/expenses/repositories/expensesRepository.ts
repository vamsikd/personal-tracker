import type {
  AllocationBucket,
  AllocationEntry,
  BudgetConfig,
  Expense,
  ExpenseCategory,
  MerchantAlias,
  MonthlyBalanceSnapshot,
  PaymentSource,
  SmsDraft,
} from '../domain';

export interface ExpenseListFilter {
  startDate?: string; // YYYY-MM-DD inclusive
  endDate?: string; // YYYY-MM-DD inclusive
  includeDeleted?: boolean;
}

export interface AllocationEntryListFilter {
  monthKey?: string; // YYYY-MM
  bucketId?: string;
  includeDeleted?: boolean;
}

export interface CloseMonthCarryForwardOptions {
  upsertEntries?: readonly AllocationEntry[];
  obsoleteEntryIds?: readonly string[];
}

/**
 * Storage-agnostic contract for the Expense Tracker module (SPEC-02, ADR-0002, ADR-0006).
 * All methods are Promise-based and reject only with `RepositoryError`.
 */
export interface ExpensesRepository {
  // Transactions
  listExpenses(spaceOwnerUid: string, filter?: ExpenseListFilter): Promise<Expense[]>;
  getExpenseById(spaceOwnerUid: string, id: string): Promise<Expense | null>;
  findBySmsHash(spaceOwnerUid: string, smsMessageHash: string): Promise<Expense | null>;
  createExpense(spaceOwnerUid: string, input: Expense): Promise<Expense>;
  updateExpense(spaceOwnerUid: string, input: Expense): Promise<Expense>;
  removeExpense(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void>;
  writeOffReceivable(
    spaceOwnerUid: string,
    parentId: string,
    actorUid: string,
    nowIso: string,
  ): Promise<Expense>;

  // Shared SMS In Review queue (ephemeral invite-queue lifecycle: hard-deleted on Approve/Dismiss)
  listSmsDrafts(spaceOwnerUid: string): Promise<SmsDraft[]>;
  subscribeSmsDrafts?(
    spaceOwnerUid: string,
    onUpdate: (drafts: SmsDraft[]) => void,
    onError?: (error: Error) => void,
  ): () => void;
  upsertSmsDrafts(spaceOwnerUid: string, drafts: readonly SmsDraft[]): Promise<void>;
  approveSmsDraft(spaceOwnerUid: string, smsMessageHash: string, expense: Expense): Promise<Expense>;
  dismissSmsDraft(
    spaceOwnerUid: string,
    smsMessageHash: string,
    actorUid: string,
    nowIso: string,
  ): Promise<void>;
  listDismissedSmsHashes(spaceOwnerUid: string): Promise<string[]>;

  // Module configuration collections (scoped to spaceOwnerUid)
  listCategories(spaceOwnerUid: string): Promise<ExpenseCategory[]>;
  upsertCategory(spaceOwnerUid: string, category: ExpenseCategory): Promise<ExpenseCategory>;

  listPaymentSources(spaceOwnerUid: string): Promise<PaymentSource[]>;
  upsertPaymentSource(spaceOwnerUid: string, source: PaymentSource): Promise<PaymentSource>;

  listMerchantAliases(spaceOwnerUid: string): Promise<MerchantAlias[]>;
  upsertMerchantAlias(spaceOwnerUid: string, alias: MerchantAlias): Promise<MerchantAlias>;
  removeMerchantAlias(
    spaceOwnerUid: string,
    normalizedAlias: string,
    updatedAt: string,
  ): Promise<void>;

  getBudgetConfig(spaceOwnerUid: string): Promise<BudgetConfig | null>;
  saveBudgetConfig(spaceOwnerUid: string, config: BudgetConfig): Promise<BudgetConfig>;

  // Virtual Allocations, Stateful Ledger & Monthly Balance Snapshots (BOW-14, BOW-15)
  listAllocationBuckets(spaceOwnerUid: string): Promise<AllocationBucket[]>;
  upsertAllocationBucket(
    spaceOwnerUid: string,
    bucket: AllocationBucket,
  ): Promise<AllocationBucket>;
  listAllocationEntries(
    spaceOwnerUid: string,
    filter?: AllocationEntryListFilter,
  ): Promise<AllocationEntry[]>;
  upsertAllocationEntry(spaceOwnerUid: string, entry: AllocationEntry): Promise<AllocationEntry>;
  removeAllocationEntry(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void>;
  saveAllocationTransferPair(
    spaceOwnerUid: string,
    outEntry: AllocationEntry,
    inEntry: AllocationEntry,
  ): Promise<{ out: AllocationEntry; in: AllocationEntry }>;
  removeAllocationTransferPair(
    spaceOwnerUid: string,
    outId: string,
    inId: string,
    updatedAt: string,
  ): Promise<void>;
  getMonthlySnapshot(
    spaceOwnerUid: string,
    monthKey: string,
  ): Promise<MonthlyBalanceSnapshot | null>;
  listMonthlySnapshots(spaceOwnerUid: string): Promise<MonthlyBalanceSnapshot[]>;
  saveMonthlySnapshot(
    spaceOwnerUid: string,
    snapshot: MonthlyBalanceSnapshot,
  ): Promise<MonthlyBalanceSnapshot>;
  closeMonthAndCarryForward(
    spaceOwnerUid: string,
    currentMonthSnapshot: MonthlyBalanceSnapshot,
    nextMonthSnapshot: MonthlyBalanceSnapshot,
    options?: CloseMonthCarryForwardOptions,
  ): Promise<{ current: MonthlyBalanceSnapshot; next: MonthlyBalanceSnapshot }>;
}
