import { useRouter } from 'expo-router';
import { Bell, Settings as SettingsIcon } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import {
  Button,
  ListRow,
  ScreenHeader,
  SectionCard,
  Separator,
  Toggle,
} from '@/components/ui';
import { useAuth } from '@/core/auth';
import {
  getNotificationPermissionStatus,
  getNotificationsEnabled,
  type NotificationPermissionStatus,
  registerFcmDeviceToken,
  requestNotificationPermission,
  setNotificationsEnabled,
  unregisterFcmDeviceToken,
} from '@/core/notifications';
import { useTheme } from '@/core/theme';

export default function NotificationsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { user } = useAuth();
  const [osStatus, setOsStatus] = useState<NotificationPermissionStatus>('undetermined');
  const [enabledPref, setEnabledPref] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getNotificationPermissionStatus(), getNotificationsEnabled()])
      .then(([status, enabled]) => {
        if (!cancelled) {
          setOsStatus(status);
          setEnabledPref(status === 'granted' && enabled);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to check notification status.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isAllowed = osStatus === 'granted' && enabledPref;

  const handleToggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (!next) {
        await setNotificationsEnabled(false);
        setEnabledPref(false);
        if (user?.uid) {
          void unregisterFcmDeviceToken(user.uid);
        }
        return;
      }

      const nextStatus = await requestNotificationPermission();
      setOsStatus(nextStatus);
      if (nextStatus === 'granted') {
        await setNotificationsEnabled(true);
        setEnabledPref(true);
        if (user?.uid) {
          void registerFcmDeviceToken(user.uid);
        }
      } else {
        await setNotificationsEnabled(false);
        setEnabledPref(false);
        setError('Notifications are blocked in Android Settings. Enable them under App Info → Notifications.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notification setting.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Notifications"
        subtitle="On-device alerts and reminders"
        onBack={() => router.back()}
        backLabel="Back to settings"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        {error ? (
          <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel="Dismiss" />
        ) : null}

        <SectionCard
          title="Local Alerts"
          infoTip="Personal Tracker sends local on-device notifications only (for example, when drafted SMS expenses are ready to review). No cloud push server is used."
          icon={<Bell size={17} color={palette.primary} />}
        >
          <ListRow
            title="Allow Notifications"
            subtitle={
              isAllowed
                ? 'On-device expense & reminder alerts enabled'
                : osStatus === 'denied'
                  ? 'Blocked in Android Settings'
                  : 'Off — no alerts will be sent'
            }
            rightSlot={
              <Toggle
                accessibilityLabel="Allow Notifications"
                value={isAllowed}
                disabled={busy}
                onValueChange={(next) => {
                  void handleToggle(next);
                }}
              />
            }
          />

          {osStatus === 'denied' ? (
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
      </ScrollView>
    </SafeAreaView>
  );
}
