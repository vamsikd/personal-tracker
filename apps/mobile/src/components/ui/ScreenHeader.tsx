import { ArrowLeft } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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

/**
 * Compact top header matching `AppTopBar` geometry, typography (`heading` + 12px subtitle),
 * and `bg-card` surface seamlessly extending behind the status bar.
 */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  backLabel = 'Go back',
  rightSlot,
  bordered = false,
  className,
}: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();

  return (
    <View
      style={{ paddingTop: insets.top }}
      className={cn('bg-card', bordered && 'border-b border-border', className)}
    >
      <View className="min-h-[56px] flex-row items-center justify-between gap-2 px-3 py-1.5">
        <View className="flex-1 flex-row items-center gap-2">
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              onPress={onBack}
              className="h-12 w-12 items-center justify-center rounded-xl active:opacity-80"
            >
              <ArrowLeft size={20} color={palette.foreground} />
            </Pressable>
          ) : null}
          <View className="flex-1 gap-0.5">
            <Text variant="heading" numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text className="text-[12px] text-muted-foreground" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {rightSlot ? <View className="flex-row items-center">{rightSlot}</View> : null}
      </View>
    </View>
  );
}
