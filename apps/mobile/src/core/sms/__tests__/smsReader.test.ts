import { PermissionsAndroid, Platform } from 'react-native';

import {
  hasNativeReadSmsPermission,
  isSmsReaderNativeAvailable,
  readNativeSmsInboxSince,
} from '../../../../modules/sms-reader';
import {
  canUseSmsIngestion,
  getSmsPermissionStatus,
  isSmsIngestionSupported,
  readSmsInboxSince,
  requestSmsReadPermission,
} from '../smsReader';

jest.mock('../../../../modules/sms-reader', () => ({
  isSmsReaderNativeAvailable: jest.fn(),
  hasNativeReadSmsPermission: jest.fn(),
  readNativeSmsInboxSince: jest.fn(),
}));

const mockedNativeAvailable = jest.mocked(isSmsReaderNativeAvailable);
const mockedHasPermission = jest.mocked(hasNativeReadSmsPermission);
const mockedReadNative = jest.mocked(readNativeSmsInboxSince);

describe('smsReader core wrapper', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockedNativeAvailable.mockReturnValue(true);
    mockedHasPermission.mockReturnValue(true);
    mockedReadNative.mockResolvedValue([]);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('enforces role privacy guardrail: allows owner/editor, denies viewer/none', () => {
    expect(canUseSmsIngestion('owner')).toBe(true);
    expect(canUseSmsIngestion('editor')).toBe(true);
    expect(canUseSmsIngestion('viewer')).toBe(false);
    expect(canUseSmsIngestion('none')).toBe(false);
  });

  it('never requests READ_SMS or reads inbox for viewer or none roles', async () => {
    const requestSpy = jest.spyOn(PermissionsAndroid, 'request');

    await expect(requestSmsReadPermission('viewer')).resolves.toBe('denied');
    await expect(requestSmsReadPermission('none')).resolves.toBe('denied');
    expect(requestSpy).not.toHaveBeenCalled();

    await expect(
      readSmsInboxSince({ permission: 'viewer', sinceMs: 1000 }),
    ).resolves.toEqual([]);
    expect(mockedReadNative).not.toHaveBeenCalled();
  });

  it('returns unavailable safely on non-Android or when native module is absent', async () => {
    mockedNativeAvailable.mockReturnValue(false);
    expect(isSmsIngestionSupported()).toBe(false);
    expect(getSmsPermissionStatus()).toBe('unavailable');
    await expect(requestSmsReadPermission('owner')).resolves.toBe('unavailable');
    await expect(readSmsInboxSince({ permission: 'owner', sinceMs: 0 })).resolves.toEqual([]);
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
});
