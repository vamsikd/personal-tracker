import { type EventSubscription, requireOptionalNativeModule } from 'expo-modules-core';

export interface RawSmsMessage {
  id: string;
  address: string;
  body: string;
  dateMs: number;
}

export interface IncomingBankSmsEvent {
  sender: string;
  dateMs: number;
}

interface SmsReaderNativeModule {
  hasReadSmsPermission(): boolean;
  hasReceiveSmsPermission?: () => boolean;
  isBackgroundSmsAlertsEnabled?: () => boolean;
  setBackgroundSmsAlertsEnabled?: (enabled: boolean) => void;
  setNativeNotificationsEnabled?: (enabled: boolean) => void;
  addListener?: (
    eventName: 'onBankSmsReceived',
    listener: (event: IncomingBankSmsEvent) => void,
  ) => EventSubscription;
  readInboxSinceAsync(sinceMs: number, limit: number): Promise<RawSmsMessage[]>;
}

const nativeModule = requireOptionalNativeModule<SmsReaderNativeModule>('PersonalTrackerSmsReader');

export function isSmsReaderNativeAvailable(): boolean {
  return nativeModule !== null;
}

export function hasNativeReadSmsPermission(): boolean {
  if (!nativeModule) {
    return false;
  }
  return nativeModule.hasReadSmsPermission();
}

export function hasNativeReceiveSmsPermission(): boolean {
  if (!nativeModule || typeof nativeModule.hasReceiveSmsPermission !== 'function') {
    return false;
  }
  return nativeModule.hasReceiveSmsPermission();
}

export function isNativeBackgroundSmsAlertsEnabled(): boolean {
  if (!nativeModule || typeof nativeModule.isBackgroundSmsAlertsEnabled !== 'function') {
    return false;
  }
  return nativeModule.isBackgroundSmsAlertsEnabled();
}

export function setNativeBackgroundSmsAlertsEnabled(enabled: boolean): void {
  if (!nativeModule || typeof nativeModule.setBackgroundSmsAlertsEnabled !== 'function') {
    return;
  }
  nativeModule.setBackgroundSmsAlertsEnabled(enabled);
}

export function setNativeNotificationsEnabled(enabled: boolean): void {
  if (!nativeModule || typeof nativeModule.setNativeNotificationsEnabled !== 'function') {
    return;
  }
  nativeModule.setNativeNotificationsEnabled(enabled);
}

export function addNativeBankSmsReceivedListener(
  listener: (event: IncomingBankSmsEvent) => void,
): EventSubscription | null {
  if (!nativeModule || typeof nativeModule.addListener !== 'function') {
    return null;
  }
  return nativeModule.addListener('onBankSmsReceived', listener);
}

export async function readNativeSmsInboxSince(
  sinceMs: number,
  limit = 200,
): Promise<RawSmsMessage[]> {
  if (!nativeModule) {
    return [];
  }
  return nativeModule.readInboxSinceAsync(sinceMs, limit);
}
