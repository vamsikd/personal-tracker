import {
  AndroidImportance,
  getPermissionsAsync,
  PermissionStatus,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

export const DEFAULT_NOTIFICATION_CHANNEL_ID = 'personal-tracker-general';
export const REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID = 'personal-tracker-review';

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
      importance: AndroidImportance.DEFAULT,
    });
    await setNotificationChannelAsync(REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID, {
      name: 'Expense Review Queue',
      importance: AndroidImportance.DEFAULT,
    });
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

export async function sendLocalNotification(params: {
  title: string;
  body: string;
  channelId?: string;
  data?: Record<string, unknown>;
}): Promise<string | null> {
  const status = await getNotificationPermissionStatus();
  if (status !== 'granted') {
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

export function resetNotificationConfigurationForTests(): void {
  configured = false;
}
