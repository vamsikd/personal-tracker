import { cva, type VariantProps } from 'class-variance-authority';
import React from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { cn } from '@/core/utils';

const textVariants = cva('text-foreground', {
  variants: {
    variant: {
      display: 'text-[30px] leading-9 font-semibold tracking-tight',
      title: 'text-[22px] leading-7 font-semibold',
      heading: 'text-[17px] leading-6 font-medium',
      body: 'text-[15px] leading-6 font-normal',
      caption: 'text-[13px] leading-5 font-normal text-muted-foreground',
    },
  },
  defaultVariants: {
    variant: 'body',
  },
});

export interface TextProps extends RNTextProps, VariantProps<typeof textVariants> {
  tabular?: boolean;
}

export function Text({ className, variant, tabular, style, ...props }: TextProps) {
  return (
    <RNText
      className={cn(textVariants({ variant }), className)}
      style={[tabular ? { fontVariant: ['tabular-nums'] } : undefined, style]}
      {...props}
    />
  );
}
