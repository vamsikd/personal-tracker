import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from '@react-native-firebase/firestore';

import { RepositoryError } from '@/core/domain';
import { getFirebaseFirestore } from '@/core/firebase';

import {
  type BudgetConfig,
  budgetConfigSchema,
  type Expense,
  type ExpenseCategory,
  expenseCategorySchema,
  expenseSchema,
  type MerchantAlias,
  merchantAliasSchema,
  type PaymentSource,
  paymentSourceSchema,
} from '../domain';

import type { ExpenseListFilter, ExpensesRepository } from './expensesRepository';

const BUDGETS_DOC_ID = 'budgets';

function mapFirestoreError(error: unknown, fallbackMessage: string): RepositoryError {
  if (error instanceof RepositoryError) {
    return error;
  }
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : fallbackMessage;

  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return new RepositoryError('unauthorized', message, error);
  }
  if (code.includes('not-found')) {
    return new RepositoryError('not_found', message, error);
  }
  if (code.includes('invalid-argument') || code.includes('failed-precondition')) {
    return new RepositoryError('validation', message, error);
  }
  if (code.includes('unavailable') || code.includes('network') || code.includes('deadline')) {
    return new RepositoryError('network', message, error);
  }
  return new RepositoryError('unknown', message || fallbackMessage, error);
}

function validateOrThrow<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } },
  input: unknown,
  label: string,
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? `Invalid ${label} payload.`;
    throw new RepositoryError('validation', issue, parsed.error);
  }
  return parsed.data;
}

