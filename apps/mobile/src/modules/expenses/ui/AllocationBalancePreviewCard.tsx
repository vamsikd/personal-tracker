import React from 'react';
import { View } from 'react-native';

import { AmountText, Card, Separator, Text } from '@/components/ui';
import { formatDisplayDateTime, formatPaise } from '@/core/utils';

import type { CategoryColorToken, CategoryIconKey } from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface AllocationBalancePreviewRow {
  id: string;
  bucketName: string;
  icon: CategoryIconKey;
  colorToken: CategoryColorToken;
  deltaPaise: number;
  beforePaise: number;
  afterPaise: number;
}

export interface AllocationBalancePreviewCardProps {
  rows: readonly AllocationBalancePreviewRow[];
  entryDate?: string;
  entryAt?: string | null;
}

export function AllocationBalancePreviewCard({
  rows,
  entryDate,
  entryAt,
}: AllocationBalancePreviewCardProps) {
  if (rows.length === 0) {
    return null;
  }

  const timestampLabel = entryDate ? formatDisplayDateTime(entryDate, entryAt) : null;

  return (
    <Card className="gap-2 bg-muted/60 px-3 py-2.5">
      <Text variant="caption" className="font-semibold uppercase tracking-wide">
        Balance Preview
      </Text>
      <View className="gap-2">
        {rows.map((row, idx) => {
          const isPositiveDelta = row.deltaPaise > 0;
          const isNegativeDelta = row.deltaPaise < 0;
          const afterClass =
            row.afterPaise < 0
              ? 'text-destructive'
              : row.afterPaise > row.beforePaise
                ? 'text-success'
                : 'text-foreground';

          return (
            <React.Fragment key={row.id}>
              {idx > 0 ? <Separator /> : null}
              <View className="gap-0.5">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1 flex-row items-center gap-2">
                    <CategoryBadge icon={row.icon} colorToken={row.colorToken} size="sm" />
                    <Text
                      variant="body"
                      numberOfLines={1}
                      className="flex-1 text-[14px] font-medium"
                    >
                      {row.bucketName}
                    </Text>
                  </View>
                  <AmountText
                    paise={Math.abs(row.deltaPaise)}
                    round
                    size="sm"
                    sign={isPositiveDelta ? 'plus' : isNegativeDelta ? 'minus' : 'none'}
                    tone={isPositiveDelta ? 'income' : isNegativeDelta ? 'destructive' : 'muted'}
                  />
                </View>

                <View className="flex-row items-center justify-between gap-2 pl-9">
                  <Text variant="caption" tabular numberOfLines={1} className="shrink">
                    {timestampLabel ?? ''}
                  </Text>
                  <Text variant="caption" tabular numberOfLines={1}>
                    {`${formatPaise(row.beforePaise, { round: true })} → `}
                    <Text variant="caption" tabular className={`font-semibold ${afterClass}`}>
                      {formatPaise(row.afterPaise, { round: true })}
                    </Text>
                  </Text>
                </View>
              </View>
            </React.Fragment>
          );
        })}
      </View>
    </Card>
  );
}
