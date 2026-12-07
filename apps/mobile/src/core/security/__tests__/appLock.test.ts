import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

import {
  APP_LOCK_STORAGE_KEY,
  authenticateWithDevice,
  getAppLockCapabilities,
  loadAppLockSettings,
  saveAppLockSettings,
} from '../appLock';
import { DEFAULT_APP_LOCK_SETTINGS } from '../appLockPolicy';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

jest.mock('expo-local-authentication', () => ({
  SecurityLevel: {
    NONE: 0,
    SECRET: 1,
    BIOMETRIC_WEAK: 2,
    BIOMETRIC_STRONG: 3,
  },
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
    IRIS: 3,
  },
  getEnrolledLevelAsync: jest.fn(),
  hasHardwareAsync: jest.fn(),
  isEnrolledAsync: jest.fn(),
  supportedAuthenticationTypesAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

const mockedGetItem = jest.mocked(AsyncStorage.getItem);
const mockedSetItem = jest.mocked(AsyncStorage.setItem);
const mockedEnrolledLevel = jest.mocked(LocalAuthentication.getEnrolledLevelAsync);
const mockedHasHardware = jest.mocked(LocalAuthentication.hasHardwareAsync);
const mockedIsEnrolled = jest.mocked(LocalAuthentication.isEnrolledAsync);
const mockedSupportedTypes = jest.mocked(LocalAuthentication.supportedAuthenticationTypesAsync);
const mockedAuthenticate = jest.mocked(LocalAuthentication.authenticateAsync);

describe('appLock core adapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetItem.mockResolvedValue(null);
    mockedSetItem.mockResolvedValue();
  });

  describe('settings persistence', () => {
    it('loads defaults when storage is empty or throws', async () => {
      await expect(loadAppLockSettings()).resolves.toEqual(DEFAULT_APP_LOCK_SETTINGS);

      mockedGetItem.mockRejectedValueOnce(new Error('storage offline'));
      await expect(loadAppLockSettings()).resolves.toEqual(DEFAULT_APP_LOCK_SETTINGS);
    });

    it('loads and saves persisted App Lock settings', async () => {
      mockedGetItem.mockResolvedValueOnce(JSON.stringify({ enabled: true, timeout: '1m' }));
      await expect(loadAppLockSettings()).resolves.toEqual({ enabled: true, timeout: '1m' });

      await saveAppLockSettings({ enabled: true, timeout: '5m' });
      expect(mockedSetItem).toHaveBeenCalledWith(
        APP_LOCK_STORAGE_KEY,
        JSON.stringify({ enabled: true, timeout: '5m' }),
      );
    });
  });

  describe('getAppLockCapabilities', () => {
    it('reports unavailable when device has no screen lock configured', async () => {
      mockedEnrolledLevel.mockResolvedValue(LocalAuthentication.SecurityLevel.NONE);
      mockedHasHardware.mockResolvedValue(true);
      mockedIsEnrolled.mockResolvedValue(false);
      mockedSupportedTypes.mockResolvedValue([LocalAuthentication.AuthenticationType.FINGERPRINT]);

      await expect(getAppLockCapabilities()).resolves.toEqual({
        isAvailable: false,
        hasBiometrics: false,
        securityLevel: 'none',
        authMethods: [],
      });
    });

    it('reports available for device PIN/Pattern only (SecurityLevel.SECRET)', async () => {
      mockedEnrolledLevel.mockResolvedValue(LocalAuthentication.SecurityLevel.SECRET);
      mockedHasHardware.mockResolvedValue(false);
      mockedIsEnrolled.mockResolvedValue(false);
      mockedSupportedTypes.mockResolvedValue([]);

      await expect(getAppLockCapabilities()).resolves.toEqual({
        isAvailable: true,
        hasBiometrics: false,
        securityLevel: 'secret',
        authMethods: [],
      });
    });

    it('reports biometrics + methods when strong fingerprint is enrolled', async () => {
      mockedEnrolledLevel.mockResolvedValue(LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG);
      mockedHasHardware.mockResolvedValue(true);
      mockedIsEnrolled.mockResolvedValue(true);
      mockedSupportedTypes.mockResolvedValue([
        LocalAuthentication.AuthenticationType.FINGERPRINT,
      ]);

      await expect(getAppLockCapabilities()).resolves.toEqual({
        isAvailable: true,
        hasBiometrics: true,
        securityLevel: 'biometric_strong',
        authMethods: ['fingerprint'],
      });
    });
  });

  describe('authenticateWithDevice', () => {
    it('invokes authenticateAsync with disableDeviceFallback: false and resolves ok on success', async () => {
      mockedAuthenticate.mockResolvedValue({ success: true });

      await expect(
        authenticateWithDevice({ promptMessage: 'Unlock Personal Tracker' }),
      ).resolves.toEqual({ ok: true });

      expect(mockedAuthenticate).toHaveBeenCalledWith(
        expect.objectContaining({
          promptMessage: 'Unlock Personal Tracker',
          disableDeviceFallback: false,
        }),
      );
    });

    it('normalizes user cancellation, lockout, and not_enrolled errors', async () => {
      mockedAuthenticate.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
      await expect(authenticateWithDevice()).resolves.toMatchObject({
        ok: false,
        reason: 'cancelled',
      });

      mockedAuthenticate.mockResolvedValueOnce({ success: false, error: 'lockout' });
      await expect(authenticateWithDevice()).resolves.toMatchObject({
        ok: false,
        reason: 'lockout',
      });

      mockedAuthenticate.mockResolvedValueOnce({ success: false, error: 'passcode_not_set' });
      await expect(authenticateWithDevice()).resolves.toMatchObject({
        ok: false,
        reason: 'not_enrolled',
      });
    });

    it('handles unexpected native rejection gracefully', async () => {
      mockedAuthenticate.mockRejectedValueOnce(new Error('native crash'));
      await expect(authenticateWithDevice()).resolves.toMatchObject({
        ok: false,
        reason: 'failed',
      });
    });
  });
});
