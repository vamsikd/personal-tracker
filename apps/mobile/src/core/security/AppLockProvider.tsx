import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { useAuth } from '@/core/auth';

import {
  authenticateWithDevice,
  getAppLockCapabilities,
  loadAppLockSettings,
  saveAppLockSettings,
} from './appLock';
import {
  type AppLockAuthOutcome,
  type AppLockCapabilities,
  type AppLockSettings,
  type AppLockTimeout,
  DEFAULT_APP_LOCK_SETTINGS,
  shouldLockOnResume,
  UNAVAILABLE_APP_LOCK_CAPABILITIES,
} from './appLockPolicy';

const POST_PROMPT_GRACE_MS = 600;
const AUTO_PROMPT_DELAY_MS = 120;

export interface AppLockContextValue {
  settings: AppLockSettings;
  capabilities: AppLockCapabilities;
  isHydrated: boolean;
  /**
   * True when an authenticated session is currently gated behind the lock screen.
   */
  isLocked: boolean;
  /**
   * True when the opaque privacy cover should hide screen contents (cold-start
   * hydration or while backgrounded / unfocused with App Lock enabled).
   */
  showPrivacyCover: boolean;
  isAuthenticating: boolean;
  lastError: string | null;
  unlock: () => Promise<AppLockAuthOutcome>;
  enableAppLock: () => Promise<AppLockAuthOutcome>;
  disableAppLock: () => Promise<AppLockAuthOutcome>;
  setTimeoutOption: (timeout: AppLockTimeout) => Promise<void>;
  refreshCapabilities: () => Promise<AppLockCapabilities>;
  clearError: () => void;
}

