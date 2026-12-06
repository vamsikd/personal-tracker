import React from 'react';
import { View } from 'react-native';

import { cn } from '@/core/utils';

import { Card } from './Card';
import { Text } from './Text';

export interface GroupedSectionProps {
  title: string;
  className?: string;
  cardClassName?: string;
  children: React.ReactNode;
}

export function GroupedSection({
  title,
  className,
  cardClassName,
  children,
}: GroupedSectionProps) {
  return (
    <View className={cn('gap-1', className)}>
      <Text className="px-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {title}
      </Text>
      <Card className={cn('gap-1 px-3 py-1.5', cardClassName)}>{children}</Card>
    </View>
  );
}
