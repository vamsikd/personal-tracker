import { QueryClient } from '@tanstack/react-query';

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
