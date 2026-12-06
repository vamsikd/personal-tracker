import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { type ModulePermission, RepositoryError } from '@/core/domain';
import {
  canUseSmsIngestion,
  getSmsPermissionStatus,
  readSmsInboxSince,
} from '@/core/sms';

import {
  type ExpenseCategory,
  type LocalSmsDraft,
  type MerchantAlias,
  normalizeSmsForHash,
  parseFinancialSms,
  type PaymentSource,
  type SmsScanMode,
} from '../domain';

const MAX_HANDLED_HASHES = 500;
const INITIAL_LOOKBACK_DAYS = 7;

interface StoredSmsQueueState {
  scanMode: SmsScanMode;
  lastScannedAtMs: number | null;
  drafts: LocalSmsDraft[];
  handledHashes: string[];
}

const DEFAULT_STATE: StoredSmsQueueState = {
  scanMode: 'manual',
  lastScannedAtMs: null,
  drafts: [],
  handledHashes: [],
};

function storageKey(uid: string): string {
  return `personal-tracker.expenses.smsQueue.v1.${uid}`;
}

export async function hashSmsBody(rawOrNormalizedBody: string): Promise<string> {
  const normalized = normalizeSmsForHash(rawOrNormalizedBody);
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normalized);
}

async function readState(uid: string): Promise<StoredSmsQueueState> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(uid));
    if (!raw) {
      return { ...DEFAULT_STATE, drafts: [], handledHashes: [] };
    }
    const parsed = JSON.parse(raw) as Partial<StoredSmsQueueState>;
    const scanMode: SmsScanMode =
      parsed.scanMode === 'off' || parsed.scanMode === 'manual' || parsed.scanMode === 'on_open'
        ? parsed.scanMode
        : 'manual';
    return {
      scanMode,
      lastScannedAtMs: typeof parsed.lastScannedAtMs === 'number' ? parsed.lastScannedAtMs : null,
      drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
      handledHashes: Array.isArray(parsed.handledHashes) ? parsed.handledHashes : [],
    };
  } catch {
    return { ...DEFAULT_STATE, drafts: [], handledHashes: [] };
  }
}

async function writeState(uid: string, state: StoredSmsQueueState): Promise<void> {
  const trimmedHashes = state.handledHashes.slice(-MAX_HANDLED_HASHES);
  await AsyncStorage.setItem(
    storageKey(uid),
    JSON.stringify({
      ...state,
      handledHashes: trimmedHashes,
    }),
  );
}

export const localSmsQueueRepository = {
  async getQueueState(uid: string): Promise<{
    scanMode: SmsScanMode;
    lastScannedAtMs: number | null;
    pendingDrafts: LocalSmsDraft[];
  }> {
    const state = await readState(uid);
    return {
      scanMode: state.scanMode,
      lastScannedAtMs: state.lastScannedAtMs,
      pendingDrafts: state.drafts.filter((d) => d.status === 'pending'),
    };
  },

  async setScanMode(uid: string, scanMode: SmsScanMode): Promise<SmsScanMode> {
    const state = await readState(uid);
    await writeState(uid, { ...state, scanMode });
    return scanMode;
  },

  async markDraftStatus(
    uid: string,
    messageHash: string,
    status: 'approved' | 'dismissed',
  ): Promise<LocalSmsDraft[]> {
    const state = await readState(uid);
    const nextDrafts = state.drafts.filter((d) => d.messageHash !== messageHash);
    const handled = state.handledHashes.includes(messageHash)
      ? state.handledHashes
      : [...state.handledHashes, messageHash];
    await writeState(uid, {
      ...state,
      drafts: nextDrafts,
      handledHashes: handled,
    });
    return nextDrafts.filter((d) => d.status === 'pending');
  },

  async clearHandledAndRescanWindow(uid: string): Promise<void> {
    const state = await readState(uid);
    await writeState(uid, {
      ...state,
      lastScannedAtMs: null,
    });
  },

  async scanDeviceInbox(params: {
    uid: string;
    permission: ModulePermission;
    paymentSources: readonly PaymentSource[];
    aliases: readonly MerchantAlias[];
    categories: readonly ExpenseCategory[];
    existingConfirmedHashes?: ReadonlySet<string>;
  }): Promise<{ addedCount: number; pendingDrafts: LocalSmsDraft[]; lastScannedAtMs: number }> {
    if (!canUseSmsIngestion(params.permission)) {
      throw new RepositoryError(
        'unauthorized',
        'On-device SMS scanning is only available to Expense owners and editors.',
      );
    }

    const permStatus = getSmsPermissionStatus();
    if (permStatus !== 'granted') {
      throw new RepositoryError(
        'unauthorized',
        'SMS read permission has not been granted on this device.',
      );
    }

    const state = await readState(params.uid);
    const nowMs = Date.now();
    const defaultSinceMs = nowMs - INITIAL_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;
    const sinceMs = state.lastScannedAtMs
      ? Math.max(defaultSinceMs, state.lastScannedAtMs - 60_000)
      : defaultSinceMs;

    const rawMessages = await readSmsInboxSince({
      permission: params.permission,
      sinceMs,
      limit: 150,
    });

    const knownHashes = new Set<string>([
      ...state.handledHashes,
      ...state.drafts.map((d) => d.messageHash),
      ...(params.existingConfirmedHashes ? Array.from(params.existingConfirmedHashes) : []),
    ]);

    const newlyParsed: LocalSmsDraft[] = [];

    for (const raw of rawMessages) {
      const receivedAtIso = new Date(raw.dateMs).toISOString();
      const parsed = parseFinancialSms({
        body: raw.body,
        receivedAtIso,
        paymentSources: params.paymentSources,
        aliases: params.aliases,
        categories: params.categories,
      });
      if (!parsed) {
        continue;
      }

      const messageHash = await hashSmsBody(parsed.normalizedSms);
      if (knownHashes.has(messageHash)) {
        continue;
      }
      knownHashes.add(messageHash);

      newlyParsed.push({
        messageHash,
        sender: raw.address,
        receivedAt: receivedAtIso,
        parsedAmountPaise: parsed.amountPaise,
        parsedType: parsed.type,
        parsedMerchant: parsed.merchant,
        parsedLastFour: parsed.cardLastFour,
        parsedDate: parsed.transactionDate,
        suggestedCategoryId: parsed.suggestedCategoryId,
        matchedPaymentSourceId: parsed.paymentSourceId,
        matchedPaymentSourceName: parsed.paymentSourceName,
        matchedSourceType: parsed.sourceType,
        status: 'pending',
      });
    }

    const mergedDrafts = [...newlyParsed, ...state.drafts].sort((a, b) =>
      b.receivedAt.localeCompare(a.receivedAt),
    );

    await writeState(params.uid, {
      ...state,
      lastScannedAtMs: nowMs,
      drafts: mergedDrafts,
    });

    return {
      addedCount: newlyParsed.length,
      pendingDrafts: mergedDrafts.filter((d) => d.status === 'pending'),
      lastScannedAtMs: nowMs,
    };
  },
};
