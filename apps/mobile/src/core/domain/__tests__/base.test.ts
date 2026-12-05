import { RepositoryError } from '../base';

describe('RepositoryError', () => {
  it('preserves kind, message, cause, and instanceof semantics', () => {
    const rootCause = new Error('permission-denied');
    const error = new RepositoryError('unauthorized', 'Access denied', rootCause);

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(RepositoryError);
    expect(error.name).toBe('RepositoryError');
    expect(error.kind).toBe('unauthorized');
    expect(error.message).toBe('Access denied');
    expect(error.cause).toBe(rootCause);
  });
});
