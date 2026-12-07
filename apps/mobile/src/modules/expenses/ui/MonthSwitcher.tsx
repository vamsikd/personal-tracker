import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/core/theme';

import { type MonthWindow, shiftMonthWindow } from '../domain';

export interface MonthSwitcherProps {
  value: MonthWindow;
  onChange: (next: MonthWindow) => void;
  onResetCurrent?: () => void;
  isCurrentMonth?: boolean;
}

export function MonthSwitcher({
  value,
  onChange,
  onResetCurrent,
  isCurrentMonth = true,
}: MonthSwitcherProps) {
  const { palette } = useTheme();

  return (
    <View className="flex-row items-center gap-1.5">
      <View className="flex-row items-center rounded-xl border border-border bg-card">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          onPress={() => onChange(shiftMonthWindow(value, -1))}
          className="h-9 w-9 items-center justify-center rounded-l-xl active:opacity-70"
        >
          <ChevronLeft size={16} color={palette.foreground} />
        </Pressable>

        <View className="flex-row items-center gap-1.5 px-2">
          <Calendar size={13} color={palette.primary} />
          <Text variant="caption" className="font-semibold text-foreground">
            {value.fullLabel}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          onPress={() => onChange(shiftMonthWindow(value, 1))}
          className="h-9 w-9 items-center justify-center rounded-r-xl active:opacity-70"
        >
          <ChevronRight size={16} color={palette.foreground} />
        </Pressable>
      </View>

      {!isCurrentMonth && onResetCurrent ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Jump to current month"
          onPress={onResetCurrent}
          className="h-9 items-center justify-center rounded-xl border border-primary-soft-border bg-primary-soft px-2.5 active:opacity-80"
        >
          <Text variant="caption" className="font-medium text-primary">
            Today
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
