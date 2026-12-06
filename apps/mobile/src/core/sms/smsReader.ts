import { PermissionsAndroid, Platform } from 'react-native';

import type { ModulePermission } from '@/core/domain';

import {
  hasNativeReadSmsPermission,
  isSmsReaderNativeAvailable,
  type RawSmsMessage,
  readNativeSmsInboxSince,
} from '../../../modules/sms-reader';

export type { RawSmsMessage };

export type SmsPermissionStatus = 'granted' | 'denied' | 'never_ask_again' | 'unavailable';

const DEFAULT_SMS_LIMIT = 200;
const MAX_SMS_LIMIT = 500;

/**
 * Security guardrail (`docs/arch/01-security-model.md` §5):
 * Read-only members (`viewer`) and non-members (`none`) MUST NEVER request `READ_SMS`
 * or scan device SMS. Only `owner` and `editor` roles may opt in.
 */
export function canUseSmsIngestion(permission: ModulePermission): boolean {
  return permission === 'owner' || permission === 'editor';
}

export function isSmsIngestionSupported(): boolean {
  return Platform.OS === 'android' && isSmsReaderNativeAvailable();
}

export function getSmsPermissionStatus(): SmsPermissionStatus {
  if (!isSmsIngestionSupported()) {
    return 'unavailable';
  }
  return hasNativeReadSmsPermission() ? 'granted' : 'denied';
}

export async function requestSmsReadPermission(
  permission: ModulePermission,
): Promise<SmsPermissionStatus> {
  if (!canUseSmsIngestion(permission)) {
    return 'denied';
  }
  if (!isSmsIngestionSupported()) {
    return 'unavailable';
  }
  if (hasNativeReadSmsPermission()) {
    return 'granted';
  }

  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
    title: 'Allow On-Device SMS Review',
    message:
      'Personal Tracker scans bank and UPI transaction alerts locally on your phone to draft expenses for your review. Raw SMS messages are never uploaded.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not Now',
  });

  if (result === PermissionsAndroid.RESULTS.GRANTED) {
    return 'granted';
  }
  if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    return 'never_ask_again';
  }
  return 'denied';
}

export async function readSmsInboxSince(params: {
  permission: ModulePermission;
  sinceMs: number;
  limit?: number;
}): Promise<RawSmsMessage[]> {
  if (!canUseSmsIngestion(params.permission)) {
    return [];
  }
  if (!isSmsIngestionSupported() || !hasNativeReadSmsPermission()) {
    return [];
  }

  const safeSinceMs = Number.isFinite(params.sinceMs) ? Math.max(0, Math.floor(params.sinceMs)) : 0;
  const rawLimit = params.limit ?? DEFAULT_SMS_LIMIT;
  const safeLimit = Number.isFinite(rawLimit)
    ? Math.min(MAX_SMS_LIMIT, Math.max(1, Math.floor(rawLimit)))
    : DEFAULT_SMS_LIMIT;

  return readNativeSmsInboxSince(safeSinceMs, safeLimit);
}
