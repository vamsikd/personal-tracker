import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { unregisterFcmDeviceToken } from '@/core/notifications';
import {
  syncNativeActiveExpenseSpaceOwnerUid,
  syncNativeNotificationServiceUrl,
} from '@/core/sms';

import { type AuthUser, authService } from './authService';

interface AuthContextValue {
  user: AuthUser | null;
  isInitializing: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = authService.onAuthStateChanged((nextUser) => {
      setUser(nextUser);
      setIsInitializing(false);
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await authService.signInWithGoogle();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to sign in with Google.');
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    const currentUid = user?.uid ?? null;
    syncNativeActiveExpenseSpaceOwnerUid(null);
    syncNativeNotificationServiceUrl(null);
    await unregisterFcmDeviceToken(currentUid);
    try {
      await authService.signOut();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to sign out.');
    }
  }, [user?.uid]);

  const getIdToken = useCallback(
    (forceRefresh = false) => authService.getIdToken(forceRefresh),
    [],
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isInitializing,
      isSigningIn,
      authError,
      signInWithGoogle,
      signOut,
      getIdToken,
      clearAuthError,
    }),
    [
      user,
      isInitializing,
      isSigningIn,
      authError,
      signInWithGoogle,
      signOut,
      getIdToken,
      clearAuthError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
