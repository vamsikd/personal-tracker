import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';

import { RepositoryError } from '@/core/domain';
import { getFirebaseFirestore } from '@/core/firebase';

import {
  type AllocationBucket,
  allocationBucketSchema,
  type AllocationEntry,
  allocationEntrySchema,
  applyReceivableWriteOff,
  type BudgetConfig,
  budgetConfigSchema,
  compareExpensesByRecency,
  DISMISSED_SMS_MAX_HASHES,
  dismissedSmsConfigSchema,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseCategory,
  expenseCategorySchema,
  expenseSchema,
  getLinkedTransactionId,
  getNextMonthKey,
  isPairedAllocationEntryKind,
  isReceivableParentTransaction,
  type MerchantAlias,
  merchantAliasSchema,
  MONTH_KEY_REGEX,
  type MonthlyBalanceSnapshot,
  monthlyBalanceSnapshotSchema,
  type PaymentSource,
  paymentSourceSchema,
  recomputeParentReceivable,
  type SmsDraft,
  smsDraftSchema,
} from '../domain';

import {
  compareAllocationEntriesDesc,
  preserveExistingBaseAudit,
  validateCloseMonthEntries,
  validateManualSingleAllocationEntry,
  validateTransferPair,
} from './allocationEntryHelpers';
import type {
  AllocationEntryListFilter,
  CloseMonthCarryForwardOptions,
  ExpenseListFilter,
  ExpensesRepository,
} from './expensesRepository';

const BUDGETS_DOC_ID = 'budgets';
const DISMISSED_SMS_DOC_ID = 'dismissedSms';
const FIRESTORE_BATCH_CHUNK = 400;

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
  return [...items].sort(compareExpensesByRecency);
}

function stripUndefinedFields<T extends object>(obj: T): T {
  const entries: [string, unknown][] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      entries.push([
        key,
        value.map((item) =>
          typeof item === 'object' && item !== null && !Array.isArray(item)
            ? stripUndefinedFields(item as object)
            : item,
        ),
      ]);
    } else if (typeof value === 'object' && value !== null) {
      entries.push([key, stripUndefinedFields(value as object)]);
    } else {
      entries.push([key, value]);
    }
  }
  return Object.fromEntries(entries) as T;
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

async function listActiveLinkedChildrenFirestore(
  spaceOwnerUid: string,
  parentId: string,
): Promise<Expense[]> {
  const db = getFirebaseFirestore();
  const snap = await getDocs(
    query(
      collection(db, 'users', spaceOwnerUid, 'expenses'),
      where('linkedTransactionId', '==', parentId),
    ),
  );
  const children: Expense[] = [];
  for (const d of snap.docs) {
    const parsed = parseDoc(expenseSchema, d.data() as Record<string, unknown>, d.id);
    if (parsed && parsed.deletedAt === null) {
      children.push(parsed);
    }
  }
  return children;
}

