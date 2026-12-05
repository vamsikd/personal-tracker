import React from 'react';
import { View, type ViewProps } from 'react-native';

import { cn } from '@/core/utils';

export function Card({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn('rounded-xl border border-border bg-card p-4', className)}
      {...props}
    />
  );
}
