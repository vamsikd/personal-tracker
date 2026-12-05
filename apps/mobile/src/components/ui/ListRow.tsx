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
    <View className={cn('min-h-[48px] flex-row items-center gap-3', className)}>
      {icon ? (
        iconContainer ? (
          <View className="h-9 w-9 items-center justify-center rounded-full bg-muted">{icon}</View>
        ) : (
          icon
        )
      ) : null}
      <View className="flex-1 gap-0.5">
        <Text variant="body" className="font-medium" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {children}
      </View>
      {rightSlot}
      {showChevron ? <ChevronRight size={18} color={palette.mutedForeground} /> : null}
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
