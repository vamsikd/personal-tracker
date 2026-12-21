import { RepositoryError } from '@/core/domain';

import {
  type AllocationEntry,
  buildMonthlyClosingEntryId,
  EXPENSE_SCHEMA_VERSION,
  type MonthlyBalanceSnapshot,
} from '../../domain';
import { runExpensesRepositoryContractTests } from '../expenses.repository.contract';
import { firestoreExpensesRepository } from '../firestoreExpensesRepository';

type DocData = Record<string, unknown>;

const mockDeleteFieldSentinel = Symbol('deleteField');

interface MockDocRef {
  kind: 'doc';
  path: string;
  id: string;
}

interface MockCollectionRef {
  kind: 'collection';
  path: string;
}

interface MockConstraint {
  field: string;
  op: '==' | '>=' | '<=';
  value: unknown;
}

interface MockQueryRef {
  kind: 'query';
  path: string;
  constraints: MockConstraint[];
}

const mockStore = new Map<string, DocData>();
const mockBatchCommits: { ops: { type: 'set' | 'update' | 'delete'; path: string }[] }[] = [];
let mockInjectedError: unknown = null;

function mockCloneValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(mockCloneValue);
  }
  if (value !== null && typeof value === 'object') {
    const out: DocData = {};
    for (const [k, v] of Object.entries(value as DocData)) {
      out[k] = mockCloneValue(v);
    }
    return out;
  }
  return value;
}

function mockApplyUpdate(existing: DocData, patch: DocData): DocData {
  const next = mockCloneValue(existing) as DocData;
  for (const [k, v] of Object.entries(patch)) {
    if (v === mockDeleteFieldSentinel) {
      delete next[k];
    } else {
      next[k] = mockCloneValue(v);
    }
  }
  return next;
}

function mockMatchesConstraints(data: DocData, constraints: MockConstraint[]): boolean {
  return constraints.every(({ field, op, value }) => {
    const actual = data[field];
    if (op === '==') {
      return actual === value;
    }
    if (typeof actual !== 'string' || typeof value !== 'string') {
      return false;
    }
    if (op === '>=') {
      return actual >= value;
    }
    return actual <= value;
  });
}

function mockMaybeThrowInjected(): void {
  if (mockInjectedError !== null) {
    const err = mockInjectedError;
    mockInjectedError = null;
    throw err;
  }
}

jest.mock('@/core/firebase', () => ({
  getFirebaseFirestore: () => ({}),
}));

jest.mock('@react-native-firebase/firestore', () => ({
  deleteField: () => mockDeleteFieldSentinel,
  collection: (_db: unknown, ...segments: string[]): MockCollectionRef => ({
    kind: 'collection',
    path: segments.join('/'),
  }),
  doc: (_db: unknown, ...segments: string[]): MockDocRef => ({
    kind: 'doc',
    path: segments.join('/'),
    id: segments[segments.length - 1] ?? '',
  }),
  where: (field: string, op: '==' | '>=' | '<=', value: unknown): MockConstraint => ({
    field,
    op,
    value,
  }),
  query: (col: MockCollectionRef, ...constraints: MockConstraint[]): MockQueryRef => ({
    kind: 'query',
    path: col.path,
    constraints,
  }),
  getDoc: async (ref: MockDocRef) => {
    mockMaybeThrowInjected();
    const data = mockStore.get(ref.path);
    return {
      id: ref.id,
      exists: () => data !== undefined,
      data: () => (data ? (mockCloneValue(data) as DocData) : undefined),
    };
  },
  getDocs: async (target: MockCollectionRef | MockQueryRef) => {
    mockMaybeThrowInjected();
    const prefix = `${target.path}/`;
    const constraints = target.kind === 'query' ? target.constraints : [];
    const docs: { id: string; data: () => DocData }[] = [];
    for (const [path, data] of mockStore.entries()) {
      if (!path.startsWith(prefix)) {
        continue;
      }
      const remainder = path.slice(prefix.length);
      if (remainder.includes('/')) {
        continue;
      }
      if (!mockMatchesConstraints(data, constraints)) {
        continue;
      }
      docs.push({
        id: remainder,
        data: () => mockCloneValue(data) as DocData,
      });
    }
    return { docs };
  },
  setDoc: async (ref: MockDocRef, data: DocData) => {
    mockMaybeThrowInjected();
    mockStore.set(ref.path, mockCloneValue(data) as DocData);
  },
  updateDoc: async (ref: MockDocRef, patch: DocData) => {
    mockMaybeThrowInjected();
    const existing = mockStore.get(ref.path);
    if (!existing) {
      throw { code: 'firestore/not-found', message: 'Document not found' };
    }
    mockStore.set(ref.path, mockApplyUpdate(existing, patch));
  },
  writeBatch: () => {
    const ops: { type: 'set' | 'update' | 'delete'; path: string; data?: DocData }[] = [];
    return {
      set: (ref: MockDocRef, data: DocData) => {
        ops.push({ type: 'set', path: ref.path, data });
      },
      update: (ref: MockDocRef, patch: DocData) => {
        ops.push({ type: 'update', path: ref.path, data: patch });
      },
      delete: (ref: MockDocRef) => {
        ops.push({ type: 'delete', path: ref.path });
      },
      commit: async () => {
        mockMaybeThrowInjected();
        for (const op of ops) {
          if (op.type === 'set' && op.data) {
            mockStore.set(op.path, mockCloneValue(op.data) as DocData);
          } else if (op.type === 'update' && op.data) {
            const existing = mockStore.get(op.path);
            if (!existing) {
              throw { code: 'firestore/not-found', message: 'Document not found' };
            }
            mockStore.set(op.path, mockApplyUpdate(existing, op.data));
          } else if (op.type === 'delete') {
            mockStore.delete(op.path);
          }
        }
        mockBatchCommits.push({ ops: ops.map(({ type, path }) => ({ type, path })) });
      },
    };
  },
}));

