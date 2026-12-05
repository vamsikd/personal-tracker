import * as Crypto from 'expo-crypto';

/**
 * Generates a client-side UUIDv4 identifier for new domain entities.
 */
export function generateId(): string {
  return Crypto.randomUUID();
}
