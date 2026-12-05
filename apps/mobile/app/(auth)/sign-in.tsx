import React from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { ErrorBanner } from '@/components/feedback';
import { Badge, BrandMark, Card, Text } from '@/components/ui';
import { useAuth } from '@/core/auth';
import { getEnvConfigResult } from '@/core/config';
import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

function GoogleLogoIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21.8 12.23c0-.72-.06-1.42-.19-2.09H12v3.96h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.51Z"
        fill="#4285F4"
      />
      <Path
        d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.92-1.8-5.73-4.21H2.86v2.64A10.2 10.2 0 0 0 12 22Z"
        fill="#34A853"
      />
      <Path
        d="M6.27 13.74a6.12 6.12 0 0 1 0-3.88V7.22H2.86a10.2 10.2 0 0 0 0 9.16l3.41-2.64Z"
        fill="#FBBC05"
      />
      <Path
        d="M12 5.65c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.6 14.75 1.6 12 1.6A10.2 10.2 0 0 0 2.86 7.22l3.41 2.64C7.08 7.45 9.34 5.65 12 5.65Z"
        fill="#EA4335"
      />
    </Svg>
  );
}

export default function SignInScreen() {
  const { resolvedTheme } = useTheme();
  const { isSigningIn, authError, signInWithGoogle, clearAuthError } = useAuth();
  const envResult = getEnvConfigResult();
  const isDisabled = isSigningIn || !envResult.ok;

  return (
    <SafeAreaView className="flex-1 bg-background px-4 py-8">
      <View className="flex-1 justify-center gap-6">
        <View className="flex-row items-center gap-3.5 px-1">
          <BrandMark size="md" />
          <View className="flex-1 gap-0.5">
            <Text variant="title">Personal Tracker</Text>
            <Text variant="caption">Private personal &amp; family workspace</Text>
          </View>
        </View>

        {!envResult.ok ? (
          <ErrorBanner message={envResult.message} variant="offline" />
        ) : null}

        {authError ? (
          <ErrorBanner message={authError} onRetry={clearAuthError} retryLabel="Dismiss" />
        ) : null}

        <Card className="gap-3">
          <Badge label="Invite-Only" variant="default" className="self-center" />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isDisabled }}
            disabled={isDisabled}
            onPress={() => {
              void signInWithGoogle();
            }}
            className={cn(
              'min-h-[48px] flex-row items-center justify-center gap-2.5 rounded-full border px-5 py-3 active:opacity-85',
              resolvedTheme === 'dark'
                ? 'border-transparent bg-foreground'
                : 'border-border bg-card',
              isDisabled && 'opacity-50',
            )}
          >
            <GoogleLogoIcon />
            <Text
              className={cn(
                'text-[15px] font-semibold',
                resolvedTheme === 'dark' ? 'text-background' : 'text-foreground',
              )}
            >
              {isSigningIn ? 'Signing in...' : 'Continue with Google'}
            </Text>
          </Pressable>
          <Text variant="caption" className="text-center">
            Access is restricted to invited accounts only.
          </Text>
        </Card>
      </View>
    </SafeAreaView>
  );
}
