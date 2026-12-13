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
  variant?: 'pill' | 'tiles';
  columns?: number;
  accessibilityLabel?: string;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  variant = 'pill',
  columns,
  accessibilityLabel,
  disabled,
  className,
}: SegmentedControlProps<T>) {
  const { resolvedTheme } = useTheme();

  if (variant === 'tiles') {
    const renderTile = (opt: SegmentedOption<T>) => {
      const selected = value === opt.value;
      return (
        <Pressable
          key={opt.value}
          accessibilityRole="radio"
          accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
          disabled={disabled}
          onPress={() => onChange(opt.value)}
          className={cn(
            'min-h-[54px] flex-1 items-center justify-center gap-1 rounded-xl border px-1.5 py-2 active:opacity-80',
            selected
              ? 'border-primary-soft-border bg-primary-soft'
              : 'border-border bg-background',
          )}
        >
          {opt.renderIcon ? opt.renderIcon(selected) : null}
          <Text
            numberOfLines={1}
            className={cn(
              'text-[12px] font-medium',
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
    };

    if (columns && columns > 0) {
      const rows: SegmentedOption<T>[][] = [];
      for (let i = 0; i < options.length; i += columns) {
        rows.push(options.slice(i, i + columns));
      }
      return (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={accessibilityLabel}
          className={cn('gap-2', disabled && 'opacity-50', className)}
        >
          {rows.map((row, rowIdx) => (
            <View key={rowIdx} className="flex-row gap-2">
              {row.map(renderTile)}
              {row.length < columns
                ? Array.from({ length: columns - row.length }).map((_, spacerIdx) => (
                    <View key={`spacer-${spacerIdx}`} className="flex-1" />
                  ))
                : null}
            </View>
          ))}
        </View>
      );
    }

    return (
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={accessibilityLabel}
        className={cn('flex-row gap-2', disabled && 'opacity-50', className)}
      >
        {options.map(renderTile)}
      </View>
    );
  }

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
              'min-h-[40px] flex-1 flex-row items-center justify-center gap-1.5 rounded-full border px-2 py-1.5',
              selected
                ? 'border-primary-soft-border bg-primary-soft'
                : 'border-transparent bg-transparent',
            )}
          >
            {opt.renderIcon ? opt.renderIcon(selected) : null}
            <Text
              numberOfLines={1}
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