const AppLockContext = createContext<AppLockContextValue | null>(null);

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const { user, isInitializing } = useAuth();
  const hasActiveSession = Boolean(user);

  const [settings, setSettings] = useState<AppLockSettings>(DEFAULT_APP_LOCK_SETTINGS);
  const [capabilities, setCapabilities] = useState<AppLockCapabilities>(
    UNAVAILABLE_APP_LOCK_CAPABILITIES,
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [hasUnlockedSession, setHasUnlockedSession] = useState(false);
  const [isObscured, setIsObscured] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [promptCycle, setPromptCycle] = useState(0);

  const settingsRef = useRef<AppLockSettings>(settings);
  const hasActiveSessionRef = useRef<boolean>(hasActiveSession);
  const backgroundedAtRef = useRef<number | null>(null);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const isPromptingRef = useRef(false);
  const ignoreAppStateUntilRef = useRef(0);
  const lastPromptedCycleRef = useRef(-1);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    hasActiveSessionRef.current = hasActiveSession;
  }, [hasActiveSession]);

  const refreshCapabilities = useCallback(async (): Promise<AppLockCapabilities> => {
    const next = await getAppLockCapabilities();
    setCapabilities(next);
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadAppLockSettings(), getAppLockCapabilities()])
      .then(([loadedSettings, loadedCapabilities]) => {
        if (!active) {
          return;
        }
        settingsRef.current = loadedSettings;
        setSettings(loadedSettings);
        setCapabilities(loadedCapabilities);
        if (!loadedSettings.enabled) {
          setHasUnlockedSession(true);
        }
      })
      .finally(() => {
        if (active) {
          setIsHydrated(true);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const runPrompt = useCallback(
    async (options?: {
      promptMessage?: string;
      promptSubtitle?: string;
    }): Promise<AppLockAuthOutcome> => {
      if (isPromptingRef.current) {
        return { ok: false, reason: 'cancelled', message: '' };
      }

      isPromptingRef.current = true;
      setIsAuthenticating(true);
      setLastError(null);

      try {
        return await authenticateWithDevice(options);
      } finally {
        isPromptingRef.current = false;
        ignoreAppStateUntilRef.current = Date.now() + POST_PROMPT_GRACE_MS;
        backgroundedAtRef.current = null;
        setIsAuthenticating(false);
      }
    },
    [],
  );

  const unlock = useCallback(async (): Promise<AppLockAuthOutcome> => {
    const outcome = await runPrompt({
      promptMessage: 'Unlock Personal Tracker',
      promptSubtitle: 'Verify your identity to continue',
    });

    if (outcome.ok) {
      setHasUnlockedSession(true);
      setIsObscured(false);
      setLastError(null);
      return outcome;
    }

    if (outcome.reason === 'not_enrolled') {
      // If the user removed their OS screen lock while App Lock was enabled,
      // avoid permanently locking them out of the app.
      const updated: AppLockSettings = { ...settingsRef.current, enabled: false };
      settingsRef.current = updated;
      setSettings(updated);
      setHasUnlockedSession(true);
      setIsObscured(false);
      await saveAppLockSettings(updated);
      void refreshCapabilities();
      return outcome;
    }

    if (outcome.message) {
      setLastError(outcome.message);
    }
    return outcome;
  }, [refreshCapabilities, runPrompt]);

  const enableAppLock = useCallback(async (): Promise<AppLockAuthOutcome> => {
    const latestCapabilities = await refreshCapabilities();
    if (!latestCapabilities.isAvailable) {
      return {
        ok: false,
        reason: 'not_enrolled',
        message:
          'No screen lock is set on this device. Set up a PIN, pattern, or fingerprint in Android Settings first.',
      };
    }

    const outcome = await runPrompt({
      promptMessage: 'Enable App Lock',
      promptSubtitle: 'Confirm your device lock to protect Personal Tracker',
    });

    if (!outcome.ok) {
      return outcome;
    }

    const next: AppLockSettings = { ...settingsRef.current, enabled: true };
    settingsRef.current = next;
    setSettings(next);
    setHasUnlockedSession(true);
    setIsObscured(false);
    setLastError(null);
    await saveAppLockSettings(next);
    return outcome;
  }, [refreshCapabilities, runPrompt]);

  const disableAppLock = useCallback(async (): Promise<AppLockAuthOutcome> => {
    const latestCapabilities = await refreshCapabilities();
    if (latestCapabilities.isAvailable) {
      const outcome = await runPrompt({
        promptMessage: 'Disable App Lock',
        promptSubtitle: 'Verify your identity to turn off App Lock',
      });
      if (!outcome.ok) {
        return outcome;
      }
    }

    const next: AppLockSettings = { ...settingsRef.current, enabled: false };
    settingsRef.current = next;
    setSettings(next);
    setHasUnlockedSession(true);
    setIsObscured(false);
    setLastError(null);
    await saveAppLockSettings(next);
    return { ok: true };
  }, [refreshCapabilities, runPrompt]);

  const setTimeoutOption = useCallback(async (timeout: AppLockTimeout): Promise<void> => {
    const next: AppLockSettings = { ...settingsRef.current, timeout };
    settingsRef.current = next;
    setSettings(next);
    await saveAppLockSettings(next);
  }, []);

  const clearError = useCallback(() => {
    setLastError(null);
  }, []);

  useEffect(() => {
    const isWithinPromptGuard = () =>
      isPromptingRef.current || Date.now() < ignoreAppStateUntilRef.current;

    const handleAppStateChange = (nextState: AppStateStatus) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'active') {
        void refreshCapabilities();
      }

      if (isWithinPromptGuard()) {
        return;
      }

      if (!hasActiveSessionRef.current || !settingsRef.current.enabled) {
        backgroundedAtRef.current = null;
        setIsObscured(false);
        return;
      }

      if (nextState === 'background' || nextState === 'inactive') {
        setIsObscured(true);
        if (nextState === 'background' && backgroundedAtRef.current === null) {
          backgroundedAtRef.current = Date.now();
        }
        return;
      }

      if (nextState === 'active' && prevState !== 'active') {
        const backgroundedAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;

        if (shouldLockOnResume(backgroundedAt, Date.now(), settingsRef.current.timeout)) {
          setHasUnlockedSession(false);
          setLastError(null);
          setPromptCycle((c) => c + 1);
        }
        setIsObscured(false);
      }
    };

    const changeSub = AppState.addEventListener('change', handleAppStateChange);

    // On Android, `blur` fires as soon as the app loses window focus (e.g., Recents switcher
    // or notification shade) — earlier than `background`. We obscure visually on `blur` without
    // recording a background timestamp so pulling down the shade never triggers a false lock.
    const blurSub =
      Platform.OS === 'android'
        ? AppState.addEventListener('blur', () => {
            if (isWithinPromptGuard()) {
              return;
            }
            if (hasActiveSessionRef.current && settingsRef.current.enabled) {
              setIsObscured(true);
            }
          })
        : null;

    const focusSub =
      Platform.OS === 'android'
        ? AppState.addEventListener('focus', () => {
            if (isWithinPromptGuard()) {
              return;
            }
            if (appStateRef.current === 'active' && backgroundedAtRef.current === null) {
              setIsObscured(false);
            }
          })
        : null;

    return () => {
      changeSub.remove();
      blurSub?.remove();
      focusSub?.remove();
    };
  }, [refreshCapabilities]);

  const isLocked = hasActiveSession && isHydrated && settings.enabled && !hasUnlockedSession;
  const showPrivacyCover =
    hasActiveSession && (!isHydrated || (settings.enabled && isObscured && !isLocked));

  useEffect(() => {
    if (!isLocked || isInitializing) {
      if (!isLocked) {
        lastPromptedCycleRef.current = -1;
      }
      return;
    }

    if (lastPromptedCycleRef.current === promptCycle) {
      return;
    }
    lastPromptedCycleRef.current = promptCycle;

    const timer = setTimeout(() => {
      void unlock();
    }, AUTO_PROMPT_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [isInitializing, isLocked, promptCycle, unlock]);

  const value = useMemo<AppLockContextValue>(
    () => ({
      settings,
      capabilities,
      isHydrated,
      isLocked,
      showPrivacyCover,
      isAuthenticating,
      lastError,
      unlock,
      enableAppLock,
      disableAppLock,
      setTimeoutOption,
      refreshCapabilities,
      clearError,
    }),
    [
      settings,
      capabilities,
      isHydrated,
      isLocked,
      showPrivacyCover,
      isAuthenticating,
      lastError,
      unlock,
      enableAppLock,
      disableAppLock,
      setTimeoutOption,
      refreshCapabilities,
      clearError,
    ],
  );

  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}

export function useAppLock(): AppLockContextValue {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error('useAppLock must be used within AppLockProvider');
  }
  return ctx;
}
