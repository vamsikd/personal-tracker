import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Firestore from '@react-native-firebase/firestore';
import * as Messaging from '@react-native-firebase/messaging';
import { Platform } from 'react-native';

import {
  extractDeepLinkFromRemoteMessage,
  getOrCreateFcmDeviceId,
  registerAndWatchFcmToken,
  resolveNotificationDeepLink,
  subscribeToFcmNotifications,
  unregisterFcmDeviceToken,
} from '../fcmTokens';
import * as LocalNotifications from '../localNotifications';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

jest.mock('@react-native-firebase/firestore', () => ({
  doc: jest.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
  setDoc: jest.fn().mockResolvedValue(undefined),
  deleteDoc: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(() => ({ app: 'mock-app' })),
  getToken: jest.fn(),
  onTokenRefresh: jest.fn(() => jest.fn()),
  onMessage: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  getInitialNotification: jest.fn().mockResolvedValue(null),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: '0.2.0',
    },
  },
}));

jest.mock('@/core/firebase', () => ({
  getFirebaseFirestore: jest.fn(() => ({ db: 'mock-db' })),
}));

jest.mock('@/core/utils', () => ({
  generateId: jest.fn(() => 'device-uuid-1234'),
}));

jest.mock('../localNotifications', () => ({
  REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID: 'personal-tracker-review-v2',
  ensureNotificationPermissionIfUndetermined: jest.fn(),
  sendLocalNotification: jest.fn().mockResolvedValue('local-id-1'),
}));

const mockedGetItem = jest.mocked(AsyncStorage.getItem);
const mockedSetItem = jest.mocked(AsyncStorage.setItem);
const mockedSetDoc = jest.mocked(Firestore.setDoc);
const mockedDeleteDoc = jest.mocked(Firestore.deleteDoc);
const mockedGetToken = jest.mocked(Messaging.getToken);
const mockedOnTokenRefresh = jest.mocked(Messaging.onTokenRefresh);
const mockedOnMessage = jest.mocked(Messaging.onMessage);
const mockedOnOpened = jest.mocked(Messaging.onNotificationOpenedApp);
const mockedGetInitial = jest.mocked(Messaging.getInitialNotification);
const mockedEnsurePerm = jest.mocked(LocalNotifications.ensureNotificationPermissionIfUndetermined);
const mockedSendLocal = jest.mocked(LocalNotifications.sendLocalNotification);

