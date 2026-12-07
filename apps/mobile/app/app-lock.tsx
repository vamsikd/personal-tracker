import { useRouter } from 'expo-router';
import { Clock, Lock, Settings as SettingsIcon, Timer } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import {
  Button,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Toggle,
} from '@/components/ui';
import {
  type AppLockTimeout,
  describeDeviceSecurity,
  formatAppLockTimeout,
  useAppLock,
} from '@/core/security';
import { useTheme } from '@/core/theme';

const TIMEOUT_OPTIONS: readonly {
  value: AppLockTimeout;
  label: string;
  Icon: typeof Lock;
}[] = [
  { value: 'immediate', label: 'Immediate', Icon: Lock },
  { value: '1m', label: '1 min', Icon: Clock },
  { value: '5m', label: '5 min', Icon: Timer },
];

export default function AppLockScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const {
    settings,
    capabilities,
    isAuthenticating,
    enableAppLock,
    disableAppLock,
    setTimeoutOption,
    refreshCapabilities,
  } = useAppLock();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refreshCapabilities();
  }, [refreshCapabilities]);

  const handleToggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const outcome = next ? await enableAppLock() : await disableAppLock();
      if (!outcome.ok && outcome.reason !== 'cancelled' && outcome.message) {
        setError(outcome.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update App Lock setting.');
    } finally {
      setBusy(false);
    }
  };

  const toggleDisabled = busy || isAuthenticating || (!settings.enabled && !capabilities.isAvailable);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="App Lock"
        subtitle="Biometric and device PIN lock"
        onBack={() => router.back()}
        backLabel="Back to settings"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        {error ? (
          <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel="Dismiss" />
        ) : null}

        <SectionCard
          title="Device Unlock"
          infoTip="App Lock uses your phone's built-in fingerprint, face unlock, or device PIN. No custom PIN is stored in the app, and balances are masked when switching apps."
          icon={<Lock size={17} color={palette.primary} />}
        >
          <ListRow
            title="Require Device Unlock"
            subtitle={describeDeviceSecurity(capabilities)}
            rightSlot={
              <Toggle
                accessibilityLabel="Require Device Unlock"
                value={settings.enabled}
                disabled={toggleDisabled}
                onValueChange={(next) => {
                  void handleToggle(next);
                }}
              />
            }
          />

          {!capabilities.isAvailable ? (
            <>
              <Separator />
              <Button
                label="Open Android Settings"
                variant="secondary"
                leftIcon={<SettingsIcon size={16} color={palette.secondaryForeground} />}
                onPress={() => {
                  void Linking.openSettings();
                }}
              />
            </>
          ) : null}
        </SectionCard>

        {settings.enabled ? (
          <SectionCard
            title="Auto-Lock Timing"
            subtitle={formatAppLockTimeout(settings.timeout)}
            infoTip="Controls how long Personal Tracker can stay in the background before asking you to unlock again. Opening the app fresh always requires unlock."
            icon={<Timer size={17} color={palette.primary} />}
          >
            <SegmentedControl
              accessibilityLabel="Auto-lock timing"
              value={settings.timeout}
              onChange={(next) => {
                void setTimeoutOption(next);
              }}
              options={TIMEOUT_OPTIONS.map(({ value, label, Icon }) => ({
                value,
                label,
                renderIcon: (selected) => (
                  <Icon
                    size={15}
                    color={selected ? palette.primary : palette.mutedForeground}
                  />
                ),
              }))}
            />
          </SectionCard>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
