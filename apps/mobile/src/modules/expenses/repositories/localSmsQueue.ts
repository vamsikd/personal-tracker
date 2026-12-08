import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

import { type ModulePermission, RepositoryError } from '@/core/domain';
import {
  canUseSmsIngestion,
  getSmsPermissionStatus,
  readSmsInboxSince,
  setBackgroundSmsAlertsEnabled,
} from '@/core/sms';

import {
  detectPairedTransfers,
  EXPENSE_SCHEMA_VERSION,
  type Expense,
  type ExpenseCategory,
  type MerchantAlias,
  normalizeSmsForHash,
  parseFinancialSms,
  type PaymentSource,
  reconcileSmsDraft,
  type SmsDraft,
  type SmsScanMode,
} from '../domain';

const INITIAL_LOOKBACK_DAYS = 7;

interface StoredSmsDevicePrefs {
  scanMode: SmsScanMode;
  lastScannedAtMs: number | null;
  /** Legacy local handled hashes preserved strictly as an extra local skip set after ADR-0006 migration. */
  handledHashes?: string[];
}

const DEFAULT_PREFS: StoredSmsDevicePrefs = {
  scanMode: 'manual',
  lastScannedAtMs: null,
};

function storageKey(uid: string): string {
  return `personal-tracker.expenses.smsQueue.v1.${uid}`;
}

export async function hashSmsBody(rawOrNormalizedBody: string): Promise<string> {
  const normalized = normalizeSmsForHash(rawOrNormalizedBody);
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normalized);
}

