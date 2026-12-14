import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import {
  configureLocalNotifications,
  DEFAULT_NOTIFICATION_CHANNEL_ID,
  ensureNotificationPermissionIfUndetermined,
  getNotificationPermissionStatus,
  getNotificationsEnabled,
  requestNotificationPermission,
  resetNotificationConfigurationForTests,
  REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
  sendLocalNotification,
  setNotificationsEnabled,
  subscribeToLocalNotificationTaps,
} from '../localNotifications';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

jest.mock('@/core/sms', () => ({
  syncNativeSmsNotificationsEnabled: jest.fn(),
}));

jest.mock('expo-notifications', () => ({
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
  AndroidImportance: {
    DEFAULT: 3,
    HIGH: 4,
  },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));

const mockedGetPerms = jest.mocked(Notifications.getPermissionsAsync);
const mockedReqPerms = jest.mocked(Notifications.requestPermissionsAsync);
const mockedSchedule = jest.mocked(Notifications.scheduleNotificationAsync);
const mockedSetChannel = jest.mocked(Notifications.setNotificationChannelAsync);
const mockedSetHandler = jest.mocked(Notifications.setNotificationHandler);
const mockedStorageGet = jest.mocked(AsyncStorage.getItem);
const mockedStorageSet = jest.mocked(AsyncStorage.setItem);

describe('localNotifications core wrapper', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    resetNotificationConfigurationForTests();
    mockedStorageGet.mockResolvedValue(null);
    mockedStorageSet.mockResolvedValue();
    mockedGetPerms.mockResolvedValue({
      status: Notifications.PermissionStatus.UNDETERMINED,
      granted: false,
      canAskAgain: true,
      expires: 'never',
    });
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('registers foreground handler and Android channels once', async () => {
    await configureLocalNotifications();
    await configureLocalNotifications();

    expect(mockedSetHandler).toHaveBeenCalledTimes(1);
    expect(mockedSetChannel).toHaveBeenCalledTimes(2);
    expect(mockedSetChannel).toHaveBeenCalledWith(
      DEFAULT_NOTIFICATION_CHANNEL_ID,
      expect.objectContaining({ name: 'General Alerts' }),
    );
    expect(mockedSetChannel).toHaveBeenCalledWith(
      REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
      expect.objectContaining({ name: 'Expense Review Queue' }),
    );
  });

  it('skips requesting permission when already granted', async () => {
    mockedGetPerms.mockResolvedValue({
      status: Notifications.PermissionStatus.GRANTED,
      granted: true,
      canAskAgain: true,
      expires: 'never',
    });

    await expect(getNotificationPermissionStatus()).resolves.toBe('granted');
    await expect(requestNotificationPermission()).resolves.toBe('granted');
    expect(mockedReqPerms).not.toHaveBeenCalled();
  });

  it('prompts once when notification permission is undetermined and respects opt-out', async () => {
    mockedReqPerms.mockResolvedValue({
      status: Notifications.PermissionStatus.GRANTED,
      granted: true,
      canAskAgain: true,
      expires: 'never',
    });

    await expect(ensureNotificationPermissionIfUndetermined()).resolves.toBe('granted');
    expect(mockedReqPerms).toHaveBeenCalledTimes(1);
    expect(mockedStorageSet).toHaveBeenCalledWith('personal-tracker.notifications.enabled', 'true');

    jest.clearAllMocks();
    mockedStorageGet.mockResolvedValue('false');
    await ensureNotificationPermissionIfUndetermined();
    expect(mockedReqPerms).not.toHaveBeenCalled();
  });

  it('does not schedule local notification when permission is not granted', async () => {
    mockedGetPerms.mockResolvedValue({
      status: Notifications.PermissionStatus.DENIED,
      granted: false,
      canAskAgain: false,
      expires: 'never',
    });

    await expect(
      sendLocalNotification({ title: 'Test', body: 'Body' }),
    ).resolves.toBeNull();
    expect(mockedSchedule).not.toHaveBeenCalled();
  });

  it('does not schedule local notification when user toggled notifications off in-app', async () => {
    mockedStorageGet.mockResolvedValue('false');
    mockedGetPerms.mockResolvedValue({
      status: Notifications.PermissionStatus.GRANTED,
      granted: true,
      canAskAgain: true,
      expires: 'never',
    });

    await expect(getNotificationsEnabled()).resolves.toBe(false);
    await expect(
      sendLocalNotification({ title: 'Test', body: 'Body' }),
    ).resolves.toBeNull();
    expect(mockedSchedule).not.toHaveBeenCalled();

    await setNotificationsEnabled(true);
    expect(mockedStorageSet).toHaveBeenCalledWith('personal-tracker.notifications.enabled', 'true');
  });

  it('schedules immediate local notification with channel when permission is granted', async () => {
    mockedGetPerms.mockResolvedValue({
      status: Notifications.PermissionStatus.GRANTED,
      granted: true,
      canAskAgain: true,
      expires: 'never',
    });
    mockedSchedule.mockResolvedValue('notif-123');

    await expect(
      sendLocalNotification({
        title: '3 new expenses',
        body: 'Tap to review drafted SMS transactions.',
        channelId: REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
      }),
    ).resolves.toBe('notif-123');

    expect(mockedSchedule).toHaveBeenCalledWith({
      content: {
        title: '3 new expenses',
        body: 'Tap to review drafted SMS transactions.',
        data: {},
        channelId: REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
      },
      trigger: null,
    });
  });

  it('invokes deepLink callback when a local notification banner is tapped', () => {
    let responseListener:
      | ((res: { notification: { request: { content: { data?: Record<string, unknown> } } } }) => void)
      | undefined;
    const remove = jest.fn();
    jest
      .mocked(Notifications.addNotificationResponseReceivedListener)
      .mockImplementation((cb) => {
        responseListener = cb as typeof responseListener;
        return { remove } as unknown as Notifications.EventSubscription;
      });

    const onDeepLink = jest.fn();
    const unsub = subscribeToLocalNotificationTaps(onDeepLink);

    responseListener?.({
      notification: {
        request: {
          content: {
            data: { deepLink: 'personaltracker://transactions?tab=review' },
          },
        },
      },
    });

    expect(onDeepLink).toHaveBeenCalledWith('personaltracker://transactions?tab=review');
    unsub();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
