import { useRouter } from 'expo-router';
import {
  Hand,
  MessageSquareText,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AppState, Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import {
  Button,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
  Toggle,
} from '@/components/ui';
import { ensureNotificationPermissionIfUndetermined } from '@/core/notifications';
import {
  getSmsPermissionStatus,
  getSmsReceivePermissionStatus,
  isSmsIngestionSupported,
  requestSmsReadPermission,
  requestSmsReceivePermission,
  type SmsPermissionStatus,
} from '@/core/sms';
import { useTheme } from '@/core/theme';

import type { SmsScanMode } from '../domain';
import { useExpenseSpace, useSmsReviewQueue } from '../hooks';

export function SmsSettingsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { permission } = useExpenseSpace();
  const smsQueue = useSmsReviewQueue();

  const [permStatus, setPermStatus] = useState<SmsPermissionStatus>(() =>
    getSmsPermissionStatus(),
  );
  const [toggleBusy, setToggleBusy] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const refreshed = getSmsPermissionStatus();
        setPermStatus(refreshed);
        if (refreshed === 'granted') {
          setPermissionBlocked(false);
          setToggleError(null);
        }
      }
    });
    return () => subscription.remove();
  }, []);

  const isSmsDetectionOn =
    isSmsIngestionSupported() && permStatus === 'granted' && smsQueue.scanMode !== 'off';

  const handleToggleSmsDetection = async (next: boolean) => {
    setStatusMessage(null);
    setToggleError(null);
    if (!next) {
      setToggleBusy(true);
      try {
        await smsQueue.setScanMode('off');
      } catch (err) {
        setToggleError(err instanceof Error ? err.message : 'Unable to disable SMS detection.');
      } finally {
        setToggleBusy(false);
      }
      return;
    }

    if (!isSmsIngestionSupported()) {
      setToggleError('On-device SMS detection is only supported on Android builds.');
      return;
    }

    setToggleBusy(true);
    try {
      const current = getSmsPermissionStatus();
      const nextStatus =
        current === 'granted' ? 'granted' : await requestSmsReadPermission(permission);
      setPermStatus(nextStatus);
      if (nextStatus === 'granted') {
        setPermissionBlocked(false);
        await smsQueue.setScanMode('manual');
        void ensureNotificationPermissionIfUndetermined();
        setStatusMessage('On-device SMS detection enabled.');
      } else {
        setPermissionBlocked(true);
        await smsQueue.setScanMode('off');
        setToggleError(
          'Android blocked the SMS permission prompt. Open Android Settings → App Info → (⋮ Allow restricted settings if sideloaded) → Permissions → SMS → Allow.',
        );
      }
    } catch (err) {
      setToggleError(err instanceof Error ? err.message : 'Could not request SMS permission.');
    } finally {
      setToggleBusy(false);
    }
  };

  const handleSelectScanMode = async (mode: Exclude<SmsScanMode, 'off'>) => {
    setStatusMessage(null);
    setToggleError(null);

    if (mode === 'instant' && getSmsReceivePermissionStatus() !== 'granted') {
      setToggleBusy(true);
      try {
        const receiveStatus = await requestSmsReceivePermission(permission);
        if (receiveStatus !== 'granted') {
          setPermissionBlocked(true);
          setToggleError(
            'Instant SMS alerts need Android SMS permission. Open Android Settings → Permissions → SMS → Allow.',
          );
          return;
        }
      } catch (err) {
        setToggleError(err instanceof Error ? err.message : 'Could not enable Instant SMS mode.');
        return;
      } finally {
        setToggleBusy(false);
      }
    }

    try {
      await smsQueue.setScanMode(mode);
      if (mode === 'instant') {
        void ensureNotificationPermissionIfUndetermined();
      }
    } catch (err) {
      setToggleError(err instanceof Error ? err.message : 'Unable to update SMS scan mode.');
    }
  };

  const activeScanMode: Exclude<SmsScanMode, 'off'> =
    smsQueue.scanMode === 'instant'
      ? 'instant'
      : smsQueue.scanMode === 'on_open'
        ? 'on_open'
        : 'manual';

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="SMS Detection"
        subtitle="On-device bank SMS capture"
        onBack={() => router.back()}
        backLabel="Back"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        {toggleError ? (
          <ErrorBanner
            message={toggleError}
            onRetry={() => setToggleError(null)}
            retryLabel="Dismiss"
          />
        ) : null}
        {smsQueue.scanError ? <ErrorBanner message={smsQueue.scanError} /> : null}
        {statusMessage ? (
          <Text variant="caption" className="px-1 font-medium text-primary">
            {statusMessage}
          </Text>
        ) : null}

        <SectionCard
          title="On-Device SMS Detection"
          infoTip="SMS filtering and parsing happen strictly on your phone. OTPs and personal texts never leave your device; parsed bank drafts sync to your space's shared In Review queue."
          icon={<ShieldCheck size={16} color={palette.primary} />}
          compact
        >
          <ListRow
            title="Allow SMS Detection"
            subtitle={
              !isSmsIngestionSupported()
                ? 'Available on Android builds only'
                : isSmsDetectionOn
                  ? 'On-device bank SMS parsing enabled'
                  : permStatus === 'never_ask_again'
                    ? 'Blocked in Android Settings'
                    : 'Off — Paste SMS still works anytime'
            }
            rightSlot={
              <Toggle
                accessibilityLabel="Allow on-device SMS detection"
                value={isSmsDetectionOn}
                disabled={toggleBusy || !isSmsIngestionSupported()}
                onValueChange={(next) => void handleToggleSmsDetection(next)}
              />
            }
          />

          {isSmsIngestionSupported() &&
          (permStatus === 'never_ask_again' || (permissionBlocked && permStatus !== 'granted')) ? (
            <>
              <Separator />
              <Button
                label="Open Android Settings"
                variant="secondary"
                leftIcon={<Settings size={16} color={palette.secondaryForeground} />}
                onPress={() => void Linking.openSettings()}
              />
            </>
          ) : null}

          {isSmsDetectionOn ? (
            <>
              <Separator />

              <View className="gap-2">
                <Text variant="caption" className="font-medium">
                  When to Scan
                </Text>
                <SegmentedControl<Exclude<SmsScanMode, 'off'>>
                  accessibilityLabel="SMS scan frequency"
                  value={activeScanMode}
                  onChange={(mode) => void handleSelectScanMode(mode)}
                  options={[
                    {
                      value: 'manual',
                      label: 'Manual',
                      renderIcon: (selected) => (
                        <Hand
                          size={15}
                          color={selected ? palette.primary : palette.mutedForeground}
                        />
                      ),
                    },
                    {
                      value: 'on_open',
                      label: 'On Open',
                      renderIcon: (selected) => (
                        <Smartphone
                          size={15}
                          color={selected ? palette.primary : palette.mutedForeground}
                        />
                      ),
                    },
                    {
                      value: 'instant',
                      label: 'Instant',
                      renderIcon: (selected) => (
                        <Zap
                          size={15}
                          color={selected ? palette.primary : palette.mutedForeground}
                        />
                      ),
                    },
                  ]}
                />
                <Text variant="caption">
                  {activeScanMode === 'instant'
                    ? 'Syncs incoming bank SMS directly to your shared In Review queue in the background and alerts you immediately—even when the app is closed.'
                    : activeScanMode === 'on_open'
                      ? 'Checks recent bank SMS locally when you open Expense Tracker.'
                      : 'Only scans when you tap Scan Inbox Now.'}
                </Text>
              </View>

              <View className="gap-2 pt-1">
                <Button
                  label={smsQueue.isScanning ? 'Scanning...' : 'Scan Inbox Now'}
                  variant="secondary"
                  loading={smsQueue.isScanning}
                  leftIcon={<RefreshCw size={15} color={palette.secondaryForeground} />}
                  onPress={() =>
                    void smsQueue.scanNow().then((res) => {
                      setStatusMessage(
                        res.addedCount > 0
                          ? `Added ${res.addedCount} draft(s) to Transactions → In Review.`
                          : 'No new bank transactions found.',
                      );
                    })
                  }
                />
                {smsQueue.pendingCount > 0 ? (
                  <Button
                    label={`In Review (${smsQueue.pendingCount})`}
                    leftIcon={<MessageSquareText size={15} color={palette.primaryForeground} />}
                    onPress={() =>
                      router.push({ pathname: '/(tabs)/transactions', params: { tab: 'review' } })
                    }
                  />
                ) : null}
              </View>
            </>
          ) : null}
        </SectionCard>
      </ScrollView>
    </SafeAreaView>
  );
}
