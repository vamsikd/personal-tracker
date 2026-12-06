import { RepositoryError } from '@/core/domain';

export function mapFirestoreError(error: unknown, fallbackMessage: string): RepositoryError {
  if (error instanceof RepositoryError) {
    return error;
  }
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return new RepositoryError('unauthorized', fallbackMessage, error);
  }
  if (code.includes('unavailable') || code.includes('network')) {
    return new RepositoryError('network', fallbackMessage, error);
  }
  if (code.includes('not-found')) {
    return new RepositoryError('not_found', fallbackMessage, error);
  }
  if (code.includes('invalid-argument')) {
    return new RepositoryError('validation', fallbackMessage, error);
  }
  return new RepositoryError(
    'unknown',
    error instanceof Error ? error.message : fallbackMessage,
    error,
  );
}
