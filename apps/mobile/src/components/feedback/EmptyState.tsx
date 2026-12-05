import React from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <Card className="items-center gap-3 py-8">
      {icon ? (
        <View className="h-12 w-12 items-center justify-center rounded-full bg-muted">{icon}</View>
      ) : null}
      <Text variant="heading" className="text-center">
        {title}
      </Text>
      <Text variant="caption" className="max-w-[280px] text-center">
        {description}
      </Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} className="mt-2 min-w-[160px]" />
      ) : null}
    </Card>
  );
}
