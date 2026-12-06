import { useRouter } from 'expo-router';
import { Bell, BellRing, CheckCircle2, Settings as SettingsIcon } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import {
  Button,
  ListRow,
  ScreenHeader,
  SectionCard,
  Separator,
  Text,
  Toggle,
} from '@/components/ui';
import {
  getNotificationPermissionStatus,
  getNotificationsEnabled,
  type NotificationPermissionStatus,
  requestNotificationPermission,
  REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
  sendLocalNotification,
  setNotificationsEnabled,
} from '@/core/notifications';
import { useTheme } from '@/core/theme';

export default function NotificationsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const [osStatus, setOsStatus] = useState<NotificationPermissionStatus>('undetermined');
  const [enabledPref, setEnabledPref] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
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
    setFeedback(null);
    try {
      if (!next) {
        await setNotificationsEnabled(false);
        setEnabledPref(false);
        return;
      }

      const nextStatus = await requestNotificationPermission();
      setOsStatus(nextStatus);
      if (nextStatus === 'granted') {
        await setNotificationsEnabled(true);
        setEnabledPref(true);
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

  const handleSendTest = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const id = await sendLocalNotification({
        title: 'Personal Tracker',
        body: '3 new bank transactions ready to review — tap to inspect.',
        channelId: REVIEW_QUEUE_NOTIFICATION_CHANNEL_ID,
      });
      if (id) {
        setFeedback('Test notification sent! Check your notification shade.');
      } else {
        setError('Turn on Allow Notifications above first.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test notification.');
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

          <Separator />

          <Button
            label={busy ? 'Sending...' : 'Send Test Notification'}
            variant={isAllowed ? 'primary' : 'secondary'}
            disabled={busy || !isAllowed}
            leftIcon={
              <BellRing
                size={16}
                color={isAllowed ? palette.primaryForeground : palette.secondaryForeground}
              />
            }
            onPress={() => {
              void handleSendTest();
            }}
          />

          {feedback ? (
            <View className="flex-row items-center gap-1.5 pt-1">
              <CheckCircle2 size={15} color={palette.success} />
              <Text variant="caption" className="text-success">
                {feedback}
              </Text>
            </View>
          ) : null}
        </SectionCard>
      </ScrollView>
    </SafeAreaView>
  );
}
