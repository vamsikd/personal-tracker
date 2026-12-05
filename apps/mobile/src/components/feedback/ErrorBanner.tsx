import { AlertTriangle, WifiOff } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

export interface ErrorBannerProps {
  message: string;
  variant?: 'error' | 'offline';
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorBanner({
  message,
  variant = 'error',
  onRetry,
  retryLabel = 'Retry',
}: ErrorBannerProps) {
  const { palette } = useTheme();
  const isOffline = variant === 'offline';

  return (
    <View
      accessibilityRole="alert"
      className={cn(
        'flex-row items-center gap-3 rounded-xl border p-3',
        isOffline
          ? 'border-warning bg-card'
          : 'border-destructive bg-card',
      )}
    >
      <View className="shrink-0">
        {isOffline ? (
          <WifiOff size={20} color={palette.warning} />
        ) : (
          <AlertTriangle size={20} color={palette.destructive} />
        )}
      </View>
      <Text variant="caption" className="flex-1 text-foreground">
        {message}
      </Text>
      {onRetry ? (
        <Button
          label={retryLabel}
          variant="outline"
          onPress={onRetry}
          className="px-3 py-2"
        />
      ) : null}
    </View>
  );
}
