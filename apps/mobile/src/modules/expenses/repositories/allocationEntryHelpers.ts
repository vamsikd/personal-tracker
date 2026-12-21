import { RepositoryError } from '@/core/domain';

import {
  type AllocationEntry,
  allocationEntrySchema,
  isPairedAllocationEntryKind,
  isSystemAllocationEntryKind,
} from '../domain';

export function compareAllocationEntriesDesc(a: AllocationEntry, b: AllocationEntry): number {
  const byDate = b.entryDate.localeCompare(a.entryDate);
  if (byDate !== 0) {
    return byDate;
  }
  const byEntryAt = (b.entryAt ?? b.createdAt).localeCompare(a.entryAt ?? a.createdAt);
  if (byEntryAt !== 0) {
    return byEntryAt;
  }
  const byCreated = b.createdAt.localeCompare(a.createdAt);
  if (byCreated !== 0) {
    return byCreated;
  }
  return b.id.localeCompare(a.id);
}

export function validateAllocationEntryOrThrow(input: unknown, label: string): AllocationEntry {
  const parsed = allocationEntrySchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? `Invalid ${label} payload.`;
    throw new RepositoryError('validation', issue, parsed.error);
  }
  return parsed.data;
}

export function validateManualSingleAllocationEntry(entry: AllocationEntry): AllocationEntry {
  const valid = validateAllocationEntryOrThrow(entry, 'allocation entry');
  if (isPairedAllocationEntryKind(valid.entryKind)) {
    throw new RepositoryError(
      'validation',
      'Paired transfer entries must be saved with saveAllocationTransferPair.',
    );
  }
  return valid;
}

export function validateTransferPair(
  outEntry: AllocationEntry,
  inEntry: AllocationEntry,
): { out: AllocationEntry; in: AllocationEntry } {
  const outValid = validateAllocationEntryOrThrow(outEntry, 'transfer out entry');
  const inValid = validateAllocationEntryOrThrow(inEntry, 'transfer in entry');

  if (outValid.entryKind !== 'transfer_out' || inValid.entryKind !== 'transfer_in') {
    throw new RepositoryError(
      'validation',
      'Transfer pair must contain one transfer_out and one transfer_in entry.',
    );
  }
  if (outValid.id === inValid.id) {
    throw new RepositoryError('validation', 'Transfer legs must have distinct entry IDs.');
  }
  if (outValid.transferGroupId !== inValid.transferGroupId) {
    throw new RepositoryError('validation', 'Transfer legs must share the same transferGroupId.');
  }
  if (outValid.bucketId === inValid.bucketId) {
    throw new RepositoryError('validation', 'Transfer source and destination buckets must differ.');
  }
  if (
    outValid.counterpartyBucketId !== inValid.bucketId ||
    inValid.counterpartyBucketId !== outValid.bucketId
  ) {
    throw new RepositoryError(
      'validation',
      'Transfer legs must cross-reference each other via counterpartyBucketId.',
    );
  }
  if (outValid.amountPaise + inValid.amountPaise !== 0) {
    throw new RepositoryError('validation', 'Transfer legs must sum to zero.');
  }
  if (outValid.monthKey !== inValid.monthKey || outValid.entryDate !== inValid.entryDate) {
    throw new RepositoryError(
      'validation',
      'Transfer legs must share the same monthKey and entryDate.',
    );
  }

  return { out: outValid, in: inValid };
}

export function validateCloseMonthEntries(
  closingMonthKey: string,
  entries: readonly AllocationEntry[],
): AllocationEntry[] {
  const validated = entries.map((entry) =>
    validateAllocationEntryOrThrow(entry, 'closing allocation entry'),
  );
  const sweepSumByGroup = new Map<string, number>();
  const sweepCountByGroup = new Map<string, number>();
  const seenIds = new Set<string>();

  for (const entry of validated) {
    if (seenIds.has(entry.id)) {
      throw new RepositoryError('validation', `Duplicate closing entry ID: ${entry.id}.`);
    }
    seenIds.add(entry.id);
    if (!isSystemAllocationEntryKind(entry.entryKind)) {
      throw new RepositoryError(
        'validation',
        `Close month only accepts system closing entry kinds (got ${entry.entryKind}).`,
      );
    }
    if (entry.monthKey !== closingMonthKey) {
      throw new RepositoryError(
        'validation',
        `Closing entry ${entry.id} must belong to closing month ${closingMonthKey}.`,
      );
    }
    if (entry.entryKind === 'closing_sweep_out' || entry.entryKind === 'closing_sweep_in') {
      const groupId = entry.transferGroupId;
      if (!groupId) {
        throw new RepositoryError('validation', 'Closing sweep entries require transferGroupId.');
      }
      sweepSumByGroup.set(groupId, (sweepSumByGroup.get(groupId) ?? 0) + entry.amountPaise);
      sweepCountByGroup.set(groupId, (sweepCountByGroup.get(groupId) ?? 0) + 1);
    }
  }

  for (const [groupId, count] of sweepCountByGroup.entries()) {
    if (count !== 2 || sweepSumByGroup.get(groupId) !== 0) {
      throw new RepositoryError(
        'validation',
        `Closing sweep group ${groupId} must have two legs summing to zero.`,
      );
    }
  }

  return validated;
}

export function preserveExistingBaseAudit(
  nextEntry: AllocationEntry,
  existing: AllocationEntry | undefined,
): AllocationEntry {
  if (!existing) {
    return nextEntry;
  }
  return {
    ...nextEntry,
    createdByUid: existing.createdByUid,
    createdAt: existing.createdAt,
    schemaVersion: Math.max(existing.schemaVersion, nextEntry.schemaVersion),
  };
}
