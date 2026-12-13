import { buildCsvDocument, buildJsonBackup } from '@/core/export';
import type {
  BudgetConfig,
  Expense,
  ExpenseCategory,
  MerchantAlias,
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
}

export async function loadExpensesExportBundle(
  spaceOwnerUid: string,
): Promise<ExpensesExportBundle> {
  const [expenses, categories, paymentSources, merchantAliases, budgets] = await Promise.all([
    repositories.expenses.listExpenses(spaceOwnerUid),
    repositories.expenses.listCategories(spaceOwnerUid),
    repositories.expenses.listPaymentSources(spaceOwnerUid),
    repositories.expenses.listMerchantAliases(spaceOwnerUid),
    repositories.expenses.getBudgetConfig(spaceOwnerUid),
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
    item.entryMethod,
    item.createdByUid,
    item.id,
  ]);

  return buildCsvDocument(headers, rows);
}
