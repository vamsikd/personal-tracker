import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteDoc, doc, setDoc } from '@react-native-firebase/firestore';
import {
  getInitialNotification,
  getMessaging,
  getToken,
  onNotificationOpenedApp,
  onTokenRefresh,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getFirebaseFirestore } from '@/core/firebase';
import { generateId } from '@/core/utils';

import {
  ensureNotificationPermissionIfUndetermined,
  getNotificationPermissionStatus,
} from './localNotifications';

const FCM_DEVICE_ID_STORAGE_KEY = 'personal-tracker.notifications.fcmDeviceId.v1';
const DEFAULT_EXPENSES_REVIEW_DEEP_LINK = 'personaltracker://transactions?tab=review';

export type NotificationDeepLinkRoute =
  | {
      pathname: '/(tabs)/transactions';
      params: { tab: 'transactions' | 'review'; ts: string };
    }
  | {
      pathname: '/module-sharing';
      params: { tab: 'invites' };
    };

function isSupportedPushPlatform(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function getOrCreateFcmDeviceId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(FCM_DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
  } catch {
    // Fall through to generate an in-memory/new UUID.
  }

  const nextId = generateId();
  try {
    await AsyncStorage.setItem(FCM_DEVICE_ID_STORAGE_KEY, nextId);
  } catch {
    // Best-effort persistence only.
  }
  return nextId;
}

async function writeDeviceToken(uid: string, deviceId: string, token: string): Promise<void> {
  const trimmedToken = token.trim();
  if (trimmedToken.length < 10) {
    return;
  }

  const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
  const appVersion = Constants.expoConfig?.version ?? null;
  const db = getFirebaseFirestore();
  await setDoc(doc(db, 'users', uid, 'deviceTokens', deviceId), {
    deviceId,
    token: trimmedToken,
    platform,
    updatedAt: new Date().toISOString(),
    appVersion,
  });
}

/**
 * Registers the current FCM token under `users/{uid}/deviceTokens/{deviceId}` without prompting
 * when notification permission is already granted (e.g. immediately after toggling Notifications ON).
 */
export async function registerFcmDeviceToken(uid: string): Promise<void> {
  if (!uid || !isSupportedPushPlatform()) {
    return;
  }

  const permission = await getNotificationPermissionStatus();
  if (permission !== 'granted') {
    return;
  }

  const deviceId = await getOrCreateFcmDeviceId();
  const messaging = getMessaging();

  try {
    const token = await getToken(messaging);
    if (token) {
      await writeDeviceToken(uid, deviceId, token);
    }
  } catch {
    // Non-blocking: offline or Play Services unavailability should never break caller UX.
  }
}

/**
 * Requests notification permission (if undetermined), registers the current FCM token
 * under `users/{uid}/deviceTokens/{deviceId}`, and keeps it updated on refresh.
 */
export async function registerAndWatchFcmToken(uid: string): Promise<() => void> {
  if (!uid || !isSupportedPushPlatform()) {
    return () => undefined;
  }

  const permission = await ensureNotificationPermissionIfUndetermined();
  if (permission !== 'granted') {
    return () => undefined;
  }

  const deviceId = await getOrCreateFcmDeviceId();
  const messaging = getMessaging();

  try {
    const token = await getToken(messaging);
    if (token) {
      await writeDeviceToken(uid, deviceId, token);
    }
  } catch {
    // Non-blocking: offline or Play Services unavailability should never break app boot.
  }

  const unsubscribeRefresh = onTokenRefresh(messaging, (nextToken) => {
    void writeDeviceToken(uid, deviceId, nextToken).catch(() => undefined);
  });

  return () => {
    unsubscribeRefresh();
  };
}

/**
 * Deletes the device's registered FCM token from `users/{uid}/deviceTokens/{deviceId}` on sign-out.
 * Must run before Firebase `signOut()` clears auth credentials so self-only Firestore rules allow it.
 */
export async function unregisterFcmDeviceToken(uid: string | null | undefined): Promise<void> {
  if (!uid || !isSupportedPushPlatform()) {
    return;
  }

  try {
    const deviceId = await AsyncStorage.getItem(FCM_DEVICE_ID_STORAGE_KEY);
    if (!deviceId || deviceId.trim().length === 0) {
      return;
    }
    const db = getFirebaseFirestore();
    await deleteDoc(doc(db, 'users', uid, 'deviceTokens', deviceId.trim()));
  } catch {
    // Best-effort cleanup: offline sign-out must still complete cleanly.
  }
}

export function resolveNotificationDeepLink(
  rawDeepLink: string | null | undefined,
): NotificationDeepLinkRoute | null {
  if (!rawDeepLink) {
    return null;
  }

  const trimmed = rawDeepLink.trim();
  if (!trimmed.startsWith('personaltracker://')) {
    return null;
  }

  const withoutScheme = trimmed.slice('personaltracker://'.length);
  const [rawTarget, rawQuery = ''] = withoutScheme.split('?');
  const target = (rawTarget ?? '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const searchParams = new URLSearchParams(rawQuery);

  if (target === 'transactions') {
    const tab = searchParams.get('tab') === 'review' ? 'review' : 'transactions';
    return {
      pathname: '/(tabs)/transactions',
      params: {
        tab,
        ts: String(Date.now()),
      },
    };
  }

  if (target === 'module-sharing') {
    return {
      pathname: '/module-sharing',
      params: { tab: 'invites' },
    };
  }

  return null;
}

export function extractDeepLinkFromRemoteMessage(message: RemoteMessage): string | null {
  const deepLink = message.data?.deepLink;
  if (typeof deepLink === 'string' && deepLink.trim().length > 0) {
    return deepLink.trim();
  }

  if (message.data?.moduleKey === 'expenses') {
    return DEFAULT_EXPENSES_REVIEW_DEEP_LINK;
  }

  return null;
}

/**
 * Subscribes to background/killed FCM notification taps without posting foreground OS banners,
 * invoking `onDeepLink` with the target URI.
 */
export function subscribeToFcmNotifications(onDeepLink: (deepLink: string) => void): () => void {
  if (!isSupportedPushPlatform()) {
    return () => undefined;
  }

  let disposed = false;
  const handledMessageIds = new Set<string>();
  const messaging = getMessaging();

  const handleOpenedMessage = (message: RemoteMessage | null) => {
    if (disposed || !message) {
      return;
    }
    if (message.messageId) {
      if (handledMessageIds.has(message.messageId)) {
        return;
      }
      handledMessageIds.add(message.messageId);
    }
    const deepLink = extractDeepLinkFromRemoteMessage(message);
    if (deepLink) {
      onDeepLink(deepLink);
    }
  };

  const unsubscribeOpened = onNotificationOpenedApp(messaging, handleOpenedMessage);

  void getInitialNotification(messaging)
    .then(handleOpenedMessage)
    .catch(() => undefined);

  return () => {
    disposed = true;
    unsubscribeOpened();
  };
}