describe('fcmTokens', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockedGetItem.mockResolvedValue(null);
    mockedSetItem.mockResolvedValue();
    mockedEnsurePerm.mockResolvedValue('granted');
    mockedGetToken.mockResolvedValue('fcm-token-long-enough-123456');
    mockedGetInitial.mockResolvedValue(null);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('creates and persists a stable per-install deviceId', async () => {
    await expect(getOrCreateFcmDeviceId()).resolves.toBe('device-uuid-1234');
    expect(mockedSetItem).toHaveBeenCalledWith(
      'personal-tracker.notifications.fcmDeviceId.v1',
      'device-uuid-1234',
    );

    mockedGetItem.mockResolvedValueOnce('existing-device-id');
    await expect(getOrCreateFcmDeviceId()).resolves.toBe('existing-device-id');
  });

  it('registers FCM token under users/{uid}/deviceTokens/{deviceId} and updates on refresh', async () => {
    let refreshListener: ((token: string) => void) | undefined;
    const unsubRefresh = jest.fn();
    mockedOnTokenRefresh.mockImplementation((_messaging, listener) => {
      refreshListener = listener;
      return unsubRefresh;
    });

    const cleanup = await registerAndWatchFcmToken('alice-uid-1');

    expect(mockedSetDoc).toHaveBeenCalledWith(
      { path: 'users/alice-uid-1/deviceTokens/device-uuid-1234' },
      expect.objectContaining({
        deviceId: 'device-uuid-1234',
        token: 'fcm-token-long-enough-123456',
        platform: 'android',
        appVersion: '0.2.0',
      }),
    );

    refreshListener?.('fcm-refreshed-token-789012');
    await Promise.resolve();
    expect(mockedSetDoc).toHaveBeenLastCalledWith(
      { path: 'users/alice-uid-1/deviceTokens/device-uuid-1234' },
      expect.objectContaining({
        token: 'fcm-refreshed-token-789012',
      }),
    );

    cleanup();
    expect(unsubRefresh).toHaveBeenCalledTimes(1);
  });

  it('skips FCM registration when notification permission is denied', async () => {
    mockedEnsurePerm.mockResolvedValue('denied');

    const cleanup = await registerAndWatchFcmToken('alice-uid-1');

    expect(mockedGetToken).not.toHaveBeenCalled();
    expect(mockedSetDoc).not.toHaveBeenCalled();
    cleanup();
  });

  it('deletes users/{uid}/deviceTokens/{deviceId} on sign-out and no-ops when deviceId is missing', async () => {
    mockedGetItem.mockResolvedValueOnce(null);
    await unregisterFcmDeviceToken('alice-uid-1');
    expect(mockedDeleteDoc).not.toHaveBeenCalled();

    mockedGetItem.mockResolvedValueOnce('device-uuid-1234');
    await unregisterFcmDeviceToken('alice-uid-1');
    expect(mockedDeleteDoc).toHaveBeenCalledWith({
      path: 'users/alice-uid-1/deviceTokens/device-uuid-1234',
    });
  });

  it('resolves allowed personaltracker:// deep links and rejects external URLs', () => {
    const reviewRoute = resolveNotificationDeepLink('personaltracker://transactions?tab=review');
    expect(reviewRoute).toEqual({
      pathname: '/(tabs)/transactions',
      params: { tab: 'review', ts: expect.any(String) },
    });

    expect(resolveNotificationDeepLink('personaltracker://module-sharing?tab=invites')).toEqual({
      pathname: '/module-sharing',
      params: { tab: 'invites' },
    });

    expect(resolveNotificationDeepLink('https://evil.example/transactions')).toBeNull();
    expect(resolveNotificationDeepLink('personaltracker://unknown-route')).toBeNull();
  });

  it('extracts deepLink from RemoteMessage data or falls back for expenses module', () => {
    expect(
      extractDeepLinkFromRemoteMessage({
        data: { deepLink: 'personaltracker://transactions?tab=review' },
      }),
    ).toBe('personaltracker://transactions?tab=review');

    expect(
      extractDeepLinkFromRemoteMessage({
        data: { moduleKey: 'expenses' },
      }),
    ).toBe('personaltracker://transactions?tab=review');

    expect(extractDeepLinkFromRemoteMessage({ data: {} })).toBeNull();
  });

  it('routes foreground banners, background opens, and killed-state launches without duplicate messageIds', async () => {
    let foregroundListener: ((msg: Messaging.RemoteMessage) => void) | undefined;
    let openedListener: ((msg: Messaging.RemoteMessage) => void) | undefined;
    mockedOnMessage.mockImplementation((_m, cb) => {
      foregroundListener = cb;
      return jest.fn();
    });
    mockedOnOpened.mockImplementation((_m, cb) => {
      openedListener = cb;
      return jest.fn();
    });
    mockedGetInitial.mockResolvedValue({
      messageId: 'msg-killed-1',
      data: { deepLink: 'personaltracker://transactions?tab=review' },
    });

    const onDeepLink = jest.fn();
    const unsub = subscribeToFcmNotifications(onDeepLink);

    // Wait for getInitialNotification promise microtask
    await Promise.resolve();
    await Promise.resolve();

    expect(onDeepLink).toHaveBeenCalledTimes(1);
    expect(onDeepLink).toHaveBeenCalledWith('personaltracker://transactions?tab=review');

    // Duplicate messageId ignored
    openedListener?.({
      messageId: 'msg-killed-1',
      data: { deepLink: 'personaltracker://transactions?tab=review' },
    });
    expect(onDeepLink).toHaveBeenCalledTimes(1);

    // Background tap with new messageId
    openedListener?.({
      messageId: 'msg-bg-2',
      data: { deepLink: 'personaltracker://transactions?tab=review' },
    });
    expect(onDeepLink).toHaveBeenCalledTimes(2);

    // Foreground message presents local notification with deepLink data
    foregroundListener?.({
      messageId: 'msg-fg-3',
      notification: { title: 'New transaction to review', body: 'New expense ₹450 at Swiggy to review' },
      data: { deepLink: 'personaltracker://transactions?tab=review' },
    });
    expect(mockedSendLocal).toHaveBeenCalledWith({
      title: 'New transaction to review',
      body: 'New expense ₹450 at Swiggy to review',
      channelId: 'personal-tracker-review-v2',
      data: { deepLink: 'personaltracker://transactions?tab=review' },
    });

    unsub();
  });
});
