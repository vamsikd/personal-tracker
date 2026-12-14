import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/core/auth';
import { getEnvConfigResult } from '@/core/config';
import { repositories } from '@/core/di';
import {
  dispatchSmsDraftNotificationBestEffort,
  formatSafeSmsDraftSummary,
  getNotificationsEnabled,
  REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
  sendLocalNotification,
} from '@/core/notifications';
import {
  canUseSmsIngestion,
  getSmsPermissionStatus,
  isSmsIngestionSupported,
  subscribeToIncomingBankSms,
} from '@/core/sms';

import {
  detectPairedTransfers,
  type Expense,
  reconcileSmsDraft,
  type SmsDraft,
  type SmsScanMode,
} from '../domain';
import { hashSmsBody, localSmsQueueRepository } from '../repositories';

import { expenseQueryKeys } from './expenseQueryKeys';
import {
  useExpenseCategories,
  useExpenseSpace,
  useExpensesRange,
  useMerchantAliases,
  usePaymentSources,
} from './useExpensesData';

export function useSmsReviewQueue(options: { enableAutoScan?: boolean } = {}) {
  const queryClient = useQueryClient();
  const { getIdToken } = useAuth();
  const { userUid, spaceOwnerUid, permission, canRead, canWrite } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const { data: recentExpenses = [] } = useExpensesRange();
  const autoScannedForUidRef = useRef<string | null>(null);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const scanMutateRef = useRef<() => void>(() => undefined);
  const isScanningRef = useRef(false);
  const pendingDraftsRef = useRef<SmsDraft[]>([]);

  const isEligible = Boolean(userUid) && canRead && canUseSmsIngestion(permission);

  const devicePrefsQuery = useQuery({
    queryKey: expenseQueryKeys.smsQueue(userUid),
    queryFn: () => localSmsQueueRepository.getDevicePrefs(userUid),
    enabled: Boolean(userUid),
  });

  const draftsQuery = useQuery({
    queryKey: expenseQueryKeys.smsDrafts(spaceOwnerUid),
    queryFn: () => repositories.expenses.listSmsDrafts(spaceOwnerUid),
    enabled: Boolean(spaceOwnerUid) && canRead,
  });

  // Real-time shared space sync while app is open (single listener owned by Home's auto-scan hook).
  useEffect(() => {
    if (!options.enableAutoScan || !spaceOwnerUid || !canRead) {
      return;
    }
    const subscribe = repositories.expenses.subscribeSmsDrafts;
    if (!subscribe) {
      return;
    }

    let initialized = false;
    let previousCount = 0;
    const seenHashes = new Set<string>();

    const unsubscribe = subscribe(spaceOwnerUid, (drafts) => {
      queryClient.setQueryData<SmsDraft[]>(expenseQueryKeys.smsDrafts(spaceOwnerUid), drafts);

      if (!initialized) {
        initialized = true;
        previousCount = drafts.length;
        for (const d of drafts) {
          seenHashes.add(d.smsMessageHash);
        }
        return;
      }

      const newlyAddedByOtherMember = drafts.filter(
        (d) => !seenHashes.has(d.smsMessageHash) && d.createdByUid !== userUid,
      );
      for (const d of drafts) {
        seenHashes.add(d.smsMessageHash);
      }

      if (drafts.length < previousCount) {
        // Another member approved/dismissed drafts — refresh shared expense totals too.
        void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.all(spaceOwnerUid) });
      }
      previousCount = drafts.length;

      if (newlyAddedByOtherMember.length > 0) {
        const count = newlyAddedByOtherMember.length;
        void getNotificationsEnabled().then((allowed) => {
          if (!allowed) {
            return;
          }
          void sendLocalNotification({
            title: `${count} new ${count === 1 ? 'transaction' : 'transactions'} to review`,
            body: 'A member of your shared space synced new bank SMS drafts.',
            channelId: REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
          }).catch(() => undefined);
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [canRead, options.enableAutoScan, queryClient, spaceOwnerUid, userUid]);

  const scanMutation = useMutation({
    mutationFn: async () => {
      if (!userUid || !spaceOwnerUid) {
        throw new Error('Must be signed in to scan SMS.');
      }
      const [recent, dismissedHashes, existingDrafts] = await Promise.all([
        repositories.expenses.listExpenses(spaceOwnerUid),
        repositories.expenses.listDismissedSmsHashes(spaceOwnerUid),
        repositories.expenses.listSmsDrafts(spaceOwnerUid),
      ]);

      const existingConfirmedOrDismissedHashes = new Set<string>(dismissedHashes);
      for (const item of recent) {
        if (item.smsMessageHash) {
          existingConfirmedOrDismissedHashes.add(item.smsMessageHash);
        }
      }

      const existingDraftHashes = new Set(existingDrafts.map((draft) => draft.smsMessageHash));

      const result = await localSmsQueueRepository.scanDeviceInbox({
        actorUid: userUid,
        permission,
        paymentSources,
        aliases,
        categories,
        existingDrafts,
        existingConfirmedOrDismissedHashes,
        recentExpenses: recent,
      });

      if (result.draftsToWrite.length > 0) {
        await repositories.expenses.upsertSmsDrafts(spaceOwnerUid, result.draftsToWrite);

        const envResult = getEnvConfigResult();
        const notificationServiceUrl = envResult.ok
          ? envResult.config.notificationServiceUrl
          : undefined;
        if (notificationServiceUrl) {
          const newlyAddedDrafts = result.draftsToWrite.filter(
            (draft) => !existingDraftHashes.has(draft.smsMessageHash),
          );
          if (newlyAddedDrafts.length > 0) {
            void Promise.allSettled(
              newlyAddedDrafts.map((draft) =>
                dispatchSmsDraftNotificationBestEffort({
                  serviceUrl: notificationServiceUrl,
                  getIdToken: () => getIdToken(false),
                  spaceOwnerUid,
                  senderUid: userUid,
                  smsMessageHash: draft.smsMessageHash,
                  safeSummary: formatSafeSmsDraftSummary(draft),
                }),
              ),
            );
          }
        }
      }

      if (result.addedCount > 0) {
        const notificationsAllowed = await getNotificationsEnabled();
        if (notificationsAllowed) {
          await sendLocalNotification({
            title: `${result.addedCount} new ${result.addedCount === 1 ? 'expense' : 'expenses'} detected`,
            body: 'Review and approve detected bank SMS transactions in Expense Tracker.',
            channelId: REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
          }).catch(() => undefined);
        }
      }

      return result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsDrafts(spaceOwnerUid) });
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsQueue(userUid) });
    },
  });

  const setModeMutation = useMutation({
    mutationFn: (mode: SmsScanMode) => localSmsQueueRepository.setScanMode(userUid, mode),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsQueue(userUid) });
    },
  });

  const approveDraftMutation = useMutation({
    mutationFn: (args: { smsMessageHash: string; expense: Expense }) =>
      repositories.expenses.approveSmsDraft(spaceOwnerUid, args.smsMessageHash, args.expense),
    onSuccess: (_saved, args) => {
      queryClient.setQueryData<SmsDraft[]>(
        expenseQueryKeys.smsDrafts(spaceOwnerUid),
        (prev) => (prev ? prev.filter((d) => d.smsMessageHash !== args.smsMessageHash) : prev),
      );
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.all(spaceOwnerUid) });
    },
  });

  const updateDraftMutation = useMutation({
    mutationFn: async (updated: SmsDraft) => {
      await repositories.expenses.upsertSmsDrafts(spaceOwnerUid, [updated]);
      return updated;
    },
    onMutate: async (updated) => {
      const key = expenseQueryKeys.smsDrafts(spaceOwnerUid);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<SmsDraft[]>(key);
      queryClient.setQueryData<SmsDraft[]>(key, (prev) =>
        prev
          ? prev.map((d) => (d.smsMessageHash === updated.smsMessageHash ? updated : d))
          : prev,
      );
      return { previous };
    },
    onError: (_err, _updated, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(expenseQueryKeys.smsDrafts(spaceOwnerUid), ctx.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsDrafts(spaceOwnerUid) });
    },
  });

  const dismissDraftMutation = useMutation({
    mutationFn: async (smsMessageHash: string) => {
      const nowIso = new Date().toISOString();
      const liveDrafts = pendingDraftsRef.current;
      const dismissing = liveDrafts.find((d) => d.smsMessageHash === smsMessageHash);

      // If the user is deleting one duplicate leg of a paired transfer, persist the
      // surviving leg's `transfer` type + `From → To` label first so it never reverts
      // back to a normal `expense` once its partner disappears from In Review.
      const preservedPartners: SmsDraft[] = [];
      if (dismissing?.type === 'transfer' && dismissing.transferDirectionLabel && canWrite) {
        const rawDrafts =
          queryClient.getQueryData<SmsDraft[]>(expenseQueryKeys.smsDrafts(spaceOwnerUid)) ?? [];
        const rawByHash = new Map(rawDrafts.map((d) => [d.smsMessageHash, d]));
        for (const candidate of liveDrafts) {
          if (
            candidate.smsMessageHash !== smsMessageHash &&
            candidate.type === 'transfer' &&
            candidate.amountPaise === dismissing.amountPaise &&
            candidate.transferDirectionLabel === dismissing.transferDirectionLabel
          ) {
            const rawDoc = rawByHash.get(candidate.smsMessageHash);
            if (
              rawDoc &&
              (rawDoc.type !== 'transfer' ||
                rawDoc.transferDirectionLabel !== candidate.transferDirectionLabel)
            ) {
              preservedPartners.push({
                ...candidate,
                updatedAt: nowIso,
              });
            }
          }
        }
      }

      if (preservedPartners.length > 0) {
        await repositories.expenses.upsertSmsDrafts(spaceOwnerUid, preservedPartners);
      }

      await repositories.expenses.dismissSmsDraft(spaceOwnerUid, smsMessageHash, userUid, nowIso);
      return preservedPartners;
    },
    onSuccess: (preservedPartners, smsMessageHash) => {
      const preservedByHash = new Map(preservedPartners.map((d) => [d.smsMessageHash, d]));
      queryClient.setQueryData<SmsDraft[]>(expenseQueryKeys.smsDrafts(spaceOwnerUid), (prev) =>
        prev
          ? prev
              .filter((d) => d.smsMessageHash !== smsMessageHash)
              .map((d) => preservedByHash.get(d.smsMessageHash) ?? d)
          : prev,
      );
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsDrafts(spaceOwnerUid) });
    },
  });

  const scanMode = devicePrefsQuery.data?.scanMode ?? 'manual';

  useEffect(() => {
    scanMutateRef.current = () => {
      scanMutation.mutate();
    };
    isScanningRef.current = scanMutation.isPending;
  }, [scanMutation]);

  const pendingDrafts = useMemo(() => {
    const rawDrafts = draftsQuery.data ?? [];
    if (rawDrafts.length === 0) {
      return rawDrafts;
    }
    const reconciled = rawDrafts.map((draft) =>
      reconcileSmsDraft({
        draft,
        paymentSources,
        aliases,
        categories,
      }),
    );
    return detectPairedTransfers(reconciled, recentExpenses);
  }, [aliases, categories, draftsQuery.data, paymentSources, recentExpenses]);

  useEffect(() => {
    pendingDraftsRef.current = pendingDrafts;
  }, [pendingDrafts]);

  const autoScanEnabled = scanMode === 'on_open' || scanMode === 'instant';

  useEffect(() => {
    if (
      !options.enableAutoScan ||
      !isEligible ||
      !isSmsIngestionSupported() ||
      !autoScanEnabled ||
      autoScannedForUidRef.current === userUid
    ) {
      return;
    }
    autoScannedForUidRef.current = userUid;
    const status = getSmsPermissionStatus();
    if (status === 'granted') {
      scanMutateRef.current();
    }
  }, [autoScanEnabled, isEligible, options.enableAutoScan, userUid]);

  useEffect(() => {
    if (!options.enableAutoScan || !isEligible || !isSmsIngestionSupported() || !autoScanEnabled) {
      return;
    }

    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (
        prevState === 'background' &&
        nextState === 'active' &&
        !isScanningRef.current &&
        getSmsPermissionStatus() === 'granted'
      ) {
        scanMutateRef.current();
      }
    });

    return () => {
      sub.remove();
    };
  }, [autoScanEnabled, isEligible, options.enableAutoScan]);

  useEffect(() => {
    if (
      !options.enableAutoScan ||
      !isEligible ||
      !isSmsIngestionSupported() ||
      scanMode !== 'instant'
    ) {
      return;
    }

    let pendingTimer: ReturnType<typeof setTimeout> | null = null;

    const unsubscribe = subscribeToIncomingBankSms(() => {
      if (pendingTimer) {
        clearTimeout(pendingTimer);
      }
      // Wait briefly so Android's SMS provider finishes committing the new message to Inbox.
      pendingTimer = setTimeout(() => {
        pendingTimer = null;
        if (!isScanningRef.current && getSmsPermissionStatus() === 'granted') {
          scanMutateRef.current();
        }
      }, 1200);
    });

    return () => {
      if (pendingTimer) {
        clearTimeout(pendingTimer);
      }
      unsubscribe();
    };
  }, [isEligible, options.enableAutoScan, scanMode]);

  return {
    isEligible,
    canManageDrafts: canWrite,
    scanMode,
    lastScannedAtMs: devicePrefsQuery.data?.lastScannedAtMs ?? null,
    pendingDrafts,
    pendingCount: pendingDrafts.length,
    isLoading: draftsQuery.isLoading,
    isRefetching: draftsQuery.isRefetching,
    isScanning: scanMutation.isPending,
    scanError: scanMutation.error instanceof Error ? scanMutation.error.message : null,
    lastScanAddedCount: scanMutation.data?.addedCount ?? null,
    refetch: () => draftsQuery.refetch(),
    scanNow: () => scanMutation.mutateAsync(),
    setScanMode: (mode: SmsScanMode) => setModeMutation.mutateAsync(mode),
    approveDraft: (args: { smsMessageHash: string; expense: Expense }) =>
      approveDraftMutation.mutateAsync(args),
    updateDraft: (draft: SmsDraft) => updateDraftMutation.mutateAsync(draft),
    dismissDraft: (smsMessageHash: string) => dismissDraftMutation.mutateAsync(smsMessageHash),
    computeSmsHashAndCheckDuplicate: async (
      normalizedSms: string,
    ): Promise<{ hash: string; duplicate: Expense | null }> => {
      const hash = await hashSmsBody(normalizedSms);
      const duplicate = spaceOwnerUid
        ? await repositories.expenses.findBySmsHash(spaceOwnerUid, hash)
        : null;
      return { hash, duplicate };
    },
  };
}
