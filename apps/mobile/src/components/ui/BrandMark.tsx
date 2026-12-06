import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_STYLES: Record<
  NonNullable<BrandMarkProps['size']>,
  { box: string; text: string }
> = {
  sm: { box: 'h-8 w-8 rounded-lg', text: 'text-[13px]' },
  md: { box: 'h-10 w-10 rounded-xl', text: 'text-[15px]' },
  lg: { box: 'h-14 w-14 rounded-2xl', text: 'text-[22px]' },
};

export function BrandMark({ size = 'sm', className }: BrandMarkProps) {
  const { resolvedTheme } = useTheme();
  const sizing = SIZE_STYLES[size];

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="PT Personal Tracker"
      className={cn(
        'items-center justify-center border border-primary-soft-border bg-primary-soft',
        sizing.box,
        className,
      )}
    >
      <Text
        className={cn(
          'font-semibold tracking-tight',
          sizing.text,
          resolvedTheme === 'dark' ? 'text-foreground' : 'text-primary',
        )}
      >
        PT
      </Text>
    </View>
  );
}
