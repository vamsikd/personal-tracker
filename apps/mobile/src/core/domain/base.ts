export interface BaseEntity {
  id: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  schemaVersion: number;
}

export type ModulePermission = 'owner' | 'editor' | 'viewer' | 'none';

export type RepositoryErrorKind =
  | 'network'
  | 'unauthorized'
  | 'not_found'
  | 'validation'
  | 'unknown';

export class RepositoryError extends Error {
  public readonly kind: RepositoryErrorKind;
  public override readonly cause?: unknown;

  constructor(kind: RepositoryErrorKind, message: string, cause?: unknown) {
    super(message);
    this.name = 'RepositoryError';
    this.kind = kind;
    this.cause = cause;
    Object.setPrototypeOf(this, RepositoryError.prototype);
  }
}
