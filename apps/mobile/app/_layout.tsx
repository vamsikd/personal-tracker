import '../global.css';

import { PortalHost } from '@rn-primitives/portal';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ConfirmDialog, ErrorBanner } from '@/components/feedback';
import { AccessProvider, MODULE_LABELS, useAccess } from '@/core/access';
import { AuthProvider, useAuth } from '@/core/auth';
import { createQueryClient } from '@/core/query/queryClient';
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
    refreshAccess,
    acknowledgeShareChanges,
  } = useAccess();

  const segmentList: readonly string[] = segments;
  const inAuthGroup = segmentList[0] === '(auth)';
  const authLeaf = segmentList[1];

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

  const showLoadingScreen = isInitializing || (Boolean(user) && status === 'loading');

  return (
    <>
      <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
      {showLoadingScreen ? (
        <SafeAreaView className="flex-1 justify-center gap-4 bg-background px-4">
          <CardSkeleton />
          <CardSkeleton />
        </SafeAreaView>
      ) : user && status === 'error' && accessError ? (
        <SafeAreaView className="flex-1 justify-center bg-background px-4">
          <View className="gap-4">
            <ErrorBanner message={accessError} onRetry={() => void refreshAccess()} />
          </View>
        </SafeAreaView>
      ) : (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
          }}
        />
      )}

      <ConfirmDialog
        visible={pendingShareChanges.length > 0}
        title="Family Sharing Updated"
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

      <PortalHost />
    </>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => createQueryClient());

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <AccessProvider>
              <AccessGateNavigator />
            </AccessProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
