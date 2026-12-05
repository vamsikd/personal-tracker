import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import {
  ChevronRight,
  Download,
  LogOut,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/feedback';
import { Badge, Button, Card, Separator, Text } from '@/components/ui';
import { useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { type ThemePreference, useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  Icon: typeof Moon;
}[] = [
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'system', label: 'System', Icon: Monitor },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { preference, resolvedTheme, palette, setPreference } = useTheme();
  const { user, signOut } = useAuth();
  const { isOwner } = useAccess();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '0.1.0';

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-4 pb-8 pt-4">
        <View className="gap-0.5">
          <Text variant="title">Settings</Text>
          <Text variant="caption">Appearance, access control, and local backup.</Text>
        </View>

        <Card className="gap-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-3 flex-1">
              <ShieldCheck size={20} color={palette.primary} />
              <View className="flex-1">
                <Text variant="heading">{user?.displayName ?? 'Signed-in Account'}</Text>
                <Text variant="caption">{user?.email ?? 'Not signed in'}</Text>
              </View>
            </View>
            <Badge label={isOwner ? 'Owner' : 'Member'} variant={isOwner ? 'primary' : 'default'} />
          </View>

          <Separator />

          <Button
            label="Sign Out"
            variant="secondary"
            onPress={() => setConfirmSignOut(true)}
          />
        </Card>

        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="gap-0.5">
              <Text variant="heading">Appearance</Text>
              <Text variant="caption">
                Active theme: {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
              </Text>
            </View>
            <Badge label="Default: Dark" variant="default" />
          </View>

          <View className="flex-row gap-2">
            {THEME_OPTIONS.map(({ value, label, Icon }) => {
              const selected = preference === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setPreference(value)}
                  className={cn(
                    'min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-xl border px-3 py-2',
                    selected ? 'border-primary bg-primary' : 'border-border bg-muted',
                  )}
                >
                  <Icon
                    size={16}
                    color={selected ? palette.primaryForeground : palette.mutedForeground}
                  />
                  <Text
                    className={cn(
                      'text-[14px] font-medium',
                      selected ? 'text-primary-foreground' : 'text-foreground',
                    )}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card className="gap-3">
          {isOwner ? (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/access-family')}
                className="min-h-[48px] flex-row items-center gap-3 active:opacity-80"
              >
                <Users size={20} color={palette.primary} />
                <View className="flex-1">
                  <Text variant="heading">Access & Family</Text>
                  <Text variant="caption">Invite family Gmail accounts & set viewer/editor roles</Text>
                </View>
                <ChevronRight size={18} color={palette.mutedForeground} />
              </Pressable>
              <Separator />
            </>
          ) : null}

          <View className="min-h-[48px] flex-row items-center gap-3">
            <Download size={20} color={palette.mutedForeground} />
            <View className="flex-1">
              <Text variant="heading">Data Export</Text>
              <Text variant="caption">JSON / CSV backup across modules (BOW-02)</Text>
            </View>
          </View>
        </Card>

        <View className="items-center pt-2">
          <View className="flex-row items-center gap-1.5">
            <LogOut size={12} color={palette.mutedForeground} />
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
