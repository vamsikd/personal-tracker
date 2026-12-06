import { cva, type VariantProps } from 'class-variance-authority';
import React from 'react';
import { Pressable, type PressableProps } from 'react-native';

import { cn } from '@/core/utils';

import { Text } from './Text';

const buttonVariants = cva(
  'min-h-[48px] min-w-[48px] flex-row items-center justify-center gap-2 rounded-xl px-4 py-3 active:opacity-80',
  {
    variants: {
      variant: {
        primary: 'bg-primary',
        secondary: 'bg-secondary border border-border',
        outline: 'bg-transparent border border-border',
        destructive: 'bg-destructive',
        ghost: 'bg-transparent',
      },
    },
    defaultVariants: {
      variant: 'primary',
    },
  },
);

const buttonTextVariants = cva('text-[15px] font-medium', {
  variants: {
    variant: {
      primary: 'text-primary-foreground',
      secondary: 'text-secondary-foreground',
      outline: 'text-foreground',
      destructive: 'text-destructive-foreground',
      ghost: 'text-primary',
    },
  },
  defaultVariants: {
    variant: 'primary',
  },
});

export interface ButtonProps
  extends Omit<PressableProps, 'children'>,
    VariantProps<typeof buttonVariants> {
  label: string;
  textClassName?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export function Button({
  label,
  variant,
  disabled,
  className,
  textClassName,
  leftIcon,
  rightIcon,
  ...props
}: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      className={cn(buttonVariants({ variant }), disabled && 'opacity-50', className)}
      {...props}
    >
      {leftIcon}
      <Text className={cn(buttonTextVariants({ variant }), textClassName)}>{label}</Text>
      {rightIcon}
    </Pressable>
  );
}
