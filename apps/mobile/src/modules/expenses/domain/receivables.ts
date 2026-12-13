import type {
  AdvanceTransaction,
  ExpenseTransaction,
  ReceivableDetails,
  ReceivableStatus,
  Transaction,
} from './types';

export type ReceivableFilter = 'open' | 'pending' | 'partial' | 'settled';
export type ReceivableItemKind = 'advance' | 'shared';

export type ReceivableParentTransaction = (ExpenseTransaction | AdvanceTransaction) & {
  receivable: ReceivableDetails;
};

export function computeReceivableRemainingPaise(
  receivable: Pick<
    ReceivableDetails,
    'expectedAmountPaise' | 'receivedAmountPaise' | 'writtenOffAmountPaise'
  >,
): number {
  return Math.max(
    0,
    receivable.expectedAmountPaise -
      receivable.receivedAmountPaise -
      receivable.writtenOffAmountPaise,
  );
}

export function deriveReceivableStatus(
  expectedPaise: number,
  receivedPaise: number,
  writtenOffPaise: number,
): ReceivableStatus {
  const remaining = Math.max(0, expectedPaise - receivedPaise - writtenOffPaise);
  if (remaining === 0) {
    return 'settled';
  }
  return receivedPaise > 0 ? 'partial' : 'pending';
}

export type ReceivableStatusBadgeVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'destructive'
  | 'warning';

export interface ReceivableStatusPresentation {
  label: 'Pending' | 'Partial' | 'Settled';
  variant: ReceivableStatusBadgeVariant;
}

export function getReceivableStatusPresentation(
  receivable: Pick<ReceivableDetails, 'status' | 'receivedAmountPaise' | 'writtenOffAmountPaise'>,
): ReceivableStatusPresentation {
  if (receivable.status === 'settled') {
    if (receivable.writtenOffAmountPaise > 0) {
      return {
        label: 'Settled',
        variant: receivable.receivedAmountPaise > 0 ? 'warning' : 'destructive',
      };
    }
    return { label: 'Settled', variant: 'success' };
  }
  if (receivable.status === 'partial') {
    return { label: 'Partial', variant: 'primary' };
  }
  return { label: 'Pending', variant: 'default' };
}

export function isReceivableParentTransaction(tx: Transaction): tx is ReceivableParentTransaction {
  if (tx.deletedAt !== null) {
    return false;
  }
  return (
    (tx.type === 'expense' || (tx.type === 'advance' && tx.advanceDirection === 'given')) &&
    Boolean(tx.receivable)
  );
}

export function getReceivableParentKind(tx: Transaction): ReceivableItemKind {
  return tx.type === 'advance' ? 'advance' : 'shared';
}

export function getLinkedTransactionId(tx: Transaction): string | null {
  return tx.type === 'advance' || tx.type === 'refund' ? (tx.linkedTransactionId ?? null) : null;
}

export function recomputeParentReceivable(
  parent: Transaction,
  activeLinkedChildren: readonly Transaction[],
  nowIso: string,
): Transaction {
  if (!isReceivableParentTransaction(parent)) {
    throw new Error('Target transaction cannot track receivables.');
  }

  let receivedPaise = 0;
  for (const child of activeLinkedChildren) {
    if (child.deletedAt !== null) {
      continue;
    }
    if (getLinkedTransactionId(child) === parent.id) {
      receivedPaise += child.amountPaise;
    }
  }

  const expectedPaise = parent.receivable.expectedAmountPaise;
  const writtenOffPaise = parent.receivable.writtenOffAmountPaise;
  if (receivedPaise + writtenOffPaise > expectedPaise) {
    throw new Error('Repayment exceeds remaining balance on this receivable.');
  }

  const status = deriveReceivableStatus(expectedPaise, receivedPaise, writtenOffPaise);
  return {
    ...parent,
    updatedAt: nowIso,
    receivable: {
      ...parent.receivable,
      receivedAmountPaise: receivedPaise,
      status,
    },
  };
}

export function applyReceivableWriteOff(
  parent: Transaction,
  actorUid: string,
  nowIso: string,
): Transaction {
  if (!isReceivableParentTransaction(parent)) {
    throw new Error('Target transaction cannot track receivables.');
  }
  const remaining = computeReceivableRemainingPaise(parent.receivable);
  if (remaining <= 0) {
    throw new Error('This receivable is already settled.');
  }
  return {
    ...parent,
    updatedAt: nowIso,
    receivable: {
      ...parent.receivable,
      writtenOffAmountPaise: parent.receivable.writtenOffAmountPaise + remaining,
      writtenOffAt: nowIso,
      writtenOffByUid: actorUid,
      status: 'settled',
    },
  };
}

export function filterReceivables(
  allTransactions: readonly Transaction[],
  filter: ReceivableFilter,
): ReceivableParentTransaction[] {
  const parents = allTransactions.filter(isReceivableParentTransaction).filter((tx) => {
    const status = tx.receivable.status;
    if (filter === 'open') {
      return status === 'pending' || status === 'partial';
    }
    return status === filter;
  });

  return parents.sort((a, b) => {
    if (filter === 'settled') {
      const byDate = b.transactionDate.localeCompare(a.transactionDate);
      return byDate !== 0 ? byDate : b.createdAt.localeCompare(a.createdAt);
    }
    // Open / pending / partial sorted oldest first so overdue receivables appear at the top.
    const byDate = a.transactionDate.localeCompare(b.transactionDate);
    return byDate !== 0 ? byDate : a.createdAt.localeCompare(b.createdAt);
  });
}

export function extractRecentCounterparties(
  allTransactions: readonly Transaction[],
  limit = 8,
): string[] {
  const sorted = [...allTransactions]
    .filter(
      (tx): tx is ExpenseTransaction | AdvanceTransaction =>
        tx.deletedAt === null &&
        (tx.type === 'expense' || tx.type === 'advance') &&
        Boolean(tx.receivable?.counterpartyName?.trim()),
    )
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

  const seen = new Set<string>();
  const results: string[] = [];
  for (const tx of sorted) {
    const name = tx.receivable?.counterpartyName.trim();
    if (!name) {
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    results.push(name);
    if (results.length >= limit) {
      break;
    }
  }
  return results;
}
