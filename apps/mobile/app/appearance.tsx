import { useRouter } from 'expo-router';
import { Monitor, Moon, Palette, Sun } from 'lucide-react-native';
import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader, SectionCard, SegmentedControl } from '@/components/ui';
import { type ThemePreference, useTheme } from '@/core/theme';

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  Icon: typeof Moon;
}[] = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'light', label: 'Light', Icon: Sun },
];

export default function AppearanceScreen() {
  const router = useRouter();
  const { preference, resolvedTheme, palette, setPreference } = useTheme();

  const subtitle =
    preference === 'system'
      ? `Matches device (${resolvedTheme === 'dark' ? 'Dark' : 'Light'})`
      : resolvedTheme === 'dark'
        ? 'Dark theme'
        : 'Light theme';

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Appearance"
        subtitle="Theme and display"
        onBack={() => router.back()}
        backLabel="Back to settings"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        <SectionCard
          title="Theme"
          subtitle={subtitle}
          icon={<Palette size={18} color={palette.primary} />}
        >
          <SegmentedControl
            accessibilityLabel="App theme"
            value={preference}
            onChange={setPreference}
            options={THEME_OPTIONS.map(({ value, label, Icon }) => ({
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
      </ScrollView>
    </SafeAreaView>
  );
}