runExpensesRepositoryContractTests('FirestoreExpensesRepository', async () => {
  mockStore.clear();
  mockBatchCommits.length = 0;
  mockInjectedError = null;
  return {
    repo: firestoreExpensesRepository,
    ownerUid: 'owner-uid-1',
    otherOwnerUid: 'owner-uid-2',
  };
});

describe('FirestoreExpensesRepository BOW-14 batching & error mapping', () => {
  beforeEach(() => {
    mockStore.clear();
    mockBatchCommits.length = 0;
    mockInjectedError = null;
  });

  it('commits closeMonthAndCarryForward in a single writeBatch with two set operations', async () => {
    const now = '2026-12-20T10:00:00.000Z';
    const current: MonthlyBalanceSnapshot = {
      id: '2026-12',
      monthKey: '2026-12',
      accountOpeningsPaise: { bank_1: 1_000_000 },
      allocationOpeningsPaise: { bucket_1: 500_000 },
      allocationContributionOverridesPaise: {},
      allocationAdjustmentsPaise: {},
      closedAt: now,
      closedByUid: 'owner-uid-1',
      createdByUid: 'owner-uid-1',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const next: MonthlyBalanceSnapshot = {
      ...current,
      id: '2027-01',
      monthKey: '2027-01',
      closedAt: null,
      closedByUid: null,
    };

    await firestoreExpensesRepository.closeMonthAndCarryForward('owner-uid-1', current, next);

    expect(mockBatchCommits).toHaveLength(1);
    expect(mockBatchCommits[0]?.ops).toEqual([
      { type: 'set', path: 'users/owner-uid-1/monthlySnapshots/2026-12' },
      { type: 'set', path: 'users/owner-uid-1/monthlySnapshots/2027-01' },
    ]);
  });

  it('maps Firestore permission-denied errors to RepositoryError(unauthorized)', async () => {
    mockInjectedError = { code: 'firestore/permission-denied', message: 'Missing permissions' };
    await expect(
      firestoreExpensesRepository.getMonthlySnapshot('owner-uid-1', '2026-12'),
    ).rejects.toMatchObject({
      name: 'RepositoryError',
      kind: 'unauthorized',
    } satisfies Partial<RepositoryError>);
  });

  it('commits saveAllocationTransferPair and closeMonthAndCarryForward with closing entries in single writeBatches (BOW-15)', async () => {
    const now = '2026-12-21T10:00:00.000Z';
    const outLeg: AllocationEntry = {
      id: 'tx_out_1',
      bucketId: 'bkt_buffer',
      monthKey: '2026-12',
      entryDate: '2026-12-21',
      entryKind: 'transfer_out',
      amountPaise: -100_000,
      transferGroupId: 'grp_1',
      counterpartyBucketId: 'bkt_edu',
      counterpartyBucketName: 'Education',
      note: 'Refill',
      createdByUid: 'owner-uid-1',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const inLeg: AllocationEntry = {
      ...outLeg,
      id: 'tx_in_1',
      bucketId: 'bkt_edu',
      entryKind: 'transfer_in',
      amountPaise: 100_000,
      counterpartyBucketId: 'bkt_buffer',
      counterpartyBucketName: 'Buffer',
    };

    await firestoreExpensesRepository.saveAllocationTransferPair('owner-uid-1', outLeg, inLeg);
    expect(mockBatchCommits).toHaveLength(1);
    expect(mockBatchCommits[0]?.ops).toEqual([
      { type: 'set', path: 'users/owner-uid-1/allocationEntries/tx_out_1' },
      { type: 'set', path: 'users/owner-uid-1/allocationEntries/tx_in_1' },
    ]);

    mockBatchCommits.length = 0;
    const current: MonthlyBalanceSnapshot = {
      id: '2026-12',
      monthKey: '2026-12',
      accountOpeningsPaise: {},
      allocationOpeningsPaise: { bkt_edu: 500_000 },
      allocationContributionOverridesPaise: {},
      allocationAdjustmentsPaise: {},
      closedAt: now,
      closedByUid: 'owner-uid-1',
      createdByUid: 'owner-uid-1',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };
    const next: MonthlyBalanceSnapshot = {
      ...current,
      id: '2027-01',
      monthKey: '2027-01',
      closedAt: null,
      closedByUid: null,
    };
    const closeEntry: AllocationEntry = {
      id: buildMonthlyClosingEntryId('2026-12', 'bkt_edu'),
      bucketId: 'bkt_edu',
      monthKey: '2026-12',
      entryDate: '2026-12-31',
      entryKind: 'monthly_closing',
      amountPaise: 200_000,
      transferGroupId: null,
      counterpartyBucketId: null,
      counterpartyBucketName: null,
      note: null,
      createdByUid: 'owner-uid-1',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };

    await firestoreExpensesRepository.closeMonthAndCarryForward('owner-uid-1', current, next, {
      upsertEntries: [closeEntry],
    });
    expect(mockBatchCommits).toHaveLength(1);
    expect(mockBatchCommits[0]?.ops).toEqual([
      { type: 'set', path: 'users/owner-uid-1/monthlySnapshots/2026-12' },
      { type: 'set', path: 'users/owner-uid-1/monthlySnapshots/2027-01' },
      { type: 'set', path: `users/owner-uid-1/allocationEntries/${closeEntry.id}` },
    ]);
  });
});
