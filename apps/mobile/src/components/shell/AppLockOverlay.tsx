import { Fingerprint, KeyRound, Lock } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark, Button, Text } from '@/components/ui';
import { describeUnlockPrompt, useAppLock } from '@/core/security';
import { useTheme } from '@/core/theme';

/**
 * Full-screen root overlay that masks balances when backgrounded / unfocused
 * (Recent Apps privacy cover) and gates access behind OS biometric / device PIN
 * unlock whenever App Lock is engaged.
 *
 * Rendered as an absolute root View (rather than RN Modal) so Android's
 * BiometricPrompt attaches cleanly to the main FragmentActivity and the
 * Recent Apps Activity snapshot captures the opaque cover.
 */
export function AppLockOverlay() {
  const { palette } = useTheme();
  const {
    capabilities,
    isLocked,
    showPrivacyCover,
    isAuthenticating,
    lastError,
    unlock,
  } = useAppLock();

  const visible = isLocked || showPrivacyCover;

  useEffect(() => {
    if (!visible) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => {
      sub.remove();
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <SafeAreaView
      accessibilityViewIsModal
      importantForAccessibility="yes"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 9999,
        elevation: 9999,
        backgroundColor: palette.background,
      }}
      className="flex-1 justify-between px-6 py-8"
    >
      <View />

      <View className="items-center gap-5">
        <BrandMark size="lg" />

        {isLocked ? (
          <>
            <View className="items-center gap-1.5 px-2">
              <Text variant="title" className="text-center">
                Personal Tracker is locked
              </Text>
              <Text variant="body" className="text-center text-muted-foreground">
                {describeUnlockPrompt(capabilities)}
              </Text>
            </View>

            {lastError ? (
              <View className="w-full max-w-[300px] rounded-xl border border-destructive/40 bg-card px-3.5 py-2.5">
                <Text variant="caption" className="text-center text-destructive">
                  {lastError}
                </Text>
              </View>
            ) : null}

            <Button
              label={isAuthenticating ? 'Verifying…' : 'Unlock'}
              variant="primary"
              loading={isAuthenticating}
              className="mt-1 w-full max-w-[260px]"
              leftIcon={
                capabilities.hasBiometrics ? (
                  <Fingerprint size={18} color={palette.primaryForeground} />
                ) : (
                  <KeyRound size={17} color={palette.primaryForeground} />
                )
              }
              onPress={() => {
                void unlock();
              }}
            />
          </>
        ) : (
          <View className="items-center gap-1">
            <Text variant="title" className="text-center">
              Personal Tracker
            </Text>
          </View>
        )}
      </View>

      <View className="flex-row items-center justify-center gap-1.5">
        <Lock size={13} color={palette.mutedForeground} />
        <Text variant="caption">Protected by your device lock</Text>
      </View>
    </SafeAreaView>
  );
}
