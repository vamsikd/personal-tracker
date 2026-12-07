import { cva, type VariantProps } from 'class-variance-authority';
import React from 'react';
import { ActivityIndicator, Pressable, type PressableProps } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

const buttonVariants = cva(
  'flex-row items-center justify-center rounded-xl active:opacity-80',
  {
    variants: {
      variant: {
        primary: 'bg-primary',
        secondary: 'bg-secondary border border-border',
        outline: 'bg-transparent border border-border',
        destructive: 'bg-destructive',
        ghost: 'bg-transparent',
      },
      size: {
        md: 'min-h-[48px] min-w-[48px] gap-2 px-4 py-3',
        sm: 'min-h-[36px] gap-1.5 rounded-lg px-3 py-1.5',
        xs: 'min-h-[30px] gap-1 rounded-lg px-2.5 py-1',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

const buttonTextVariants = cva('font-medium', {
  variants: {
    variant: {
      primary: 'text-primary-foreground',
      secondary: 'text-secondary-foreground',
      outline: 'text-foreground',
      destructive: 'text-destructive-foreground',
      ghost: 'text-primary',
    },
    size: {
      md: 'text-[15px]',
      sm: 'text-[13px]',
      xs: 'text-[12px]',
    },
  },
  defaultVariants: {
    variant: 'primary',
    size: 'md',
  },
});

export interface ButtonProps
  extends Omit<PressableProps, 'children'>,
    VariantProps<typeof buttonVariants> {
  label: string;
  loading?: boolean;
  textClassName?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export function Button({
  label,
  variant,
  size,
  disabled,
  loading = false,
  className,
  textClassName,
  leftIcon,
  rightIcon,
  ...props
}: ButtonProps) {
  const { palette } = useTheme();
  const isDisabled = Boolean(disabled) || loading;
  const spinnerColor =
    variant === 'secondary' || variant === 'outline'
      ? palette.foreground
      : variant === 'ghost'
        ? palette.primary
        : variant === 'destructive'
          ? palette.destructiveForeground
          : palette.primaryForeground;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={size === 'xs' ? 8 : size === 'sm' ? 6 : undefined}
      className={cn(
        buttonVariants({ variant, size }),
        loading ? 'opacity-90' : disabled && 'opacity-50',
        className,
      )}
      {...props}
    >
      {loading ? <ActivityIndicator size="small" color={spinnerColor} /> : leftIcon}
      <Text className={cn(buttonTextVariants({ variant, size }), textClassName)}>{label}</Text>
      {!loading ? rightIcon : null}
    </Pressable>
  );
}
