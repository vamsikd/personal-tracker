import { PermissionsAndroid, Platform } from 'react-native';

import {
  addNativeBankSmsReceivedListener,
  hasNativeReadSmsPermission,
  hasNativeReceiveSmsPermission,
  isSmsReaderNativeAvailable,
  readNativeSmsInboxSince,
  setNativeActiveExpenseSpaceOwnerUid,
  setNativeBackgroundSmsAlertsEnabled,
  setNativeNotificationsEnabled,
  setNativeNotificationServiceUrl,
} from '../../../../modules/sms-reader';
import {
  canUseSmsIngestion,
  getSmsPermissionStatus,
  getSmsReceivePermissionStatus,
  isSmsIngestionSupported,
  readSmsInboxSince,
  requestSmsReadPermission,
  requestSmsReceivePermission,
  setBackgroundSmsAlertsEnabled,
  subscribeToIncomingBankSms,
  syncNativeActiveExpenseSpaceOwnerUid,
  syncNativeNotificationServiceUrl,
  syncNativeSmsNotificationsEnabled,
} from '../smsReader';

jest.mock('../../../../modules/sms-reader', () => ({
  isSmsReaderNativeAvailable: jest.fn(),
  hasNativeReadSmsPermission: jest.fn(),
  hasNativeReceiveSmsPermission: jest.fn(),
  readNativeSmsInboxSince: jest.fn(),
  setNativeActiveExpenseSpaceOwnerUid: jest.fn(),
  setNativeBackgroundSmsAlertsEnabled: jest.fn(),
  setNativeNotificationsEnabled: jest.fn(),
  setNativeNotificationServiceUrl: jest.fn(),
  addNativeBankSmsReceivedListener: jest.fn(),
}));

const mockedNativeAvailable = jest.mocked(isSmsReaderNativeAvailable);
const mockedHasPermission = jest.mocked(hasNativeReadSmsPermission);
const mockedHasReceivePermission = jest.mocked(hasNativeReceiveSmsPermission);
const mockedReadNative = jest.mocked(readNativeSmsInboxSince);
const mockedSetActiveSpaceOwnerUid = jest.mocked(setNativeActiveExpenseSpaceOwnerUid);
const mockedSetBgAlerts = jest.mocked(setNativeBackgroundSmsAlertsEnabled);
const mockedSetNativeNotifs = jest.mocked(setNativeNotificationsEnabled);
const mockedSetNotificationServiceUrl = jest.mocked(setNativeNotificationServiceUrl);
const mockedAddListener = jest.mocked(addNativeBankSmsReceivedListener);

