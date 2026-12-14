import '../global.css';

import { PortalHost } from '@rn-primitives/portal';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ConfirmDialog, ErrorBanner } from '@/components/feedback';
import { AppLockOverlay } from '@/components/shell';
import { AccessProvider, MODULE_LABELS, useAccess } from '@/core/access';
import { AuthProvider, useAuth } from '@/core/auth';
import { getEnvConfigResult } from '@/core/config';
import {
  configureLocalNotifications,
  ensureNotificationPermissionIfUndetermined,
  registerAndWatchFcmToken,
  resolveNotificationDeepLink,
  subscribeToFcmNotifications,
  subscribeToLocalNotificationTaps,
} from '@/core/notifications';
import { createQueryClient, setupQueryFocusManager } from '@/core/query/queryClient';
import { AppLockProvider } from '@/core/security';
import { syncNativeNotificationServiceUrl } from '@/core/sms';
import { ThemeProvider, useTheme } from '@/core/theme';

function AccessGateNavigator() {
  const router = useRouter();
  const segments = useSegments();
  const { resolvedTheme, palette } = useTheme();
  const { user, isInitializing } = useAuth();
  const {
    status,
    accessError,
    pendingShareChanges,
    pendingIncomingShares,
    refreshAccess,
    acknowledgeShareChanges,
  } = useAccess();
  const [dismissedIncomingId, setDismissedIncomingId] = useState<string | null>(null);
  const pendingDeepLinkRef = useRef<string | null>(null);
  const isRouteReadyForDeepLinkRef = useRef(false);

  const segmentList: readonly string[] = segments;
  const inAuthGroup = segmentList[0] === '(auth)';
  const authLeaf = segmentList[1];
  const onSharingScreen = segmentList[0] === 'module-sharing';

  useEffect(() => {
    const handleDeepLink = (deepLink: string) => {
      if (isRouteReadyForDeepLinkRef.current) {
        const route = resolveNotificationDeepLink(deepLink);
        if (route) {
          router.push(route);
        }
        return;
      }
      pendingDeepLinkRef.current = deepLink;
    };

    const unsubFcm = subscribeToFcmNotifications(handleDeepLink);
    const unsubLocal = subscribeToLocalNotificationTaps(handleDeepLink);
    return () => {
      unsubFcm();
      unsubLocal();
    };
  }, [router]);

  useEffect(() => {
    const ready = !isInitializing && status === 'active' && Boolean(user) && !inAuthGroup;
    isRouteReadyForDeepLinkRef.current = ready;
    if (ready && pendingDeepLinkRef.current) {
      const link = pendingDeepLinkRef.current;
      pendingDeepLinkRef.current = null;
      const route = resolveNotificationDeepLink(link);
      if (route) {
        router.push(route);
      }
    }
  }, [inAuthGroup, isInitializing, router, status, user]);

  useEffect(() => {
    if (isInitializing) {
      return;
    }

    if (!user) {
      if (!inAuthGroup || authLeaf !== 'sign-in') {
        router.replace('/(auth)/sign-in');
      }
      return;
    }

    if (status === 'not-onboarded' || status === 'revoked') {
      if (!inAuthGroup || authLeaf !== 'not-onboarded') {
        router.replace('/(auth)/not-onboarded');
      }
      return;
    }

    if (status === 'active' && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [authLeaf, inAuthGroup, isInitializing, router, status, user]);

  useEffect(() => {
    if (isInitializing) {
      return;
    }

    if (!user || status !== 'active') {
      if (!user || status === 'revoked') {
        syncNativeNotificationServiceUrl(null);
      }
      return;
    }

    const envResult = getEnvConfigResult();
    syncNativeNotificationServiceUrl(
      envResult.ok ? (envResult.config.notificationServiceUrl ?? null) : null,
    );

    void ensureNotificationPermissionIfUndetermined();

    let cancelled = false;
    let unsubscribeRefresh: (() => void) | undefined;
    void registerAndWatchFcmToken(user.uid).then((cleanup) => {
      if (cancelled) {
        cleanup();
      } else {
        unsubscribeRefresh = cleanup;
      }
    });

    return () => {
      cancelled = true;
      unsubscribeRefresh?.();
    };
  }, [isInitializing, status, user]);

  const shareChangeSummary = useMemo(() => {
    if (pendingShareChanges.length === 0) {
      return '';
    }
    const lines = pendingShareChanges.map((change) => {
      const name = MODULE_LABELS[change.moduleKey];
      if (change.kind === 'granted') {
        return `${name} is now shared with you (${change.nextRole === 'editor' ? 'Editor' : 'Read-only'}).`;
      }
      if (change.kind === 'role_changed') {
        return `${name} access changed to ${change.nextRole === 'editor' ? 'Editor' : 'Read-only'}.`;
      }
      return `${name} sharing was removed.`;
    });
    return `${lines.join(' ')} Any previous personal entries remain safely preserved in your own space.`;
  }, [pendingShareChanges]);

  const nextIncomingShare =
    status === 'active' &&
    pendingShareChanges.length === 0 &&
    !onSharingScreen &&
    pendingIncomingShares.length > 0 &&
    pendingIncomingShares[0]?.id !== dismissedIncomingId
      ? pendingIncomingShares[0]
      : null;

  const showLoadingScreen = isInitializing || (Boolean(user) && status === 'loading');

  return (
    <>
      <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          animationDuration: 220,
          contentStyle: { backgroundColor: palette.background },
        }}
      />
      {showLoadingScreen ? (
        <SafeAreaView
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: palette.background,
          }}
          className="justify-center gap-4 px-4"
        >
          <CardSkeleton />
          <CardSkeleton />
        </SafeAreaView>
      ) : user && status === 'error' && accessError ? (
        <SafeAreaView
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: palette.background,
          }}
          className="justify-center px-4"
        >
          <View className="gap-4">
            <ErrorBanner message={accessError} onRetry={() => void refreshAccess()} />
          </View>
        </SafeAreaView>
      ) : null}

      <ConfirmDialog
        visible={pendingShareChanges.length > 0}
        title="Module Sharing Updated"
        description={shareChangeSummary}
        confirmLabel="Got It"
        cancelLabel="Close"
        onCancel={() => {
          void acknowledgeShareChanges();
        }}
        onConfirm={() => {
          void acknowledgeShareChanges();
        }}
      />

      <ConfirmDialog
        visible={nextIncomingShare !== null}
        title="New Module Share Invite"
        description={
          nextIncomingShare
            ? `${nextIncomingShare.fromDisplayName ?? nextIncomingShare.fromEmail} wants to share ${MODULE_LABELS[nextIncomingShare.moduleKey]} with you (${nextIncomingShare.role === 'editor' ? 'Editor' : 'Read-only'}). Review it in Module Sharing?`
            : ''
        }
        confirmLabel="Review Share"
        cancelLabel="Later"
        onCancel={() => {
          if (nextIncomingShare) {
            setDismissedIncomingId(nextIncomingShare.id);
          }
        }}
        onConfirm={() => {
          if (nextIncomingShare) {
            setDismissedIncomingId(nextIncomingShare.id);
          }
          router.push({ pathname: '/module-sharing', params: { tab: 'invites' } });
        }}
      />

      <PortalHost />
      <AppLockOverlay />
    </>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => createQueryClient());

  useEffect(() => {
    void configureLocalNotifications();
    return setupQueryFocusManager();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <AccessProvider>
              <AppLockProvider>
                <AccessGateNavigator />
              </AppLockProvider>
            </AccessProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
