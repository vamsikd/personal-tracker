import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  renderIcon?: (selected: boolean) => React.ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  disabled,
  className,
}: SegmentedControlProps<T>) {
  const { resolvedTheme } = useTheme();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'flex-row rounded-full border border-border bg-background p-1',
        disabled && 'opacity-50',
        className,
      )}
    >
      {options.map((opt) => {
        const selected = value === opt.value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
            disabled={disabled}
            onPress={() => onChange(opt.value)}
            className={cn(
              'min-h-[40px] flex-1 flex-row items-center justify-center gap-1.5 rounded-full border px-3 py-1.5',
              selected
                ? 'border-primary-soft-border bg-primary-soft'
                : 'border-transparent bg-transparent',
            )}
          >
            {opt.renderIcon ? opt.renderIcon(selected) : null}
            <Text
              className={cn(
                'text-[13px] font-medium',
                selected
                  ? resolvedTheme === 'dark'
                    ? 'text-foreground'
                    : 'text-primary'
                  : 'text-muted-foreground',
              )}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
