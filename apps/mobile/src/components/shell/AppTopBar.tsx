import { User, Users } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { getWorkspaceModeMeta, type WorkspaceMode } from './workspaceMode';

export interface AppTopBarProps {
  moduleTitle: string;
  mode: WorkspaceMode;
  spaceName?: string;
  onOpenMenu: () => void;
  rightSlot?: React.ReactNode;
}

function HamburgerIcon() {
  return (
    <View className="w-5 items-start justify-center gap-[4px]">
      <View className="h-[2px] w-5 rounded-full bg-foreground" />
      <View className="h-[2px] w-3.5 rounded-full bg-foreground" />
      <View className="h-[2px] w-2.5 rounded-full bg-foreground" />
    </View>
  );
}

export function AppTopBar({
  moduleTitle,
  mode,
  spaceName,
  onOpenMenu,
  rightSlot,
}: AppTopBarProps) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const modeMeta = getWorkspaceModeMeta(mode, spaceName);

  const modeIconColor =
    modeMeta.tone === 'primary'
      ? palette.primary
      : modeMeta.tone === 'warning'
        ? palette.warning
        : palette.mutedForeground;
  const modeTextClass =
    modeMeta.tone === 'primary'
      ? 'text-primary'
      : modeMeta.tone === 'warning'
        ? 'text-warning'
        : 'text-muted-foreground';

  return (
    <View
      style={{ paddingTop: insets.top }}
      className="border-b border-border bg-card"
    >
      <View className="min-h-[56px] flex-row items-center justify-between gap-2 px-3 py-1.5">
        <View className="flex-1 flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
            onPress={onOpenMenu}
            className="h-12 w-12 items-center justify-center rounded-xl active:opacity-80"
          >
            <HamburgerIcon />
          </Pressable>

          <View className="flex-1 gap-0.5">
            <Text variant="heading" numberOfLines={1}>
              {moduleTitle}
            </Text>
            <View className="flex-row items-center gap-1">
              {modeMeta.isShared ? (
                <Users size={12} color={modeIconColor} />
              ) : (
                <User size={12} color={modeIconColor} />
              )}
              <Text
                className={cn('text-[12px] font-medium', modeTextClass)}
                numberOfLines={1}
              >
                {modeMeta.label}
              </Text>
            </View>
          </View>
        </View>

        {rightSlot ? <View className="flex-row items-center">{rightSlot}</View> : null}
      </View>
    </View>
  );
}
