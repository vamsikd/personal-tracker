import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addNotificationResponseReceivedListener,
  AndroidImportance,
  getPermissionsAsync,
  PermissionStatus,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { syncNativeSmsNotificationsEnabled } from '@/core/sms';

export const DEFAULT_NOTIFICATION_CHANNEL_ID = 'personal-tracker-general-v2';
export const REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID = 'personal-tracker-review-v2';

const NOTIFICATIONS_ENABLED_KEY = 'personal-tracker.notifications.enabled';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined';

let configured = false;

function mapPermissionStatus(status: PermissionStatus): NotificationPermissionStatus {
  if (status === PermissionStatus.GRANTED) {
    return 'granted';
  }
  if (status === PermissionStatus.DENIED) {
    return 'denied';
  }
  return 'undetermined';
}

/**
 * Configures foreground local notification presentation and Android notification channels.
 * Safe to call once on app startup; does NOT prompt for permission.
 */
export async function configureLocalNotifications(): Promise<void> {
  if (configured) {
    return;
  }
  configured = true;

  setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync(DEFAULT_NOTIFICATION_CHANNEL_ID, {
      name: 'General Alerts',
      importance: AndroidImportance.HIGH,
    });
    await setNotificationChannelAsync(REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID, {
      name: 'Expense Review Queue',
      importance: AndroidImportance.HIGH,
    });
    const enabled = await getNotificationsEnabled();
    syncNativeSmsNotificationsEnabled(enabled);
  }
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionStatus> {
  const settings = await getPermissionsAsync();
  return mapPermissionStatus(settings.status);
}

export async function requestNotificationPermission(): Promise<NotificationPermissionStatus> {
  const current = await getPermissionsAsync();
  if (current.status === PermissionStatus.GRANTED) {
    return 'granted';
  }
  const requested = await requestPermissionsAsync();
  return mapPermissionStatus(requested.status);
}

/**
 * Prompts once for Android 13+ notification permission if the user has never been asked
 * (`undetermined`) and has not explicitly disabled alerts in Settings.
 */
export async function ensureNotificationPermissionIfUndetermined(): Promise<NotificationPermissionStatus> {
  try {
    const rawPref = await AsyncStorage.getItem(NOTIFICATIONS_ENABLED_KEY);
    if (rawPref === 'false') {
      return getNotificationPermissionStatus();
    }
  } catch {
    // Ignore storage read errors and fall through to OS status check.
  }

  const current = await getNotificationPermissionStatus();
  if (current !== 'undetermined') {
    if (current === 'granted') {
      syncNativeSmsNotificationsEnabled(true);
    }
    return current;
  }

  const next = await requestNotificationPermission();
  if (next === 'granted') {
    await setNotificationsEnabled(true);
  }
  return next;
}

export async function getNotificationsEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(NOTIFICATIONS_ENABLED_KEY);
    if (raw === 'false') {
      return false;
    }
    if (raw === 'true') {
      return true;
    }
  } catch {
    // Fall back to OS permission state if storage read fails.
  }
  const osStatus = await getNotificationPermissionStatus();
  return osStatus === 'granted';
}

export async function setNotificationsEnabled(enabled: boolean): Promise<void> {
  syncNativeSmsNotificationsEnabled(enabled);
  try {
    await AsyncStorage.setItem(NOTIFICATIONS_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage persistence errors.
  }
}

export async function sendLocalNotification(params: {
  title: string;
  body: string;
  channelId?: string;
  data?: Record<string, unknown>;
}): Promise<string | null> {
  const [enabled, status] = await Promise.all([
    getNotificationsEnabled(),
    getNotificationPermissionStatus(),
  ]);
  if (!enabled || status !== 'granted') {
    return null;
  }

  return scheduleNotificationAsync({
    content: {
      title: params.title,
      body: params.body,
      data: params.data ?? {},
      ...(Platform.OS === 'android'
        ? { channelId: params.channelId ?? DEFAULT_NOTIFICATION_CHANNEL_ID }
        : {}),
    },
    trigger: null,
  });
}

export function subscribeToLocalNotificationTaps(
  onDeepLink: (deepLink: string) => void,
): () => void {
  const subscription = addNotificationResponseReceivedListener((response) => {
    const deepLink = response.notification.request.content.data?.deepLink;
    if (typeof deepLink === 'string' && deepLink.trim().length > 0) {
      onDeepLink(deepLink.trim());
    }
  });
  return () => {
    subscription.remove();
  };
}

export function resetNotificationConfigurationForTests(): void {
  configured = false;
}
