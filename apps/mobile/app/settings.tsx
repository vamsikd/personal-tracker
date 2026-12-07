import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import {
  Bell,
  CircleHelp,
  Download,
  Lock,
  LogOut,
  Palette,
  Share2,
  UserPlus,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/feedback';
import {
  Badge,
  Button,
  Card,
  GroupedSection,
  ListRow,
  ProfileRow,
  ScreenHeader,
  Separator,
  Text,
} from '@/components/ui';
import { useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { formatAppLockSummary, useAppLock } from '@/core/security';
import { useTheme } from '@/core/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const { preference, resolvedTheme, palette } = useTheme();
  const { user, signOut } = useAuth();
  const { isOwner, pendingIncomingShares } = useAccess();
  const { settings: appLockSettings } = useAppLock();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '0.1.0';
  const themeSummary =
    preference === 'system'
      ? `System (${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
      : resolvedTheme === 'dark'
        ? 'Dark'
        : 'Light';

  const incomingCount = pendingIncomingShares.length;
  const sharingSubtitle =
    incomingCount > 0
      ? `${incomingCount} incoming share ${incomingCount === 1 ? 'invite' : 'invites'} pending`
      : 'Share modules or accept invites';

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Settings"
        subtitle="Preferences and account"
        onBack={() => router.back()}
        backLabel="Back"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        <Card className="px-3 py-2">
          <ProfileRow
            name={user?.displayName}
            email={user?.email}
            photoUrl={user?.photoUrl}
            badgeLabel={isOwner ? 'Admin' : 'Member'}
            badgeVariant={isOwner ? 'primary' : 'default'}
            avatarSize="sm"
          />
        </Card>

        <GroupedSection title="Preferences">
          <ListRow
            icon={<Palette size={18} color={palette.primary} />}
            title="Appearance"
            subtitle={`Theme: ${themeSummary}`}
            showChevron
            onPress={() => router.push('/appearance')}
          />
          <Separator />
          <ListRow
            icon={<Bell size={18} color={palette.primary} />}
            title="Notifications"
            subtitle="On-device alerts and reminders"
            showChevron
            onPress={() => router.push('/notifications')}
          />
          <Separator />
          <ListRow
            icon={<Lock size={18} color={palette.primary} />}
            title="App Lock"
            subtitle={formatAppLockSummary(appLockSettings)}
            showChevron
            onPress={() => router.push('/app-lock')}
          />
        </GroupedSection>

        <GroupedSection title="Access & Sharing">
          {isOwner ? (
            <>
              <ListRow
                icon={<UserPlus size={18} color={palette.primary} />}
                title="Invites & Members"
                subtitle="Onboard users to the app"
                showChevron
                onPress={() => router.push('/admin-invites')}
              />
              <Separator />
            </>
          ) : null}

          <ListRow
            icon={<Share2 size={18} color={palette.primary} />}
            title="Module Sharing"
            subtitle={sharingSubtitle}
            rightSlot={
              incomingCount > 0 ? (
                <Badge label={`${incomingCount} new`} variant="primary" />
              ) : undefined
            }
            showChevron
            onPress={() =>
              router.push({
                pathname: '/module-sharing',
                params: { tab: incomingCount > 0 ? 'invites' : 'share' },
              })
            }
          />

          <Separator />

          <ListRow
            icon={<Download size={18} color={palette.primary} />}
            title="Data Export"
            subtitle="Back up your data as JSON or CSV"
            showChevron
            onPress={() => router.push('/data-export')}
          />
        </GroupedSection>

        <GroupedSection title="Help">
          <ListRow
            icon={<CircleHelp size={18} color={palette.mutedForeground} />}
            title="FAQs"
            subtitle="Common questions · Coming soon"
          />
        </GroupedSection>

        <View className="gap-3 pt-1">
          <Button
            label="Sign Out"
            variant="secondary"
            leftIcon={
              <View style={{ transform: [{ scaleX: -1 }] }}>
                <LogOut size={17} color={palette.secondaryForeground} />
              </View>
            }
            onPress={() => setConfirmSignOut(true)}
          />

          <View className="items-center">
            <Text variant="caption">Personal Tracker · v{appVersion}</Text>
          </View>
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={confirmSignOut}
        title="Sign out?"
        description="You can sign back in with your Google account at any time."
        confirmLabel="Sign Out"
        destructive
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut();
        }}
      />
    </SafeAreaView>
  );
}
