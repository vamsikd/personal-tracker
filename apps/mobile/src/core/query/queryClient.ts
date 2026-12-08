import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, type AppStateStatus, Platform } from 'react-native';

/**
 * Phase 1 in-memory TanStack Query client (ADR-0002 §4):
 * - Firestore native SDK owns the single on-disk offline cache; no TanStack persistence in Phase 1.
 * - Mutations default to `offlineFirst` so optimistic UI updates stay responsive while offline.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: 30_000,
        networkMode: 'offlineFirst',
      },
      mutations: {
        retry: 0,
        networkMode: 'offlineFirst',
      },
    },
  });
}

/**
 * Connects TanStack Query's focus lifecycle to React Native `AppState` so returning
 * from background automatically refetches stale shared collections (expenses, SMS drafts, budgets).
 */
export function setupQueryFocusManager(): () => void {
  if (Platform.OS === 'web') {
    return () => undefined;
  }

  const onAppStateChange = (status: AppStateStatus) => {
    focusManager.setFocused(status === 'active');
  };

  const subscription = AppState.addEventListener('change', onAppStateChange);
  return () => {
    subscription.remove();
  };
}
