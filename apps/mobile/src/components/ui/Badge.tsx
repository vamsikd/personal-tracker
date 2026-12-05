import { cva, type VariantProps } from 'class-variance-authority';
import React from 'react';
import { View, type ViewProps } from 'react-native';

import { cn } from '@/core/utils';

import { Text } from './Text';

const badgeVariants = cva('self-start rounded-full px-3 py-1', {
  variants: {
    variant: {
      default: 'bg-muted',
      primary: 'bg-primary',
      success: 'bg-success',
      destructive: 'bg-destructive',
      warning: 'bg-warning',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

const badgeTextVariants = cva('text-[12px] font-medium', {
  variants: {
    variant: {
      default: 'text-foreground',
      primary: 'text-primary-foreground',
      success: 'text-success-foreground',
      destructive: 'text-destructive-foreground',
      warning: 'text-warning-foreground',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

export interface BadgeProps extends ViewProps, VariantProps<typeof badgeVariants> {
  label: string;
}

export function Badge({ label, variant, className, ...props }: BadgeProps) {
  return (
    <View className={cn(badgeVariants({ variant }), className)} {...props}>
      <Text className={badgeTextVariants({ variant })}>{label}</Text>
    </View>
  );
}