function sortExpensesDesc(items: Expense[]): Expense[] {
  return [...items].sort((a, b) => {
    const dateCmp = b.transactionDate.localeCompare(a.transactionDate);
    if (dateCmp !== 0) {
      return dateCmp;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function parseDoc<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } },
  raw: Record<string, unknown>,
  fallbackId: string,
): T | null {
  const candidate = { ...raw, id: typeof raw.id === 'string' ? raw.id : fallbackId };
  const parsed = schema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export const firestoreExpensesRepository: ExpensesRepository = {
  async listExpenses(spaceOwnerUid: string, filter: ExpenseListFilter = {}): Promise<Expense[]> {
    const db = getFirebaseFirestore();
    try {
      const colRef = collection(db, 'users', spaceOwnerUid, 'expenses');
      const constraints: ReturnType<typeof where>[] = [];
      if (filter.startDate) {
        constraints.push(where('transactionDate', '>=', filter.startDate));
      }
      if (filter.endDate) {
        constraints.push(where('transactionDate', '<=', filter.endDate));
      }
      const snap =
        constraints.length > 0 ? await getDocs(query(colRef, ...constraints)) : await getDocs(colRef);
      const parsed: Expense[] = [];
      for (const d of snap.docs) {
        const item = parseDoc(expenseSchema, d.data() as Record<string, unknown>, d.id);
        if (!item) {
          continue;
        }
        if (!filter.includeDeleted && item.deletedAt !== null) {
          continue;
        }
        parsed.push(item);
      }
      return sortExpensesDesc(parsed);
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load expenses.');
    }
  },

  async getExpenseById(spaceOwnerUid: string, id: string): Promise<Expense | null> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDoc(doc(db, 'users', spaceOwnerUid, 'expenses', id));
      if (!snap.exists()) {
        return null;
      }
      const parsed = parseDoc(expenseSchema, snap.data() as Record<string, unknown>, snap.id);
      if (!parsed || parsed.deletedAt !== null) {
        return null;
      }
      return parsed;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load expense.');
    }
  },

  async findBySmsHash(spaceOwnerUid: string, smsMessageHash: string): Promise<Expense | null> {
    const db = getFirebaseFirestore();
    try {
      const q = query(
        collection(db, 'users', spaceOwnerUid, 'expenses'),
        where('smsMessageHash', '==', smsMessageHash),
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const parsed = parseDoc(expenseSchema, d.data() as Record<string, unknown>, d.id);
        if (parsed && parsed.deletedAt === null) {
          return parsed;
        }
      }
      return null;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to check for duplicate SMS transaction.');
    }
  },

  async createExpense(spaceOwnerUid: string, input: Expense): Promise<Expense> {
    const valid = validateOrThrow(expenseSchema, input, 'expense');
    const db = getFirebaseFirestore();
    try {
      await setDoc(doc(db, 'users', spaceOwnerUid, 'expenses', valid.id), valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save expense.');
    }
  },

  async updateExpense(spaceOwnerUid: string, input: Expense): Promise<Expense> {
    const valid = validateOrThrow(expenseSchema, input, 'expense');
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'expenses', valid.id);
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }
      await setDoc(ref, valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to update expense.');
    }
  },

  async removeExpense(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void> {
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'expenses', id);
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }
      await updateDoc(ref, {
        deletedAt: updatedAt,
        updatedAt,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to delete expense.');
    }
  },

  async listCategories(spaceOwnerUid: string): Promise<ExpenseCategory[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'expenseCategories'));
      const items: ExpenseCategory[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(
          expenseCategorySchema,
          d.data() as Record<string, unknown>,
          d.id,
        );
        if (parsed && parsed.deletedAt === null) {
          items.push(parsed);
        }
      }
      return items.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load expense categories.');
    }
  },

  async upsertCategory(spaceOwnerUid: string, category: ExpenseCategory): Promise<ExpenseCategory> {
    const valid = validateOrThrow(expenseCategorySchema, category, 'category');
    const db = getFirebaseFirestore();
    try {
      await setDoc(doc(db, 'users', spaceOwnerUid, 'expenseCategories', valid.id), valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save category.');
    }
  },

  async listPaymentSources(spaceOwnerUid: string): Promise<PaymentSource[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'paymentSources'));
      const items: PaymentSource[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(paymentSourceSchema, d.data() as Record<string, unknown>, d.id);
        if (parsed && parsed.deletedAt === null) {
          items.push(parsed);
        }
      }
      return items.sort((a, b) => a.friendlyName.localeCompare(b.friendlyName));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load payment sources.');
    }
  },

  async upsertPaymentSource(
    spaceOwnerUid: string,
    source: PaymentSource,
  ): Promise<PaymentSource> {
    const valid = validateOrThrow(paymentSourceSchema, source, 'payment source');
    const db = getFirebaseFirestore();
    try {
      await setDoc(doc(db, 'users', spaceOwnerUid, 'paymentSources', valid.id), valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save payment source.');
    }
  },

  async listMerchantAliases(spaceOwnerUid: string): Promise<MerchantAlias[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'merchantAliases'));
      const items: MerchantAlias[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(merchantAliasSchema, d.data() as Record<string, unknown>, d.id);
        if (parsed && parsed.deletedAt === null) {
          items.push(parsed);
        }
      }
      return items.sort((a, b) => b.usageCount - a.usageCount || a.alias.localeCompare(b.alias));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load merchant aliases.');
    }
  },

  async upsertMerchantAlias(spaceOwnerUid: string, alias: MerchantAlias): Promise<MerchantAlias> {
    const valid = validateOrThrow(merchantAliasSchema, alias, 'merchant alias');
    const db = getFirebaseFirestore();
    try {
      await setDoc(
        doc(db, 'users', spaceOwnerUid, 'merchantAliases', valid.normalizedAlias),
        valid,
      );
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save merchant alias.');
    }
  },

  async removeMerchantAlias(
    spaceOwnerUid: string,
    normalizedAlias: string,
    updatedAt: string,
  ): Promise<void> {
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'merchantAliases', normalizedAlias);
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        throw new RepositoryError('not_found', 'Merchant alias not found.');
      }
      await updateDoc(ref, {
        deletedAt: updatedAt,
        updatedAt,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to delete merchant alias.');
    }
  },

  async getBudgetConfig(spaceOwnerUid: string): Promise<BudgetConfig | null> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDoc(doc(db, 'users', spaceOwnerUid, 'expenseConfig', BUDGETS_DOC_ID));
      if (!snap.exists()) {
        return null;
      }
      const parsed = parseDoc(budgetConfigSchema, snap.data() as Record<string, unknown>, snap.id);
      if (!parsed || parsed.deletedAt !== null) {
        return null;
      }
      return parsed;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load budgets.');
    }
  },

  async saveBudgetConfig(spaceOwnerUid: string, config: BudgetConfig): Promise<BudgetConfig> {
    const valid = validateOrThrow(
      budgetConfigSchema,
      { ...config, id: BUDGETS_DOC_ID },
      'budget config',
    );
    const db = getFirebaseFirestore();
    try {
      await setDoc(doc(db, 'users', spaceOwnerUid, 'expenseConfig', BUDGETS_DOC_ID), valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save budgets.');
    }
  },
};
