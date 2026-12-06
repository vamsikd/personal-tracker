import type { Tabs } from 'expo-router';
import React, { type ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/core/theme';

export interface ModuleTabIconProps {
  focused: boolean;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
}

export function ModuleTabIcon({ focused, Icon }: ModuleTabIconProps) {
  const { palette } = useTheme();

  return (
    <Icon
      size={22}
      color={focused ? palette.tabActive : palette.tabInactive}
      strokeWidth={focused ? 2.2 : 1.75}
    />
  );
}

export function useModuleTabScreenOptions(): ComponentProps<typeof Tabs>['screenOptions'] {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();

  return {
    headerShown: false,
    animation: 'shift',
    sceneStyle: { backgroundColor: palette.background },
    tabBarActiveTintColor: palette.tabActive,
    tabBarInactiveTintColor: palette.tabInactive,
    tabBarStyle: {
      backgroundColor: palette.card,
      borderTopColor: palette.border,
      borderTopWidth: 1,
      height: 60 + insets.bottom,
      paddingBottom: Math.max(insets.bottom, 8),
      paddingTop: 6,
    },
    tabBarItemStyle: {
      minHeight: 48,
    },
    tabBarLabelStyle: {
      fontSize: 12,
      fontWeight: '500',
    },
  };
}
