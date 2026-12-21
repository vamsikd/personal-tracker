import { ArrowRight } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { AmountText, Card, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';

import type { CategoryColorToken, CategoryIconKey } from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface AllocationBalancePreviewRow {
  id: string;
  bucketName: string;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  beforePaise: number;
  afterPaise: number;
}

export interface AllocationBalancePreviewCardProps {
  rows: readonly AllocationBalancePreviewRow[];
}

export function AllocationBalancePreviewCard({ rows }: AllocationBalancePreviewCardProps) {
  const { palette } = useTheme();

  if (rows.length === 0) {
    return null;
  }

  return (
    <Card className="gap-2 bg-muted/60 px-3 py-2.5">
      <Text variant="caption" className="font-semibold uppercase tracking-wide">
        Balance Preview
      </Text>
      <View className="gap-2">
        {rows.map((row, idx) => (
          <React.Fragment key={row.id}>
            {idx > 0 ? <Separator /> : null}
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1 flex-row items-center gap-2">
                <CategoryBadge icon={row.icon} colorToken={row.colorToken} size="sm" />
                <Text variant="body" numberOfLines={1} className="flex-1 text-[14px] font-medium">
                  {row.bucketName}
                </Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <AmountText
                  paise={row.beforePaise}
                  round
                  size="sm"
                  sign="auto"
                  tone={row.beforePaise < 0 ? 'destructive' : 'muted'}
                />
                <ArrowRight size={13} color={palette.mutedForeground} />
                <AmountText
                  paise={row.afterPaise}
                  round
                  size="sm"
                  sign="auto"
                  tone={
                    row.afterPaise < 0
                      ? 'destructive'
                      : row.afterPaise > row.beforePaise
                        ? 'income'
                        : 'default'
                  }
                />
              </View>
            </View>
          </React.Fragment>
        ))}
      </View>
    </Card>
  );
}
