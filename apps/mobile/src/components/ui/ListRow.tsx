import { ChevronRight } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconContainer?: boolean;
  rightSlot?: React.ReactNode;
  showChevron?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  className?: string;
  children?: React.ReactNode;
}

export function ListRow({
  title,
  subtitle,
  icon,
  iconContainer = false,
  rightSlot,
  showChevron = false,
  onPress,
  accessibilityLabel,
  className,
  children,
}: ListRowProps) {
  const { palette } = useTheme();

  const content = (
    <View className={cn('min-h-[44px] flex-row items-center gap-2.5 py-1', className)}>
      {icon ? (
        iconContainer ? (
          <View className="h-8 w-8 items-center justify-center rounded-full bg-muted">{icon}</View>
        ) : (
          icon
        )
      ) : null}
      <View className="flex-1 gap-0.5">
        <Text className="text-[14px] font-medium leading-5 text-foreground" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-[12px] leading-4 text-muted-foreground" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {children}
      </View>
      {rightSlot}
      {showChevron ? <ChevronRight size={16} color={palette.mutedForeground} /> : null}
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      className="active:opacity-80"
    >
      {content}
    </Pressable>
  );
}