describe('smsReader core wrapper', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockedNativeAvailable.mockReturnValue(true);
    mockedHasPermission.mockReturnValue(true);
    mockedHasReceivePermission.mockReturnValue(true);
    mockedReadNative.mockResolvedValue([]);
    mockedAddListener.mockReturnValue({ remove: jest.fn() });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('enforces role privacy guardrail: allows active members (owner/editor/viewer), denies none', () => {
    expect(canUseSmsIngestion('owner')).toBe(true);
    expect(canUseSmsIngestion('editor')).toBe(true);
    expect(canUseSmsIngestion('viewer')).toBe(true);
    expect(canUseSmsIngestion('none')).toBe(false);
  });

  it('never requests SMS permissions or reads inbox for none role', async () => {
    const requestMultipleSpy = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    const requestSpy = jest.spyOn(PermissionsAndroid, 'request');

    await expect(requestSmsReadPermission('none')).resolves.toBe('denied');
    await expect(requestSmsReceivePermission('none')).resolves.toBe('denied');
    expect(requestMultipleSpy).not.toHaveBeenCalled();
    expect(requestSpy).not.toHaveBeenCalled();

    await expect(
      readSmsInboxSince({ permission: 'none', sinceMs: 1000 }),
    ).resolves.toEqual([]);
    expect(mockedReadNative).not.toHaveBeenCalled();
  });

  it('returns unavailable safely on non-Android or when native module is absent', async () => {
    mockedNativeAvailable.mockReturnValue(false);
    expect(isSmsIngestionSupported()).toBe(false);
    expect(getSmsPermissionStatus()).toBe('unavailable');
    expect(getSmsReceivePermissionStatus()).toBe('unavailable');
    await expect(requestSmsReadPermission('owner')).resolves.toBe('unavailable');
    await expect(requestSmsReceivePermission('owner')).resolves.toBe('unavailable');
    await expect(readSmsInboxSince({ permission: 'owner', sinceMs: 0 })).resolves.toEqual([]);

    setBackgroundSmsAlertsEnabled(true);
    syncNativeSmsNotificationsEnabled(false);
    syncNativeActiveExpenseSpaceOwnerUid('uid-123');
    syncNativeNotificationServiceUrl('https://notify.example.com');
    expect(mockedSetBgAlerts).not.toHaveBeenCalled();
    expect(mockedSetNativeNotifs).not.toHaveBeenCalled();
    expect(mockedSetActiveSpaceOwnerUid).not.toHaveBeenCalled();
    expect(mockedSetNotificationServiceUrl).not.toHaveBeenCalled();
  });

  it('requests READ_SMS and RECEIVE_SMS together when not already granted', async () => {
    mockedHasPermission.mockReturnValue(false);
    mockedHasReceivePermission.mockReturnValue(false);
    const requestMultipleSpy = jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.READ_SMS]: PermissionsAndroid.RESULTS.GRANTED,
      [PermissionsAndroid.PERMISSIONS.RECEIVE_SMS]: PermissionsAndroid.RESULTS.GRANTED,
    } as Awaited<ReturnType<typeof PermissionsAndroid.requestMultiple>>);

    await expect(requestSmsReadPermission('owner')).resolves.toBe('granted');
    expect(requestMultipleSpy).toHaveBeenCalledWith([
      PermissionsAndroid.PERMISSIONS.READ_SMS,
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
    ]);
  });

  it('syncs background alert & notification flags and manages incoming SMS subscriptions', () => {
    const remove = jest.fn();
    mockedAddListener.mockReturnValue({ remove });

    setBackgroundSmsAlertsEnabled(true);
    syncNativeSmsNotificationsEnabled(false);
    expect(mockedSetBgAlerts).toHaveBeenCalledWith(true);
    expect(mockedSetNativeNotifs).toHaveBeenCalledWith(false);

    const listener = jest.fn();
    const unsubscribe = subscribeToIncomingBankSms(listener);
    expect(mockedAddListener).toHaveBeenCalledWith(listener);
    unsubscribe();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('clamps sinceMs and limit before calling native reader for owner/editor', async () => {
    mockedReadNative.mockResolvedValue([
      { id: '1', address: 'HDFCBK', body: 'Spent Rs 250', dateMs: 1700000000000 },
    ]);

    const items = await readSmsInboxSince({
      permission: 'editor',
      sinceMs: -50,
      limit: 9999,
    });

    expect(mockedReadNative).toHaveBeenCalledWith(0, 500);
    expect(items).toHaveLength(1);
    expect(items[0]?.address).toBe('HDFCBK');
  });

  it('normalizes and forwards active space owner uid and notification service url to native prefs', () => {
    syncNativeActiveExpenseSpaceOwnerUid('  owner-uid-1  ');
    expect(mockedSetActiveSpaceOwnerUid).toHaveBeenLastCalledWith('owner-uid-1');

    syncNativeActiveExpenseSpaceOwnerUid('   ');
    expect(mockedSetActiveSpaceOwnerUid).toHaveBeenLastCalledWith(null);

    syncNativeActiveExpenseSpaceOwnerUid(null);
    expect(mockedSetActiveSpaceOwnerUid).toHaveBeenLastCalledWith(null);

    syncNativeNotificationServiceUrl('  https://notify.example.com///  ');
    expect(mockedSetNotificationServiceUrl).toHaveBeenLastCalledWith('https://notify.example.com');

    syncNativeNotificationServiceUrl('   ');
    expect(mockedSetNotificationServiceUrl).toHaveBeenLastCalledWith(null);

    syncNativeNotificationServiceUrl(null);
    expect(mockedSetNotificationServiceUrl).toHaveBeenLastCalledWith(null);
  });
});
