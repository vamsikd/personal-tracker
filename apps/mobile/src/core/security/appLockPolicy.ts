export type AppLockTimeout = 'immediate' | '1m' | '5m';

export interface AppLockSettings {
  enabled: boolean;
  timeout: AppLockTimeout;
}

export type AppLockSecurityLevel = 'none' | 'secret' | 'biometric_weak' | 'biometric_strong';

export type AppLockAuthMethod = 'fingerprint' | 'face' | 'iris';

export interface AppLockCapabilities {
  /**
   * True when the device has at least a PIN/pattern/password or biometric lock configured.
   */
  isAvailable: boolean;
  /**
   * True when biometric hardware is present and at least one biometric is enrolled.
   */
  hasBiometrics: boolean;
  securityLevel: AppLockSecurityLevel;
  authMethods: AppLockAuthMethod[];
}

export type AppLockAuthFailureReason = 'cancelled' | 'lockout' | 'not_enrolled' | 'failed';

export type AppLockAuthOutcome =
  | { ok: true }
  | { ok: false; reason: AppLockAuthFailureReason; message: string };

export const APP_LOCK_TIMEOUT_MS: Record<AppLockTimeout, number> = {
  immediate: 0,
  '1m': 60_000,
  '5m': 300_000,
};

export const DEFAULT_APP_LOCK_SETTINGS: AppLockSettings = {
  enabled: false,
  timeout: 'immediate',
};

export const UNAVAILABLE_APP_LOCK_CAPABILITIES: AppLockCapabilities = {
  isAvailable: false,
  hasBiometrics: false,
  securityLevel: 'none',
  authMethods: [],
};

export function isAppLockTimeout(value: unknown): value is AppLockTimeout {
  return value === 'immediate' || value === '1m' || value === '5m';
}

export function parseAppLockSettings(raw: string | null): AppLockSettings {
  if (!raw) {
    return { ...DEFAULT_APP_LOCK_SETTINGS };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_APP_LOCK_SETTINGS };
    }
    const candidate = parsed as Record<string, unknown>;
    return {
      enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : false,
      timeout: isAppLockTimeout(candidate.timeout)
        ? candidate.timeout
        : DEFAULT_APP_LOCK_SETTINGS.timeout,
    };
  } catch {
    return { ...DEFAULT_APP_LOCK_SETTINGS };
  }
}

/**
 * Pure timeout policy for deciding whether returning from background should lock the app.
 * Fails closed (locks) if the device clock moved backwards while backgrounded.
 */
export function shouldLockOnResume(
  backgroundedAtMs: number | null,
  nowMs: number,
  timeout: AppLockTimeout,
): boolean {
  if (backgroundedAtMs === null) {
    return false;
  }
  if (timeout === 'immediate') {
    return true;
  }
  const elapsedMs = nowMs - backgroundedAtMs;
  if (elapsedMs < 0) {
    return true;
  }
  return elapsedMs >= APP_LOCK_TIMEOUT_MS[timeout];
}

export function formatAppLockTimeout(timeout: AppLockTimeout): string {
  switch (timeout) {
    case 'immediate':
      return 'Immediate';
    case '1m':
      return 'After 1 min';
    case '5m':
      return 'After 5 min';
  }
}

export function formatAppLockSummary(settings: AppLockSettings): string {
  if (!settings.enabled) {
    return 'Off';
  }
  switch (settings.timeout) {
    case 'immediate':
      return 'On · Lock immediately';
    case '1m':
      return 'On · Lock after 1 min';
    case '5m':
      return 'On · Lock after 5 min';
  }
}

export function describeDeviceSecurity(capabilities: AppLockCapabilities): string {
  if (!capabilities.isAvailable) {
    return 'No screen lock set on this device';
  }
  if (!capabilities.hasBiometrics) {
    return 'Device PIN, pattern, or password';
  }

  const hasFingerprint = capabilities.authMethods.includes('fingerprint');
  const hasFace = capabilities.authMethods.includes('face');

  if (hasFingerprint && hasFace) {
    return 'Fingerprint, face unlock & device PIN';
  }
  if (hasFingerprint) {
    return 'Fingerprint & device PIN';
  }
  if (hasFace) {
    return 'Face unlock & device PIN';
  }
  return 'Biometrics & device PIN';
}

export function describeUnlockPrompt(capabilities: AppLockCapabilities): string {
  if (!capabilities.hasBiometrics) {
    return 'Use your device PIN, pattern, or password to continue';
  }
  const hasFingerprint = capabilities.authMethods.includes('fingerprint');
  const hasFace = capabilities.authMethods.includes('face');

  if (hasFingerprint && !hasFace) {
    return 'Use your fingerprint or device PIN to continue';
  }
  if (hasFace && !hasFingerprint) {
    return 'Use face unlock or device PIN to continue';
  }
  return 'Use biometrics or your device PIN to continue';
}
