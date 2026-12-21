import React from 'react';
import { View } from 'react-native';

import { AmountText, Card, Separator, Text } from '@/components/ui';

import type { AllocationEntry } from '../domain';

export interface CloseMonthActionsPreviewCardProps {
  monthShortLabel: string;
  entries: readonly AllocationEntry[];
  obsoleteCount: number;
  bucketNameById: ReadonlyMap<string, string>;
}

function formatEntryPreviewLabel(
  entry: AllocationEntry,
  bucketNameById: ReadonlyMap<string, string>,
): { title: string; subtitle: string } {
  const bucketName = bucketNameById.get(entry.bucketId) ?? entry.bucketId;
  switch (entry.entryKind) {
    case 'monthly_closing':
      return {
        title: bucketName,
        subtitle: 'Monthly Closing (Allocated − Used)',
      };
    case 'closing_sweep_out':
      return {
        title: `${bucketName} → ${entry.counterpartyBucketName ?? 'Buffer'}`,
        subtitle: 'Closing sweep (resets bucket to ₹0)',
      };
    case 'closing_sweep_in':
      return {
        title: `${bucketName} ← ${entry.counterpartyBucketName ?? 'Bucket'}`,
        subtitle: 'Sweep received',
      };
    case 'savings_sweep':
      return {
        title: bucketName,
        subtitle: 'Current Month Savings sweep',
      };
    default:
      return {
        title: bucketName,
        subtitle: entry.note ?? entry.entryKind,
      };
  }
}

export function CloseMonthActionsPreviewCard({
  monthShortLabel,
  entries,
  obsoleteCount,
  bucketNameById,
}: CloseMonthActionsPreviewCardProps) {
  if (entries.length === 0 && obsoleteCount === 0) {
    return null;
  }

  return (
    <Card className="gap-2 bg-muted/60 px-3 py-2.5">
      <Text variant="caption" className="font-semibold uppercase tracking-wide">
        {`${monthShortLabel} Ledger Closing Entries`}
      </Text>

      {entries.length > 0 ? (
        <View className="gap-1.5">
          {entries.map((entry, idx) => {
            const { title, subtitle } = formatEntryPreviewLabel(entry, bucketNameById);
            const isPositive = entry.amountPaise > 0;
            return (
              <React.Fragment key={entry.id}>
                {idx > 0 ? <Separator /> : null}
                <View className="flex-row items-center justify-between gap-2 py-0.5">
                  <View className="flex-1 gap-0.5">
                    <Text variant="body" numberOfLines={1} className="text-[14px] font-medium">
                      {title}
                    </Text>
                    <Text variant="caption" numberOfLines={1} className="text-[11px] leading-4">
                      {subtitle}
                    </Text>
                  </View>
                  <AmountText
                    paise={Math.abs(entry.amountPaise)}
                    round
                    size="sm"
                    sign={isPositive ? 'plus' : 'minus'}
                    tone={isPositive ? 'income' : 'destructive'}
                  />
                </View>
              </React.Fragment>
            );
          })}
        </View>
      ) : (
        <Text variant="caption">No new closing entries needed.</Text>
      )}

      {obsoleteCount > 0 ? (
        <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
          {`${obsoleteCount} previous closing ${obsoleteCount === 1 ? 'entry' : 'entries'} will be cleaned up automatically on re-close.`}
        </Text>
      ) : null}
    </Card>
  );
}
