import React from 'react';
import { View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface AvatarProps {
  name?: string | null;
  email?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, { box: string; text: string }> = {
  sm: { box: 'h-9 w-9', text: 'text-[14px]' },
  md: { box: 'h-10 w-10', text: 'text-[16px]' },
  lg: { box: 'h-12 w-12', text: 'text-[18px]' },
};

function getInitial(name?: string | null, email?: string | null): string {
  const source = (name ?? '').trim() || (email ?? '').trim();
  const match = source.match(/[A-Za-z0-9]/);
  return (match?.[0] ?? '?').toUpperCase();
}

export function Avatar({ name, email, size = 'md', className }: AvatarProps) {
  const { resolvedTheme } = useTheme();
  const initial = getInitial(name, email);
  const sizing = SIZE_CLASSES[size];

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${name ?? email ?? 'User'} avatar`}
      className={cn(
        'items-center justify-center rounded-full border border-primary-soft-border bg-primary-soft',
        sizing.box,
        className,
      )}
    >
      <Text
        className={cn(
          'font-semibold',
          sizing.text,
          resolvedTheme === 'dark' ? 'text-foreground' : 'text-primary',
        )}
      >
        {initial}
      </Text>
    </View>
  );
}
