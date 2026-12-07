import { Plus } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/core/theme';

export interface FloatingActionButtonProps {
  onPress: () => void;
  accessibilityLabel: string;
  icon?: React.ReactNode;
  /** Add bottom safe-area inset for standalone stack screens without a bottom tab bar. */
  respectSafeArea?: boolean;
}

/**
 * Standard app-wide bottom-center circular primary FAB (`56×56`) for every
 * page-level "+ Add" action (Home, Transactions, Categories, Payment Sources, Aliases).
 */
export function FloatingActionButton({
  onPress,
  accessibilityLabel,
  icon,
  respectSafeArea = false,
}: FloatingActionButtonProps) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomOffset = 20 + (respectSafeArea ? insets.bottom : 0);

  return (
    <View
      style={{ bottom: bottomOffset, left: 0, right: 0 }}
      className="absolute items-center"
      pointerEvents="box-none"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={{ width: 56, height: 56, borderRadius: 28, elevation: 5 }}
        className="items-center justify-center bg-primary shadow-md active:opacity-85"
      >
        {icon ?? <Plus size={24} color={palette.primaryForeground} strokeWidth={2.5} />}
      </Pressable>
    </View>
  );
}
