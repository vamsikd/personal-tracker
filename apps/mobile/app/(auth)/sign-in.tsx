import { ShieldCheck } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import { Badge, Button, Card, Text } from '@/components/ui';
import { useAuth } from '@/core/auth';
import { getEnvConfigResult } from '@/core/config';
import { useTheme } from '@/core/theme';

export default function SignInScreen() {
  const { palette } = useTheme();
  const { isSigningIn, authError, signInWithGoogle, clearAuthError } = useAuth();
  const envResult = getEnvConfigResult();

  return (
    <SafeAreaView className="flex-1 bg-background px-4 py-8">
      <View className="flex-1 justify-center gap-6">
        <View className="items-center gap-3">
          <View className="h-16 w-16 items-center justify-center rounded-2xl border border-border bg-card">
            <ShieldCheck size={32} color={palette.primary} />
          </View>
          <Badge label="Invite-Only" variant="default" />
          <Text variant="display" className="text-center">
            Personal Tracker
          </Text>
          <Text variant="caption" className="max-w-[300px] text-center">
            Private personal and family finance workspace. Sign in with your onboarded Google
            account to continue.
          </Text>
        </View>

        {!envResult.ok ? (
          <ErrorBanner message={envResult.message} variant="offline" />
        ) : null}

        {authError ? (
          <ErrorBanner message={authError} onRetry={clearAuthError} retryLabel="Dismiss" />
        ) : null}

        <Card className="gap-3">
          <Button
            label={isSigningIn ? 'Signing in...' : 'Continue with Google'}
            disabled={isSigningIn || !envResult.ok}
            onPress={() => {
              void signInWithGoogle();
            }}
          />
          <Text variant="caption" className="text-center">
            Access is restricted to invited accounts only.
          </Text>
        </Card>
      </View>
    </SafeAreaView>
  );
}
