import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface TabBarOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface TabBarProps<T extends string> {
  options: readonly TabBarOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  className?: string;
}

/**
 * Standard app-wide underline section tabs (no pills, boxes, or icons).
 * Matches the bottom navigation bar's `tabActive` / `tabInactive` palette tokens.
 */
export function TabBar<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  className,
}: TabBarProps<T>) {
  const { palette } = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cn('flex-row border-b border-border bg-background', className)}
    >
      {options.map((opt) => {
        const selected = value === opt.value;
        const displayLabel =
          typeof opt.count === 'number' && opt.count > 0
            ? `${opt.label} (${opt.count})`
            : opt.label;

        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(opt.value)}
            className="min-h-[48px] flex-1 items-center justify-center px-3 active:opacity-80"
          >
            <Text
              numberOfLines={1}
              style={{ color: selected ? palette.tabActive : palette.tabInactive }}
              className={cn('text-[14px]', selected ? 'font-semibold' : 'font-medium')}
            >
              {displayLabel}
            </Text>
            <View
              style={{
                backgroundColor: selected ? palette.tabActive : 'transparent',
              }}
              className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full"
            />
          </Pressable>
        );
      })}
    </View>
  );
}
