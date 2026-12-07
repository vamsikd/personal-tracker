import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { repositories } from '@/core/di';
import {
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
  useMerchantAliases,
  usePaymentSources,
} from './useExpensesData';

export function useSmsReviewQueue(options: { enableAutoScan?: boolean } = {}) {
  const queryClient = useQueryClient();
  const { userUid, spaceOwnerUid, permission, canRead, canWrite } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const hasAutoScannedRef = useRef(false);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const scanMutateRef = useRef<() => void>(() => undefined);
  const isScanningRef = useRef(false);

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

  const dismissDraftMutation = useMutation({
    mutationFn: (smsMessageHash: string) =>
      repositories.expenses.dismissSmsDraft(
        spaceOwnerUid,
        smsMessageHash,
        userUid,
        new Date().toISOString(),
      ),
    onSuccess: (_void, smsMessageHash) => {
      queryClient.setQueryData<SmsDraft[]>(
        expenseQueryKeys.smsDrafts(spaceOwnerUid),
        (prev) => (prev ? prev.filter((d) => d.smsMessageHash !== smsMessageHash) : prev),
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
    return detectPairedTransfers(reconciled);
  }, [aliases, categories, draftsQuery.data, paymentSources]);

  const autoScanEnabled = scanMode === 'on_open' || scanMode === 'instant';

  useEffect(() => {
    if (
      !options.enableAutoScan ||
      !isEligible ||
      !isSmsIngestionSupported() ||
      !autoScanEnabled ||
      hasAutoScannedRef.current
    ) {
      return;
    }
    hasAutoScannedRef.current = true;
    const status = getSmsPermissionStatus();
    if (status === 'granted') {
      scanMutateRef.current();
    }
  }, [autoScanEnabled, isEligible, options.enableAutoScan]);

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
