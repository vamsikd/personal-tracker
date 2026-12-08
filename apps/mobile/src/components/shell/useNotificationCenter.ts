import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { MODULE_LABELS, useAccess } from '@/core/access';
import {
  appendDismissedNotificationIds,
  type AppNotificationItem,
  filterActiveNotifications,
  loadDismissedNotificationIds,
  saveDismissedNotificationIds,
} from '@/core/notifications';

const DISMISSED_NOTIFICATIONS_QUERY_KEY = ['notifications', 'dismissed'] as const;

/**
 * Shared Notification Center state across all mounted module shells:
 *   - Merges cross-module sharing alerts (`useAccess`) with module-provided alerts
 *   - Synchronizes dismissed notification IDs across shells via TanStack Query + AsyncStorage
 */
export function useNotificationCenter(
  moduleNotifications: readonly AppNotificationItem[] = [],
) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    pendingIncomingShares,
    acceptedOutgoingShares,
    pendingShareChanges,
    acknowledgeShareChanges,
  } = useAccess();

  const dismissedQuery = useQuery({
    queryKey: DISMISSED_NOTIFICATIONS_QUERY_KEY,
    queryFn: loadDismissedNotificationIds,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const dismissMutation = useMutation({
    mutationFn: async (idsToAdd: readonly string[]) => {
      const current =
        queryClient.getQueryData<string[]>(DISMISSED_NOTIFICATIONS_QUERY_KEY) ?? [];
      const next = appendDismissedNotificationIds(current, idsToAdd);
      await saveDismissedNotificationIds(next);
      return next;
    },
    onMutate: async (idsToAdd) => {
      await queryClient.cancelQueries({ queryKey: DISMISSED_NOTIFICATIONS_QUERY_KEY });
      const previous =
        queryClient.getQueryData<string[]>(DISMISSED_NOTIFICATIONS_QUERY_KEY) ?? [];
      const next = appendDismissedNotificationIds(previous, idsToAdd);
      queryClient.setQueryData<string[]>(DISMISSED_NOTIFICATIONS_QUERY_KEY, next);
      return { previous };
    },
    onError: (_err, _ids, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(DISMISSED_NOTIFICATIONS_QUERY_KEY, ctx.previous);
      }
    },
    onSuccess: (next) => {
      queryClient.setQueryData<string[]>(DISMISSED_NOTIFICATIONS_QUERY_KEY, next);
    },
  });

  const crossModuleNotifications = useMemo<AppNotificationItem[]>(() => {
    const items: AppNotificationItem[] = [];

    for (const invite of pendingIncomingShares) {
      const moduleLabel = MODULE_LABELS[invite.moduleKey];
      const sender = invite.fromDisplayName ?? invite.fromEmail;
      const roleLabel = invite.role === 'editor' ? 'Editor' : 'Read-only';
      items.push({
        id: `share-invite-${invite.id}`,
        title: `Share invite: ${moduleLabel}`,
        subtitle: `${sender} invited you as ${roleLabel}. Tap to review.`,
        tone: 'primary',
        icon: 'share',
        onPress: () => {
          router.push({ pathname: '/module-sharing', params: { tab: 'invites' } });
        },
      });
    }

    for (const invite of acceptedOutgoingShares) {
      const moduleLabel = MODULE_LABELS[invite.moduleKey];
      const recipient = invite.toDisplayName ?? invite.toEmailLower;
      const roleLabel = invite.role === 'editor' ? 'Editor' : 'Read-only';
      items.push({
        id: `share-accepted-${invite.id}-${invite.updatedAt}`,
        title: `${moduleLabel} share accepted`,
        subtitle: `${recipient} joined as ${roleLabel}. Tap to manage.`,
        tone: 'success',
        icon: 'share',
        onPress: () => {
          router.push({ pathname: '/module-sharing', params: { tab: 'share' } });
        },
      });
    }

    if (pendingShareChanges.length > 0) {
      const firstChange = pendingShareChanges[0];
      const changeKey = pendingShareChanges
        .map((c) => `${c.moduleKey}:${c.kind}:${c.nextRole ?? 'none'}`)
        .join(',');
      items.push({
        id: `share-change-${changeKey}`,
        title: 'Module sharing updated',
        subtitle: firstChange
          ? `${MODULE_LABELS[firstChange.moduleKey]} access was updated. Tap to view.`
          : 'Your shared module access changed.',
        tone: 'primary',
        icon: 'share',
        onPress: () => {
          void acknowledgeShareChanges();
          router.push('/module-sharing');
        },
      });
    }

    return items;
  }, [
    acceptedOutgoingShares,
    acknowledgeShareChanges,
    pendingIncomingShares,
    pendingShareChanges,
    router,
  ]);

  const activeNotifications = useMemo(() => {
    const dismissedSet = new Set(dismissedQuery.data ?? []);
    return filterActiveNotifications(
      [...crossModuleNotifications, ...moduleNotifications],
      dismissedSet,
    );
  }, [crossModuleNotifications, dismissedQuery.data, moduleNotifications]);

  const dismiss = useCallback(
    (id: string) => {
      dismissMutation.mutate([id]);
    },
    [dismissMutation],
  );

  const clearAll = useCallback(() => {
    const ids = activeNotifications.map((item) => item.id);
    if (ids.length === 0) {
      return;
    }
    dismissMutation.mutate(ids);
  }, [activeNotifications, dismissMutation]);

  return {
    items: activeNotifications,
    count: activeNotifications.length,
    dismiss,
    clearAll,
  };
}
