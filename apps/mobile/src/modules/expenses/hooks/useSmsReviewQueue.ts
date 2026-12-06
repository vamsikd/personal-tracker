import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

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
} from '@/core/sms';

import { type Expense, reconcileSmsDraft, type SmsScanMode } from '../domain';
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
  const { userUid, spaceOwnerUid, permission, canWrite } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const hasAutoScannedRef = useRef(false);

  const isEligible = Boolean(userUid) && canWrite && canUseSmsIngestion(permission);

  const queueQuery = useQuery({
    queryKey: expenseQueryKeys.smsQueue(userUid),
    queryFn: () => localSmsQueueRepository.getQueueState(userUid),
    enabled: Boolean(userUid),
  });

  const scanMutation = useMutation({
    mutationFn: async () => {
      if (!userUid) {
        throw new Error('Must be signed in to scan SMS.');
      }
      const recent = await repositories.expenses.listExpenses(spaceOwnerUid);
      const existingConfirmedHashes = new Set<string>();
      for (const item of recent) {
        if (item.smsMessageHash) {
          existingConfirmedHashes.add(item.smsMessageHash);
        }
      }

      const result = await localSmsQueueRepository.scanDeviceInbox({
        uid: userUid,
        permission,
        paymentSources,
        aliases,
        categories,
        existingConfirmedHashes,
      });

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
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsQueue(userUid) });
    },
  });

  const setModeMutation = useMutation({
    mutationFn: (mode: SmsScanMode) => localSmsQueueRepository.setScanMode(userUid, mode),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsQueue(userUid) });
    },
  });

  const updateDraftMutation = useMutation({
    mutationFn: (args: { messageHash: string; status: 'approved' | 'dismissed' }) =>
      localSmsQueueRepository.markDraftStatus(userUid, args.messageHash, args.status),
    onSuccess: (nextPendingDrafts) => {
      queryClient.setQueryData(
        expenseQueryKeys.smsQueue(userUid),
        (
          prev:
            | {
                scanMode: SmsScanMode;
                lastScannedAtMs: number | null;
                pendingDrafts: typeof nextPendingDrafts;
              }
            | undefined,
        ) =>
          prev
            ? {
                ...prev,
                pendingDrafts: nextPendingDrafts,
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: expenseQueryKeys.smsQueue(userUid) });
    },
  });

  const scanMode = queueQuery.data?.scanMode ?? 'manual';

  const pendingDrafts = useMemo(() => {
    const rawDrafts = queueQuery.data?.pendingDrafts ?? [];
    if (rawDrafts.length === 0) {
      return rawDrafts;
    }
    return rawDrafts.map((draft) =>
      reconcileSmsDraft({
        draft,
        paymentSources,
        aliases,
        categories,
      }),
    );
  }, [aliases, categories, paymentSources, queueQuery.data?.pendingDrafts]);

  useEffect(() => {
    if (
      !options.enableAutoScan ||
      !isEligible ||
      !isSmsIngestionSupported() ||
      scanMode !== 'on_open' ||
      hasAutoScannedRef.current
    ) {
      return;
    }
    hasAutoScannedRef.current = true;
    const status = getSmsPermissionStatus();
    if (status === 'granted') {
      scanMutation.mutate();
    }
  }, [isEligible, options.enableAutoScan, scanMode, scanMutation]);

  return {
    isEligible,
    scanMode,
    lastScannedAtMs: queueQuery.data?.lastScannedAtMs ?? null,
    pendingDrafts,
    pendingCount: pendingDrafts.length,
    isLoading: queueQuery.isLoading,
    isScanning: scanMutation.isPending,
    scanError: scanMutation.error instanceof Error ? scanMutation.error.message : null,
    lastScanAddedCount: scanMutation.data?.addedCount ?? null,
    scanNow: () => scanMutation.mutateAsync(),
    setScanMode: (mode: SmsScanMode) => setModeMutation.mutateAsync(mode),
    markApproved: (messageHash: string) =>
      updateDraftMutation.mutateAsync({ messageHash, status: 'approved' }),
    dismissDraft: (messageHash: string) =>
      updateDraftMutation.mutateAsync({ messageHash, status: 'dismissed' }),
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
