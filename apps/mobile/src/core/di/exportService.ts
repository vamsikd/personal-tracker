import { buildCsvDocument, buildJsonBackup } from '@/core/export';
import type {
  AllocationBucket,
  AllocationEntry,
  BudgetConfig,
  Expense,
  ExpenseCategory,
  MerchantAlias,
  MonthlyBalanceSnapshot,
  PaymentSource,
} from '@/modules/expenses/domain';

import { repositories } from './repositories';

export interface ExpensesExportBundle {
  exportedAt: string;
  schemaVersion: number;
  spaceOwnerUid: string;
  expenses: Expense[];
  categories: ExpenseCategory[];
  paymentSources: PaymentSource[];
  merchantAliases: MerchantAlias[];
  budgets: BudgetConfig | null;
  allocationBuckets: AllocationBucket[];
  allocationEntries: AllocationEntry[];
  monthlySnapshots: MonthlyBalanceSnapshot[];
}

export async function loadExpensesExportBundle(
  spaceOwnerUid: string,
): Promise<ExpensesExportBundle> {
  const [
    expenses,
    categories,
    paymentSources,
    merchantAliases,
    budgets,
    allocationBuckets,
    allocationEntries,
    monthlySnapshots,
  ] = await Promise.all([
    repositories.expenses.listExpenses(spaceOwnerUid),
    repositories.expenses.listCategories(spaceOwnerUid),
    repositories.expenses.listPaymentSources(spaceOwnerUid),
    repositories.expenses.listMerchantAliases(spaceOwnerUid),
    repositories.expenses.getBudgetConfig(spaceOwnerUid),
    repositories.expenses.listAllocationBuckets(spaceOwnerUid),
    repositories.expenses.listAllocationEntries(spaceOwnerUid),
    repositories.expenses.listMonthlySnapshots(spaceOwnerUid),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: 1,
    spaceOwnerUid,
    expenses,
    categories,
    paymentSources,
    merchantAliases,
    budgets,
    allocationBuckets,
    allocationEntries,
    monthlySnapshots,
  };
}

export function formatExpensesBundleAsJson(bundle: ExpensesExportBundle): string {
  return buildJsonBackup(bundle);
}

export function formatExpensesBundleAsCsv(bundle: ExpensesExportBundle): string {
  const headers = [
    'Date',
    'Type',
    'Amount (INR)',
    'Amount (Paise)',
    'Category',
    'Subcategory',
    'Merchant',
    'Notes',
    'Description',
    'Payment Source',
    'Card Last 4',
    'Advance Direction',
    'Investment Direction',
    'Counterparty',
    'Receivable Status',
    'Linked Transaction ID',
    'Entry Method',
    'Created By UID',
    'ID',
  ] as const;

  const rows = bundle.expenses.map((item) => [
    item.transactionDate,
    item.type,
    (item.amountPaise / 100).toFixed(2),
    item.amountPaise,
    item.categoryName,
    item.subcategory ?? null,
    item.merchant,
    item.notes,
    item.description ?? null,
    item.paymentSourceName,
    item.cardLastFour,
    item.type === 'advance' ? item.advanceDirection : null,
    item.type === 'investment' ? (item.investmentDirection ?? 'out') : null,
    (item.type === 'expense' || item.type === 'advance') && item.receivable
      ? item.receivable.counterpartyName
      : null,
    (item.type === 'expense' || item.type === 'advance') && item.receivable
      ? item.receivable.status
      : null,
    item.type === 'refund' || item.type === 'advance' ? (item.linkedTransactionId ?? null) : null,
    item.entryMethod,
    item.createdByUid,
    item.id,
  ]);

  return buildCsvDocument(headers, rows);
}
