import { requireOptionalNativeModule } from 'expo-modules-core';

export interface RawSmsMessage {
  id: string;
  address: string;
  body: string;
  dateMs: number;
}

interface SmsReaderNativeModule {
  hasReadSmsPermission(): boolean;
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

export async function readNativeSmsInboxSince(
  sinceMs: number,
  limit = 200,
): Promise<RawSmsMessage[]> {
  if (!nativeModule) {
    return [];
  }
  return nativeModule.readInboxSinceAsync(sinceMs, limit);
}