async function readPrefs(uid: string): Promise<StoredSmsDevicePrefs> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(uid));
    if (!raw) {
      return { ...DEFAULT_PREFS };
    }
    const parsed = JSON.parse(raw) as Partial<StoredSmsDevicePrefs>;
    const scanMode: SmsScanMode =
      parsed.scanMode === 'off' ||
      parsed.scanMode === 'manual' ||
      parsed.scanMode === 'on_open' ||
      parsed.scanMode === 'instant'
        ? parsed.scanMode
        : 'manual';
    return {
      scanMode,
      lastScannedAtMs: typeof parsed.lastScannedAtMs === 'number' ? parsed.lastScannedAtMs : null,
      handledHashes: Array.isArray(parsed.handledHashes) ? parsed.handledHashes : undefined,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

async function writePrefs(uid: string, prefs: StoredSmsDevicePrefs): Promise<void> {
  await AsyncStorage.setItem(storageKey(uid), JSON.stringify(prefs));
}

function hasDraftChanged(prev: SmsDraft, next: SmsDraft): boolean {
  return (
    prev.paymentSourceId !== next.paymentSourceId ||
    prev.paymentSourceName !== next.paymentSourceName ||
    prev.sourceSms !== next.sourceSms ||
    prev.type !== next.type ||
    prev.merchant !== next.merchant ||
    prev.rawCounterparty !== next.rawCounterparty ||
    prev.cardLastFour !== next.cardLastFour ||
    prev.accountSuffix !== next.accountSuffix ||
    prev.categoryId !== next.categoryId ||
    prev.categoryName !== next.categoryName ||
    (prev.transferDirection ?? null) !== (next.transferDirection ?? null) ||
    (prev.transferDirectionLabel ?? null) !== (next.transferDirectionLabel ?? null)
  );
}

export const localSmsQueueRepository = {
  async getDevicePrefs(uid: string): Promise<{
    scanMode: SmsScanMode;
    lastScannedAtMs: number | null;
  }> {
    const prefs = await readPrefs(uid);
    setBackgroundSmsAlertsEnabled(prefs.scanMode === 'instant');
    return {
      scanMode: prefs.scanMode,
      lastScannedAtMs: prefs.lastScannedAtMs,
    };
  },

  async setScanMode(uid: string, scanMode: SmsScanMode): Promise<SmsScanMode> {
    const prefs = await readPrefs(uid);
    await writePrefs(uid, { ...prefs, scanMode });
    setBackgroundSmsAlertsEnabled(scanMode === 'instant');
    return scanMode;
  },

  /**
   * Reads recent Android SMS strictly on-device, filters out OTPs/promos/handled hashes,
   * re-applies latest parser rules & Tier-2 cross-SMS transfer pairing, and returns ONLY
   * the new/changed `SmsDraft` payloads that the current role is permitted to upsert to Firestore.
   */
  async scanDeviceInbox(params: {
    actorUid: string;
    permission: ModulePermission;
    paymentSources: readonly PaymentSource[];
    aliases: readonly MerchantAlias[];
    categories: readonly ExpenseCategory[];
    existingDrafts: readonly SmsDraft[];
    existingConfirmedOrDismissedHashes: ReadonlySet<string>;
    recentExpenses?: readonly Expense[];
  }): Promise<{
    addedCount: number;
    refreshedCount: number;
    draftsToWrite: SmsDraft[];
    lastScannedAtMs: number;
  }> {
    if (!canUseSmsIngestion(params.permission)) {
      throw new RepositoryError(
        'unauthorized',
        'On-device SMS scanning requires access to this Expense space.',
      );
    }

    const permStatus = getSmsPermissionStatus();
    if (permStatus !== 'granted') {
      throw new RepositoryError(
        'unauthorized',
        'SMS read permission has not been granted on this device.',
      );
    }

    const prefs = await readPrefs(params.actorUid);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const lookbackSinceMs = nowMs - INITIAL_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;
    const canWriteAllDrafts = params.permission === 'owner' || params.permission === 'editor';

    const rawMessages = await readSmsInboxSince({
      permission: params.permission,
      sinceMs: lookbackSinceMs,
      limit: 150,
    });

    const skipHashes = new Set<string>([
      ...(prefs.handledHashes ?? []),
      ...Array.from(params.existingConfirmedOrDismissedHashes),
    ]);

    const existingByHash = new Map<string, SmsDraft>();
    for (const draft of params.existingDrafts) {
      existingByHash.set(draft.smsMessageHash, draft);
    }

    const seenInScan = new Set<string>();
    const newlyParsed: SmsDraft[] = [];
    const refreshedByHash = new Map<string, SmsDraft>();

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

      const smsMessageHash = await hashSmsBody(parsed.normalizedSms);
      if (skipHashes.has(smsMessageHash) || seenInScan.has(smsMessageHash)) {
        continue;
      }
      seenInScan.add(smsMessageHash);

      const existing = existingByHash.get(smsMessageHash);
      if (existing?.manuallyEdited) {
        refreshedByHash.set(smsMessageHash, existing);
        continue;
      }

      const keepPersistedTransfer =
        existing?.type === 'transfer' &&
        Boolean(existing.transferDirectionLabel) &&
        parsed.type !== 'refund' &&
        !parsed.transferDirectionLabel;

      const freshDraft: SmsDraft = {
        id: smsMessageHash,
        createdByUid: existing?.createdByUid ?? params.actorUid,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion: existing?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
        amountPaise: parsed.amountPaise,
        type: keepPersistedTransfer ? 'transfer' : parsed.type,
        categoryId: keepPersistedTransfer ? 'cat_transfer' : parsed.suggestedCategoryId,
        categoryName: keepPersistedTransfer ? 'Transfer' : parsed.suggestedCategoryName,
        merchant: parsed.merchant,
        notes: parsed.merchant,
        transactionDate: parsed.transactionDate,
        paymentSourceId: parsed.paymentSourceId,
        paymentSourceName: parsed.paymentSourceName,
        sourceType: parsed.sourceType,
        cardLastFour: parsed.cardLastFour,
        entryMethod: 'sms_auto',
        smsMessageHash,
        sourceSms: raw.body.trim().slice(0, 600),
        sender: (raw.address || 'BANK').trim().slice(0, 64),
        receivedAt: receivedAtIso,
        rawCounterparty: parsed.rawCounterparty,
        accountSuffix: parsed.accountSuffix,
        transferDirection:
          parsed.transferDirection ??
          (keepPersistedTransfer ? (existing?.transferDirection ?? null) : null),
        transferDirectionLabel:
          parsed.transferDirectionLabel ??
          (keepPersistedTransfer ? (existing?.transferDirectionLabel ?? null) : null),
      };

      if (existing) {
        refreshedByHash.set(smsMessageHash, freshDraft);
      } else {
        newlyParsed.push(freshDraft);
      }
    }

    const updatedExisting = params.existingDrafts.map((draft) => {
      const refreshed = refreshedByHash.get(draft.smsMessageHash);
      if (refreshed) {
        return refreshed;
      }
      return reconcileSmsDraft({
        draft,
        paymentSources: params.paymentSources,
        aliases: params.aliases,
        categories: params.categories,
      });
    });

    const sortedDrafts = [...newlyParsed, ...updatedExisting].sort((a, b) =>
      b.receivedAt.localeCompare(a.receivedAt),
    );

    // Tier 2: Pair opposite-flow SMS across ALL pending drafts in the space (including multi-phone!)
    const pairedDrafts = detectPairedTransfers(sortedDrafts, params.recentExpenses ?? []);

    const draftsToWrite: SmsDraft[] = [];
    let refreshedCount = 0;

    for (const draft of pairedDrafts) {
      const prev = existingByHash.get(draft.smsMessageHash);
      if (!prev) {
        draftsToWrite.push(draft);
        continue;
      }
      const canModifyThisDraft = canWriteAllDrafts || prev.createdByUid === params.actorUid;
      if (canModifyThisDraft && hasDraftChanged(prev, draft)) {
        refreshedCount += 1;
        draftsToWrite.push({
          ...draft,
          updatedAt: nowIso,
        });
      }
    }

    await writePrefs(params.actorUid, {
      ...prefs,
      lastScannedAtMs: nowMs,
    });

    return {
      addedCount: newlyParsed.length,
      refreshedCount,
      draftsToWrite,
      lastScannedAtMs: nowMs,
    };
  },
};
