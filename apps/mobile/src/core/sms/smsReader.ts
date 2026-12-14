import { PermissionsAndroid, Platform } from 'react-native';

import type { ModulePermission } from '@/core/domain';

import {
  addNativeBankSmsReceivedListener,
  hasNativeReadSmsPermission,
  hasNativeReceiveSmsPermission,
  type IncomingBankSmsEvent,
  isSmsReaderNativeAvailable,
  type RawSmsMessage,
  readNativeSmsInboxSince,
  setNativeActiveExpenseSpaceOwnerUid,
  setNativeBackgroundSmsAlertsEnabled,
  setNativeNotificationsEnabled,
  setNativeNotificationServiceUrl,
} from '../../../modules/sms-reader';

export type { IncomingBankSmsEvent, RawSmsMessage };

export type SmsPermissionStatus = 'granted' | 'denied' | 'never_ask_again' | 'unavailable';

const DEFAULT_SMS_LIMIT = 200;
const MAX_SMS_LIMIT = 500;

/**
 * Security guardrail (`docs/arch/01-security-model.md` §5, `ADR-0006`):
 * Active space members (`owner`, `editor`, and opt-in `viewer`) may scan their own device
 * SMS into the shared In Review queue (`smsDrafts`); non-members (`none`) are always denied.
 * Viewers can only submit their own parsed drafts — never approve, edit, or delete.
 */
export function canUseSmsIngestion(permission: ModulePermission): boolean {
  return permission === 'owner' || permission === 'editor' || permission === 'viewer';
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

export function getSmsReceivePermissionStatus(): SmsPermissionStatus {
  if (!isSmsIngestionSupported()) {
    return 'unavailable';
  }
  return hasNativeReceiveSmsPermission() ? 'granted' : 'denied';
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
  if (hasNativeReadSmsPermission() && hasNativeReceiveSmsPermission()) {
    return 'granted';
  }

  // Request READ_SMS and RECEIVE_SMS together (same Android SMS permission group -> one prompt).
  const results = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.READ_SMS,
    PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
  ]);
  const readResult = results[PermissionsAndroid.PERMISSIONS.READ_SMS];

  if (readResult === PermissionsAndroid.RESULTS.GRANTED || hasNativeReadSmsPermission()) {
    return 'granted';
  }
  if (readResult === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    return 'never_ask_again';
  }
  return 'denied';
}

export async function requestSmsReceivePermission(
  permission: ModulePermission,
): Promise<SmsPermissionStatus> {
  if (!canUseSmsIngestion(permission)) {
    return 'denied';
  }
  if (!isSmsIngestionSupported()) {
    return 'unavailable';
  }
  if (hasNativeReceiveSmsPermission()) {
    return 'granted';
  }

  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);

  if (result === PermissionsAndroid.RESULTS.GRANTED || hasNativeReceiveSmsPermission()) {
    return 'granted';
  }
  if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    return 'never_ask_again';
  }
  return 'denied';
}

export function setBackgroundSmsAlertsEnabled(enabled: boolean): void {
  if (!isSmsIngestionSupported()) {
    return;
  }
  setNativeBackgroundSmsAlertsEnabled(enabled);
}

export function syncNativeSmsNotificationsEnabled(enabled: boolean): void {
  if (!isSmsIngestionSupported()) {
    return;
  }
  setNativeNotificationsEnabled(enabled);
}

export function syncNativeActiveExpenseSpaceOwnerUid(ownerUid: string | null): void {
  if (!isSmsIngestionSupported()) {
    return;
  }
  const trimmed = ownerUid?.trim() ?? '';
  setNativeActiveExpenseSpaceOwnerUid(trimmed.length > 0 ? trimmed : null);
}

export function syncNativeNotificationServiceUrl(url: string | null): void {
  if (!isSmsIngestionSupported()) {
    return;
  }
  const normalized = (url?.trim() ?? '').replace(/\/+$/, '');
  setNativeNotificationServiceUrl(normalized.length > 0 ? normalized : null);
}

export function subscribeToIncomingBankSms(
  listener: (event: IncomingBankSmsEvent) => void,
): () => void {
  if (!isSmsIngestionSupported()) {
    return () => undefined;
  }
  const subscription = addNativeBankSmsReceivedListener(listener);
  return () => {
    subscription?.remove();
  };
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
