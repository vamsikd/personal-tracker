import type {
  BudgetConfig,
  Expense,
  ExpenseCategory,
  MerchantAlias,
  PaymentSource,
} from '../domain';

export interface ExpenseListFilter {
  startDate?: string; // YYYY-MM-DD inclusive
  endDate?: string; // YYYY-MM-DD inclusive
  includeDeleted?: boolean;
}

/**
 * Storage-agnostic contract for the Expense Tracker module (SPEC-02, ADR-0002).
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
}