async function buildUpdatedParentFirestore(
  spaceOwnerUid: string,
  parentId: string,
  nextChildrenForParent: (existingChildren: Expense[]) => Expense[],
  nowIso: string,
): Promise<Expense> {
  const db = getFirebaseFirestore();
  const parentSnap = await getDoc(doc(db, 'users', spaceOwnerUid, 'expenses', parentId));
  const parent = parentSnap.exists()
    ? parseDoc(expenseSchema, parentSnap.data() as Record<string, unknown>, parentSnap.id)
    : null;
  if (!parent || parent.deletedAt !== null) {
    throw new RepositoryError('not_found', 'Linked receivable transaction was not found.');
  }
  const existingChildren = await listActiveLinkedChildrenFirestore(spaceOwnerUid, parentId);
  try {
    const nextParent = recomputeParentReceivable(
      parent,
      nextChildrenForParent(existingChildren),
      nowIso,
    );
    return validateOrThrow(expenseSchema, nextParent, 'receivable parent');
  } catch (err) {
    if (err instanceof RepositoryError) {
      throw err;
    }
    throw new RepositoryError(
      'validation',
      err instanceof Error ? err.message : 'Unable to update linked receivable.',
      err,
    );
  }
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
      const linkedParentId = getLinkedTransactionId(valid);
      if (linkedParentId) {
        if (linkedParentId === valid.id) {
          throw new RepositoryError('validation', 'A transaction cannot link to itself.');
        }
        const updatedParent = await buildUpdatedParentFirestore(
          spaceOwnerUid,
          linkedParentId,
          (children) => [...children.filter((c) => c.id !== valid.id), valid],
          valid.updatedAt,
        );
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', spaceOwnerUid, 'expenses', valid.id), valid);
        batch.set(doc(db, 'users', spaceOwnerUid, 'expenses', updatedParent.id), updatedParent);
        await batch.commit();
        return valid;
      }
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
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }
      const previous = parseDoc(
        expenseSchema,
        existingSnap.data() as Record<string, unknown>,
        existingSnap.id,
      );

      if (previous && isReceivableParentTransaction(previous) && !isReceivableParentTransaction(valid)) {
        const linkedChildren = await listActiveLinkedChildrenFirestore(spaceOwnerUid, valid.id);
        if (linkedChildren.length > 0) {
          throw new RepositoryError(
            'validation',
            'Delete or unlink linked settlements before changing this transaction type.',
          );
        }
      }

      const oldParentId = previous ? getLinkedTransactionId(previous) : null;
      const newParentId = getLinkedTransactionId(valid);
      if (newParentId === valid.id) {
        throw new RepositoryError('validation', 'A transaction cannot link to itself.');
      }

      const affectedParentIds = Array.from(
        new Set([oldParentId, newParentId].filter((pid): pid is string => Boolean(pid))),
      );

      if (affectedParentIds.length === 0) {
        await setDoc(ref, valid);
        return valid;
      }

      const updatedParents: Expense[] = [];
      for (const parentId of affectedParentIds) {
        const nextParent = await buildUpdatedParentFirestore(
          spaceOwnerUid,
          parentId,
          (children) => {
            const withoutCurrent = children.filter((c) => c.id !== valid.id);
            return newParentId === parentId ? [...withoutCurrent, valid] : withoutCurrent;
          },
          valid.updatedAt,
        );
        updatedParents.push(nextParent);
      }

      const batch = writeBatch(db);
      batch.set(ref, valid);
      for (const parent of updatedParents) {
        batch.set(doc(db, 'users', spaceOwnerUid, 'expenses', parent.id), parent);
      }
      await batch.commit();
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to update expense.');
    }
  },

  async removeExpense(spaceOwnerUid: string, id: string, updatedAt: string): Promise<void> {
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'expenses', id);
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        throw new RepositoryError('not_found', 'Expense not found.');
      }
      const existing = parseDoc(
        expenseSchema,
        existingSnap.data() as Record<string, unknown>,
        existingSnap.id,
      );

      const linkedChildren = await listActiveLinkedChildrenFirestore(spaceOwnerUid, id);
      if (linkedChildren.length > 0) {
        throw new RepositoryError(
          'validation',
          `This transaction has ${linkedChildren.length} linked ${linkedChildren.length === 1 ? 'settlement' : 'settlements'}. Delete or unlink them first.`,
        );
      }

      const linkedParentId =
        existing && existing.deletedAt === null ? getLinkedTransactionId(existing) : null;

      if (linkedParentId) {
        const parentSnap = await getDoc(
          doc(db, 'users', spaceOwnerUid, 'expenses', linkedParentId),
        );
        const parent = parentSnap.exists()
          ? parseDoc(expenseSchema, parentSnap.data() as Record<string, unknown>, parentSnap.id)
          : null;
        if (parent && isReceivableParentTransaction(parent)) {
          const updatedParent = await buildUpdatedParentFirestore(
            spaceOwnerUid,
            linkedParentId,
            (children) => children.filter((c) => c.id !== id),
            updatedAt,
          );
          const batch = writeBatch(db);
          batch.update(ref, { deletedAt: updatedAt, updatedAt, sourceSms: deleteField() });
          batch.set(doc(db, 'users', spaceOwnerUid, 'expenses', updatedParent.id), updatedParent);
          await batch.commit();
          return;
        }
      }

      await updateDoc(ref, {
        deletedAt: updatedAt,
        updatedAt,
        sourceSms: deleteField(),
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to delete expense.');
    }
  },

  async writeOffReceivable(
    spaceOwnerUid: string,
    parentId: string,
    actorUid: string,
    nowIso: string,
  ): Promise<Expense> {
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'expenses', parentId);
      const snap = await getDoc(ref);
      const parent = snap.exists()
        ? parseDoc(expenseSchema, snap.data() as Record<string, unknown>, snap.id)
        : null;
      if (!parent || parent.deletedAt !== null) {
        throw new RepositoryError('not_found', 'Receivable transaction not found.');
      }
      let nextParent: Expense;
      try {
        nextParent = validateOrThrow(
          expenseSchema,
          applyReceivableWriteOff(parent, actorUid, nowIso),
          'receivable write-off',
        );
      } catch (err) {
        if (err instanceof RepositoryError) {
          throw err;
        }
        throw new RepositoryError(
          'validation',
          err instanceof Error ? err.message : 'Unable to write off receivable.',
          err,
        );
      }
      await setDoc(ref, nextParent);
      return nextParent;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to write off receivable.');
    }
  },

  async listSmsDrafts(spaceOwnerUid: string): Promise<SmsDraft[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'smsDrafts'));
      const items: SmsDraft[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(smsDraftSchema, d.data() as Record<string, unknown>, d.id);
        if (parsed && parsed.deletedAt === null) {
          items.push(parsed);
        }
      }
      return items.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load SMS review queue.');
    }
  },

  subscribeSmsDrafts(
    spaceOwnerUid: string,
    onUpdate: (drafts: SmsDraft[]) => void,
    onError?: (error: Error) => void,
  ): () => void {
    const db = getFirebaseFirestore();
    const colRef = collection(db, 'users', spaceOwnerUid, 'smsDrafts');
    return onSnapshot(
      colRef,
      (snap) => {
        const items: SmsDraft[] = [];
        for (const d of snap.docs) {
          const parsed = parseDoc(smsDraftSchema, d.data() as Record<string, unknown>, d.id);
          if (parsed && parsed.deletedAt === null) {
            items.push(parsed);
          }
        }
        onUpdate(items.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)));
      },
      (error) => {
        onError?.(mapFirestoreError(error, 'Unable to sync SMS review queue.'));
      },
    );
  },

  async upsertSmsDrafts(spaceOwnerUid: string, drafts: readonly SmsDraft[]): Promise<void> {
    if (drafts.length === 0) {
      return;
    }
    const validated = drafts.map((d) =>
      validateOrThrow(smsDraftSchema, { ...d, id: d.smsMessageHash }, 'SMS draft'),
    );
    const db = getFirebaseFirestore();
    try {
      for (let i = 0; i < validated.length; i += FIRESTORE_BATCH_CHUNK) {
        const chunk = validated.slice(i, i + FIRESTORE_BATCH_CHUNK);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.set(doc(db, 'users', spaceOwnerUid, 'smsDrafts', item.smsMessageHash), item);
        }
        await batch.commit();
      }
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save detected SMS drafts.');
    }
  },

  async approveSmsDraft(
    spaceOwnerUid: string,
    smsMessageHash: string,
    expense: Expense,
  ): Promise<Expense> {
    const valid = validateOrThrow(expenseSchema, expense, 'expense');
    const db = getFirebaseFirestore();
    try {
      const linkedParentId = getLinkedTransactionId(valid);
      let updatedParent: Expense | null = null;
      if (linkedParentId) {
        if (linkedParentId === valid.id) {
          throw new RepositoryError('validation', 'A transaction cannot link to itself.');
        }
        updatedParent = await buildUpdatedParentFirestore(
          spaceOwnerUid,
          linkedParentId,
          (children) => [...children.filter((c) => c.id !== valid.id), valid],
          valid.updatedAt,
        );
      }
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', spaceOwnerUid, 'expenses', valid.id), valid);
      if (updatedParent) {
        batch.set(doc(db, 'users', spaceOwnerUid, 'expenses', updatedParent.id), updatedParent);
      }
      batch.delete(doc(db, 'users', spaceOwnerUid, 'smsDrafts', smsMessageHash));
      await batch.commit();
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to approve SMS draft.');
    }
  },

  async dismissSmsDraft(
    spaceOwnerUid: string,
    smsMessageHash: string,
    actorUid: string,
    nowIso: string,
  ): Promise<void> {
    const db = getFirebaseFirestore();
    try {
      const dismissedRef = doc(db, 'users', spaceOwnerUid, 'expenseConfig', DISMISSED_SMS_DOC_ID);
      const existingSnap = await getDoc(dismissedRef);
      const existing = existingSnap.exists()
        ? parseDoc(
            dismissedSmsConfigSchema,
            existingSnap.data() as Record<string, unknown>,
            existingSnap.id,
          )
        : null;

      const prevHashes = existing?.hashes ?? [];
      const nextHashes = prevHashes.includes(smsMessageHash)
        ? prevHashes
        : [...prevHashes, smsMessageHash].slice(-DISMISSED_SMS_MAX_HASHES);

      const nextDoc = validateOrThrow(
        dismissedSmsConfigSchema,
        {
          id: DISMISSED_SMS_DOC_ID,
          createdByUid: existing?.createdByUid ?? actorUid,
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          schemaVersion: existing?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
          hashes: nextHashes,
        },
        'dismissed SMS config',
      );

      const batch = writeBatch(db);
      batch.set(dismissedRef, nextDoc);
      batch.delete(doc(db, 'users', spaceOwnerUid, 'smsDrafts', smsMessageHash));
      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to dismiss SMS draft.');
    }
  },

  async listDismissedSmsHashes(spaceOwnerUid: string): Promise<string[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDoc(
        doc(db, 'users', spaceOwnerUid, 'expenseConfig', DISMISSED_SMS_DOC_ID),
      );
      if (!snap.exists()) {
        return [];
      }
      const parsed = parseDoc(
        dismissedSmsConfigSchema,
        snap.data() as Record<string, unknown>,
        snap.id,
      );
      return parsed && parsed.deletedAt === null ? parsed.hashes : [];
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load dismissed SMS history.');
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
    const valid = stripUndefinedFields(validateOrThrow(expenseCategorySchema, category, 'category'));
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
    const valid = stripUndefinedFields(
      validateOrThrow(paymentSourceSchema, source, 'payment source'),
    );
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

  async listAllocationBuckets(spaceOwnerUid: string): Promise<AllocationBucket[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'allocationBuckets'));
      const items: AllocationBucket[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(
          allocationBucketSchema,
          d.data() as Record<string, unknown>,
          d.id,
        );
        if (parsed && parsed.deletedAt === null) {
          items.push(parsed);
        }
      }
      return items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load allocation buckets.');
    }
  },

  async upsertAllocationBucket(
    spaceOwnerUid: string,
    bucket: AllocationBucket,
  ): Promise<AllocationBucket> {
    const valid = stripUndefinedFields(
      validateOrThrow(allocationBucketSchema, bucket, 'allocation bucket'),
    );
    const db = getFirebaseFirestore();
    try {
      await setDoc(doc(db, 'users', spaceOwnerUid, 'allocationBuckets', valid.id), valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save allocation bucket.');
    }
  },

  async listAllocationEntries(
    spaceOwnerUid: string,
    filter: AllocationEntryListFilter = {},
  ): Promise<AllocationEntry[]> {
    if (filter.monthKey && !MONTH_KEY_REGEX.test(filter.monthKey)) {
      throw new RepositoryError('validation', 'Month key must be YYYY-MM.');
    }
    const db = getFirebaseFirestore();
    try {
      const colRef = collection(db, 'users', spaceOwnerUid, 'allocationEntries');
      const constraints: ReturnType<typeof where>[] = [];
      if (filter.monthKey) {
        constraints.push(where('monthKey', '==', filter.monthKey));
      }
      if (filter.bucketId) {
        constraints.push(where('bucketId', '==', filter.bucketId));
      }
      const snap =
        constraints.length > 0 ? await getDocs(query(colRef, ...constraints)) : await getDocs(colRef);
      const items: AllocationEntry[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(allocationEntrySchema, d.data() as Record<string, unknown>, d.id);
        if (!parsed) {
          continue;
        }
        if (!filter.includeDeleted && parsed.deletedAt !== null) {
          continue;
        }
        items.push(parsed);
      }
      return items.sort(compareAllocationEntriesDesc);
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load allocation entries.');
    }
  },

  async upsertAllocationEntry(
    spaceOwnerUid: string,
    entry: AllocationEntry,
  ): Promise<AllocationEntry> {
    const valid = validateManualSingleAllocationEntry(entry);
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'allocationEntries', valid.id);
      const existingSnap = await getDoc(ref);
      const existing = existingSnap.exists()
        ? parseDoc(
            allocationEntrySchema,
            existingSnap.data() as Record<string, unknown>,
            existingSnap.id,
          )
        : null;
      const saved = stripUndefinedFields(preserveExistingBaseAudit(valid, existing ?? undefined));
      await setDoc(ref, saved);
      return saved;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save allocation entry.');
    }
  },

  async removeAllocationEntry(
    spaceOwnerUid: string,
    id: string,
    updatedAt: string,
  ): Promise<void> {
    const db = getFirebaseFirestore();
    try {
      const ref = doc(db, 'users', spaceOwnerUid, 'allocationEntries', id);
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        throw new RepositoryError('not_found', 'Allocation entry not found.');
      }
      const existing = parseDoc(
        allocationEntrySchema,
        existingSnap.data() as Record<string, unknown>,
        existingSnap.id,
      );
      if (existing && isPairedAllocationEntryKind(existing.entryKind)) {
        throw new RepositoryError(
          'validation',
          'Paired transfer entries must be removed with removeAllocationTransferPair.',
        );
      }
      await updateDoc(ref, { deletedAt: updatedAt, updatedAt });
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to delete allocation entry.');
    }
  },

  async saveAllocationTransferPair(
    spaceOwnerUid: string,
    outEntry: AllocationEntry,
    inEntry: AllocationEntry,
  ): Promise<{ out: AllocationEntry; in: AllocationEntry }> {
    const { out: outValid, in: inValid } = validateTransferPair(outEntry, inEntry);
    const db = getFirebaseFirestore();
    try {
      const outRef = doc(db, 'users', spaceOwnerUid, 'allocationEntries', outValid.id);
      const inRef = doc(db, 'users', spaceOwnerUid, 'allocationEntries', inValid.id);
      const [outSnap, inSnap] = await Promise.all([getDoc(outRef), getDoc(inRef)]);
      const outExisting = outSnap.exists()
        ? parseDoc(allocationEntrySchema, outSnap.data() as Record<string, unknown>, outSnap.id)
        : null;
      const inExisting = inSnap.exists()
        ? parseDoc(allocationEntrySchema, inSnap.data() as Record<string, unknown>, inSnap.id)
        : null;
      const outSaved = stripUndefinedFields(
        preserveExistingBaseAudit(outValid, outExisting ?? undefined),
      );
      const inSaved = stripUndefinedFields(
        preserveExistingBaseAudit(inValid, inExisting ?? undefined),
      );
      const batch = writeBatch(db);
      batch.set(outRef, outSaved);
      batch.set(inRef, inSaved);
      await batch.commit();
      return { out: outSaved, in: inSaved };
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save allocation transfer.');
    }
  },

  async removeAllocationTransferPair(
    spaceOwnerUid: string,
    outId: string,
    inId: string,
    updatedAt: string,
  ): Promise<void> {
    if (outId === inId) {
      throw new RepositoryError('validation', 'Transfer legs must have distinct entry IDs.');
    }
    const db = getFirebaseFirestore();
    try {
      const outRef = doc(db, 'users', spaceOwnerUid, 'allocationEntries', outId);
      const inRef = doc(db, 'users', spaceOwnerUid, 'allocationEntries', inId);
      const [outSnap, inSnap] = await Promise.all([getDoc(outRef), getDoc(inRef)]);
      if (!outSnap.exists() || !inSnap.exists()) {
        throw new RepositoryError('not_found', 'Transfer leg not found.');
      }
      const outExisting = parseDoc(
        allocationEntrySchema,
        outSnap.data() as Record<string, unknown>,
        outSnap.id,
      );
      const inExisting = parseDoc(
        allocationEntrySchema,
        inSnap.data() as Record<string, unknown>,
        inSnap.id,
      );
      if (
        !outExisting?.transferGroupId ||
        outExisting.transferGroupId !== inExisting?.transferGroupId
      ) {
        throw new RepositoryError(
          'validation',
          'Transfer legs must belong to the same transferGroupId.',
        );
      }
      const batch = writeBatch(db);
      batch.update(outRef, { deletedAt: updatedAt, updatedAt });
      batch.update(inRef, { deletedAt: updatedAt, updatedAt });
      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to delete allocation transfer.');
    }
  },

  async getMonthlySnapshot(
    spaceOwnerUid: string,
    monthKey: string,
  ): Promise<MonthlyBalanceSnapshot | null> {
    if (!MONTH_KEY_REGEX.test(monthKey)) {
      throw new RepositoryError('validation', 'Month key must be YYYY-MM.');
    }
    const db = getFirebaseFirestore();
    try {
      const snap = await getDoc(doc(db, 'users', spaceOwnerUid, 'monthlySnapshots', monthKey));
      if (!snap.exists()) {
        return null;
      }
      const parsed = parseDoc(
        monthlyBalanceSnapshotSchema,
        snap.data() as Record<string, unknown>,
        snap.id,
      );
      if (!parsed || parsed.deletedAt !== null) {
        return null;
      }
      return parsed;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load monthly snapshot.');
    }
  },

  async listMonthlySnapshots(spaceOwnerUid: string): Promise<MonthlyBalanceSnapshot[]> {
    const db = getFirebaseFirestore();
    try {
      const snap = await getDocs(collection(db, 'users', spaceOwnerUid, 'monthlySnapshots'));
      const items: MonthlyBalanceSnapshot[] = [];
      for (const d of snap.docs) {
        const parsed = parseDoc(
          monthlyBalanceSnapshotSchema,
          d.data() as Record<string, unknown>,
          d.id,
        );
        if (parsed && parsed.deletedAt === null) {
          items.push(parsed);
        }
      }
      return items.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to load monthly snapshots.');
    }
  },

  async saveMonthlySnapshot(
    spaceOwnerUid: string,
    snapshot: MonthlyBalanceSnapshot,
  ): Promise<MonthlyBalanceSnapshot> {
    const valid = stripUndefinedFields(
      validateOrThrow(monthlyBalanceSnapshotSchema, snapshot, 'monthly snapshot'),
    );
    const db = getFirebaseFirestore();
    try {
      await setDoc(doc(db, 'users', spaceOwnerUid, 'monthlySnapshots', valid.monthKey), valid);
      return valid;
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to save monthly snapshot.');
    }
  },

  async closeMonthAndCarryForward(
    spaceOwnerUid: string,
    currentMonthSnapshot: MonthlyBalanceSnapshot,
    nextMonthSnapshot: MonthlyBalanceSnapshot,
    options?: CloseMonthCarryForwardOptions,
  ): Promise<{ current: MonthlyBalanceSnapshot; next: MonthlyBalanceSnapshot }> {
    const current = stripUndefinedFields(
      validateOrThrow(
        monthlyBalanceSnapshotSchema,
        currentMonthSnapshot,
        'current month snapshot',
      ),
    );
    const next = stripUndefinedFields(
      validateOrThrow(monthlyBalanceSnapshotSchema, nextMonthSnapshot, 'next month snapshot'),
    );
    if (current.closedAt === null || current.closedByUid === null) {
      throw new RepositoryError(
        'validation',
        'Current month snapshot must include closedAt and closedByUid.',
      );
    }
    if (next.monthKey !== getNextMonthKey(current.monthKey)) {
      throw new RepositoryError(
        'validation',
        'Next month snapshot must immediately follow current month.',
      );
    }
    const upsertEntries = options?.upsertEntries
      ? validateCloseMonthEntries(current.monthKey, options.upsertEntries)
      : [];
    const db = getFirebaseFirestore();
    try {
      const persistedUpserts: AllocationEntry[] = [];
      for (const entry of upsertEntries) {
        const ref = doc(db, 'users', spaceOwnerUid, 'allocationEntries', entry.id);
        const snap = await getDoc(ref);
        const existing = snap.exists()
          ? parseDoc(allocationEntrySchema, snap.data() as Record<string, unknown>, snap.id)
          : null;
        persistedUpserts.push(
          stripUndefinedFields(preserveExistingBaseAudit(entry, existing ?? undefined)),
        );
      }
      const upsertIdSet = new Set(persistedUpserts.map((e) => e.id));
      const candidateObsoleteIds = Array.from(new Set(options?.obsoleteEntryIds ?? [])).filter(
        (id) => !upsertIdSet.has(id),
      );
      const obsoleteIdsToDelete: string[] = [];
      for (const obsoleteId of candidateObsoleteIds) {
        const ref = doc(db, 'users', spaceOwnerUid, 'allocationEntries', obsoleteId);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          continue;
        }
        const existing = parseDoc(
          allocationEntrySchema,
          snap.data() as Record<string, unknown>,
          snap.id,
        );
        if (existing && existing.deletedAt === null) {
          obsoleteIdsToDelete.push(obsoleteId);
        }
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', spaceOwnerUid, 'monthlySnapshots', current.monthKey), current);
      batch.set(doc(db, 'users', spaceOwnerUid, 'monthlySnapshots', next.monthKey), next);
      for (const entry of persistedUpserts) {
        batch.set(doc(db, 'users', spaceOwnerUid, 'allocationEntries', entry.id), entry);
      }
      for (const obsoleteId of obsoleteIdsToDelete) {
        batch.update(doc(db, 'users', spaceOwnerUid, 'allocationEntries', obsoleteId), {
          deletedAt: current.updatedAt,
          updatedAt: current.updatedAt,
        });
      }
      await batch.commit();
      return { current, next };
    } catch (error) {
      throw mapFirestoreError(error, 'Unable to close month and carry forward balances.');
    }
  },
};
