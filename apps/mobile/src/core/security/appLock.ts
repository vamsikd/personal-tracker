import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

import {
  type AppLockAuthMethod,
  type AppLockAuthOutcome,
  type AppLockCapabilities,
  type AppLockSecurityLevel,
  type AppLockSettings,
  DEFAULT_APP_LOCK_SETTINGS,
  parseAppLockSettings,
  UNAVAILABLE_APP_LOCK_CAPABILITIES,
} from './appLockPolicy';

export const APP_LOCK_STORAGE_KEY = 'personal-tracker.security.appLock';

function mapSecurityLevel(level: LocalAuthentication.SecurityLevel): AppLockSecurityLevel {
  switch (level) {
    case LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG:
      return 'biometric_strong';
    case LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK:
      return 'biometric_weak';
    case LocalAuthentication.SecurityLevel.SECRET:
      return 'secret';
    default:
      return 'none';
  }
}

function mapAuthMethods(types: LocalAuthentication.AuthenticationType[]): AppLockAuthMethod[] {
  const methods: AppLockAuthMethod[] = [];
  for (const type of types) {
    if (type === LocalAuthentication.AuthenticationType.FINGERPRINT) {
      methods.push('fingerprint');
    } else if (type === LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) {
      methods.push('face');
    } else if (type === LocalAuthentication.AuthenticationType.IRIS) {
      methods.push('iris');
    }
  }
  return methods;
}

export async function loadAppLockSettings(): Promise<AppLockSettings> {
  try {
    const raw = await AsyncStorage.getItem(APP_LOCK_STORAGE_KEY);
    return parseAppLockSettings(raw);
  } catch {
    return { ...DEFAULT_APP_LOCK_SETTINGS };
  }
}

export async function saveAppLockSettings(settings: AppLockSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(APP_LOCK_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage write errors; in-memory state still reflects the latest selection.
  }
}

export async function getAppLockCapabilities(): Promise<AppLockCapabilities> {
  try {
    const [enrolledLevel, hasHardware, isEnrolled, supportedTypes] = await Promise.all([
      LocalAuthentication.getEnrolledLevelAsync(),
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);

    const securityLevel = mapSecurityLevel(enrolledLevel);
    const hasBiometrics =
      hasHardware &&
      isEnrolled &&
      (securityLevel === 'biometric_weak' || securityLevel === 'biometric_strong');

    return {
      isAvailable: securityLevel !== 'none',
      hasBiometrics,
      securityLevel,
      authMethods: hasBiometrics ? mapAuthMethods(supportedTypes) : [],
    };
  } catch {
    return { ...UNAVAILABLE_APP_LOCK_CAPABILITIES };
  }
}

export interface AuthenticateDeviceOptions {
  promptMessage?: string;
  promptSubtitle?: string;
  cancelLabel?: string;
}

/**
 * Triggers Android's native BiometricPrompt with automatic system PIN / Pattern fallback
 * (`disableDeviceFallback: false`) so no custom PIN hash is ever stored in app storage.
 */
export async function authenticateWithDevice(
  options: AuthenticateDeviceOptions = {},
): Promise<AppLockAuthOutcome> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: options.promptMessage ?? 'Unlock Personal Tracker',
      promptSubtitle: options.promptSubtitle ?? 'Verify your identity to continue',
      cancelLabel: options.cancelLabel ?? 'Cancel',
      disableDeviceFallback: false,
    });

    if (result.success) {
      return { ok: true };
    }

    switch (result.error) {
      case 'user_cancel':
      case 'system_cancel':
      case 'app_cancel':
        return {
          ok: false,
          reason: 'cancelled',
          message: 'Unlock cancelled. Tap Unlock to try again.',
        };
      case 'lockout':
        return {
          ok: false,
          reason: 'lockout',
          message: 'Too many failed attempts. Wait a moment or use your device PIN.',
        };
      case 'not_enrolled':
      case 'passcode_not_set':
      case 'not_available':
        return {
          ok: false,
          reason: 'not_enrolled',
          message:
            'No screen lock is set on this device. Enable a PIN, pattern, or fingerprint in Android Settings.',
        };
      default:
        return {
          ok: false,
          reason: 'failed',
          message: 'Verification failed. Tap Unlock to try again.',
        };
    }
  } catch {
    return {
      ok: false,
      reason: 'failed',
      message: 'Could not open device unlock prompt. Tap Unlock to try again.',
    };
  }
}
