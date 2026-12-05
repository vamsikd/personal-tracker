import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  rightSlot?: React.ReactNode;
  bordered?: boolean;
  className?: string;
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Go back',
  rightSlot,
  bordered = false,
  className,
}: ScreenHeaderProps) {
  const { palette } = useTheme();

  return (
    <View
      className={cn(
        'flex-row items-center justify-between gap-3',
        bordered && 'border-b border-border px-4 py-3',
        className,
      )}
    >
      <View className="flex-1 flex-row items-center gap-3">
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            onPress={onBack}
            className="h-12 w-12 items-center justify-center rounded-xl bg-muted active:opacity-80"
          >
            <ArrowLeft size={20} color={palette.foreground} />
          </Pressable>
        ) : null}
        <View className="flex-1 gap-0.5">
          <Text variant="title">{title}</Text>
          {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
        </View>
      </View>
      {rightSlot}
    </View>
  );
}
