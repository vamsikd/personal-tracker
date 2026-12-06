import React from 'react';
import { View } from 'react-native';

import { cn } from '@/core/utils';

import { Badge } from './Badge';
import { Card } from './Card';
import { InfoTip } from './InfoTip';
import { Text } from './Text';

export interface SectionCardProps {
  title: string;
  subtitle?: string;
  infoTip?: string;
  icon?: React.ReactNode;
  count?: number;
  rightSlot?: React.ReactNode;
  compact?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export function SectionCard({
  title,
  subtitle,
  infoTip,
  icon,
  count,
  rightSlot,
  compact = false,
  className,
  children,
}: SectionCardProps) {
  return (
    <Card className={cn(compact ? 'gap-2 px-3 py-2.5' : 'gap-2.5 p-3.5', className)}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center gap-1.5">
            {icon}
            <Text className="text-[15px] font-semibold leading-5 text-foreground">{title}</Text>
            {infoTip ? <InfoTip title={title} message={infoTip} /> : null}
          </View>
          {subtitle ? (
            <Text className="text-[12px] leading-4 text-muted-foreground">{subtitle}</Text>
          ) : null}
        </View>
        {rightSlot ?? (typeof count === 'number' ? <Badge label={String(count)} /> : null)}
      </View>
      {children}
    </Card>
  );
}
