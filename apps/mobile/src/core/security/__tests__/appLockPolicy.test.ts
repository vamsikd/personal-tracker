import {
  APP_LOCK_TIMEOUT_MS,
  DEFAULT_APP_LOCK_SETTINGS,
  describeDeviceSecurity,
  describeUnlockPrompt,
  formatAppLockSummary,
  formatAppLockTimeout,
  parseAppLockSettings,
  shouldLockOnResume,
  UNAVAILABLE_APP_LOCK_CAPABILITIES,
} from '../appLockPolicy';

describe('appLockPolicy', () => {
  describe('parseAppLockSettings', () => {
    it('returns defaults for null, empty, or malformed storage values', () => {
      expect(parseAppLockSettings(null)).toEqual(DEFAULT_APP_LOCK_SETTINGS);
      expect(parseAppLockSettings('')).toEqual(DEFAULT_APP_LOCK_SETTINGS);
      expect(parseAppLockSettings('{bad json')).toEqual(DEFAULT_APP_LOCK_SETTINGS);
      expect(parseAppLockSettings('null')).toEqual(DEFAULT_APP_LOCK_SETTINGS);
      expect(parseAppLockSettings('"string"')).toEqual(DEFAULT_APP_LOCK_SETTINGS);
    });

    it('parses valid stored settings and sanitizes invalid fields', () => {
      expect(parseAppLockSettings(JSON.stringify({ enabled: true, timeout: '5m' }))).toEqual({
        enabled: true,
        timeout: '5m',
      });
      expect(parseAppLockSettings(JSON.stringify({ enabled: true, timeout: '10m' }))).toEqual({
        enabled: true,
        timeout: 'immediate',
      });
      expect(parseAppLockSettings(JSON.stringify({ enabled: 'yes', timeout: '1m' }))).toEqual({
        enabled: false,
        timeout: '1m',
      });
    });
  });

  describe('shouldLockOnResume', () => {
    const baseTime = 1_700_000_000_000;

    it('returns false when no background timestamp was recorded', () => {
      expect(shouldLockOnResume(null, baseTime, 'immediate')).toBe(false);
      expect(shouldLockOnResume(null, baseTime, '1m')).toBe(false);
    });

    it('locks immediately for immediate timeout regardless of elapsed time', () => {
      expect(shouldLockOnResume(baseTime, baseTime, 'immediate')).toBe(true);
      expect(shouldLockOnResume(baseTime, baseTime + 50, 'immediate')).toBe(true);
    });

    it('respects 1m and 5m timeout boundaries', () => {
      expect(shouldLockOnResume(baseTime, baseTime + APP_LOCK_TIMEOUT_MS['1m'] - 1, '1m')).toBe(
        false,
      );
      expect(shouldLockOnResume(baseTime, baseTime + APP_LOCK_TIMEOUT_MS['1m'], '1m')).toBe(true);

      expect(shouldLockOnResume(baseTime, baseTime + APP_LOCK_TIMEOUT_MS['5m'] - 1, '5m')).toBe(
        false,
      );
      expect(shouldLockOnResume(baseTime, baseTime + APP_LOCK_TIMEOUT_MS['5m'], '5m')).toBe(true);
    });

    it('fails closed if device clock jumps backwards while backgrounded', () => {
      expect(shouldLockOnResume(baseTime, baseTime - 5_000, '5m')).toBe(true);
    });
  });

  describe('copy and formatting helpers', () => {
    it('formats timeout labels and settings summaries cleanly', () => {
      expect(formatAppLockTimeout('immediate')).toBe('Immediate');
      expect(formatAppLockTimeout('1m')).toBe('After 1 min');
      expect(formatAppLockTimeout('5m')).toBe('After 5 min');

      expect(formatAppLockSummary({ enabled: false, timeout: 'immediate' })).toBe('Off');
      expect(formatAppLockSummary({ enabled: true, timeout: 'immediate' })).toBe(
        'On · Lock immediately',
      );
      expect(formatAppLockSummary({ enabled: true, timeout: '1m' })).toBe(
        'On · Lock after 1 min',
      );
      expect(formatAppLockSummary({ enabled: true, timeout: '5m' })).toBe(
        'On · Lock after 5 min',
      );
    });

    it('describes device security capabilities and unlock prompt accurately', () => {
      expect(describeDeviceSecurity(UNAVAILABLE_APP_LOCK_CAPABILITIES)).toBe(
        'No screen lock set on this device',
      );

      const pinOnly = {
        isAvailable: true,
        hasBiometrics: false,
        securityLevel: 'secret' as const,
        authMethods: [],
      };
      expect(describeDeviceSecurity(pinOnly)).toBe('Device PIN, pattern, or password');
      expect(describeUnlockPrompt(pinOnly)).toContain('device PIN');

      const fingerprint = {
        isAvailable: true,
        hasBiometrics: true,
        securityLevel: 'biometric_strong' as const,
        authMethods: ['fingerprint' as const],
      };
      expect(describeDeviceSecurity(fingerprint)).toBe('Fingerprint & device PIN');
      expect(describeUnlockPrompt(fingerprint)).toContain('fingerprint');

      const both = {
        isAvailable: true,
        hasBiometrics: true,
        securityLevel: 'biometric_strong' as const,
        authMethods: ['fingerprint' as const, 'face' as const],
      };
      expect(describeDeviceSecurity(both)).toBe('Fingerprint, face unlock & device PIN');
      expect(describeUnlockPrompt(both)).toContain('biometrics');
    });
  });
});
