import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { AmountText, Separator, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';

import type { AllocationBucketReportItem } from '../domain';

import { CategoryBadge } from './categoryVisuals';

export interface AllocationBucketPickerFieldProps {
  label: string;
  items: readonly AllocationBucketReportItem[];
  selectedBucketId: string | null;
  excludeBucketId?: string | null;
  open: boolean;
  onToggleOpen: () => void;
  onSelect: (bucketId: string) => void;
  placeholder?: string;
}

export function AllocationBucketPickerField({
  label,
  items,
  selectedBucketId,
  excludeBucketId = null,
  open,
  onToggleOpen,
  onSelect,
  placeholder = 'Select bucket',
}: AllocationBucketPickerFieldProps) {
  const { palette } = useTheme();
  const options = excludeBucketId
    ? items.filter((item) => item.bucket.id !== excludeBucketId)
    : items;
  const selectedItem = selectedBucketId
    ? (items.find((item) => item.bucket.id === selectedBucketId) ?? null)
    : null;

  return (
    <View className="gap-1.5">
      <Text variant="caption" className="font-medium">
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Select ${label}`}
        onPress={onToggleOpen}
        className="min-h-[48px] flex-row items-center justify-between gap-2 rounded-xl border border-input bg-muted px-3 py-2 active:opacity-80"
      >
        <View className="flex-1 flex-row items-center gap-2">
          {selectedItem ? (
            <>
              <CategoryBadge
                icon={selectedItem.bucket.icon}
                colorToken={selectedItem.bucket.colorToken}
                size="sm"
              />
              <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                {selectedItem.bucket.name}
              </Text>
              <AmountText
                paise={selectedItem.closingPaise}
                round
                size="sm"
                sign="auto"
                tone={selectedItem.closingPaise < 0 ? 'destructive' : 'muted'}
              />
            </>
          ) : (
            <Text variant="body" numberOfLines={1} className="flex-1 text-muted-foreground">
              {placeholder}
            </Text>
          )}
        </View>
        {open ? (
          <ChevronUp size={18} color={palette.mutedForeground} />
        ) : (
          <ChevronDown size={18} color={palette.mutedForeground} />
        )}
      </Pressable>

      {open ? (
        <View className="overflow-hidden rounded-xl border border-border bg-background">
          {options.length === 0 ? (
            <View className="px-3 py-3">
              <Text variant="caption">No other buckets available.</Text>
            </View>
          ) : (
            options.map((item, idx) => {
              const isSelected = item.bucket.id === selectedBucketId;
              return (
                <React.Fragment key={item.bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Choose ${item.bucket.name}`}
                    onPress={() => onSelect(item.bucket.id)}
                    className="min-h-[48px] flex-row items-center justify-between gap-2 px-3 py-2 active:opacity-75"
                  >
                    <View className="flex-1 flex-row items-center gap-2">
                      <CategoryBadge
                        icon={item.bucket.icon}
                        colorToken={item.bucket.colorToken}
                        size="sm"
                      />
                      <Text variant="body" numberOfLines={1} className="flex-1">
                        {item.bucket.name}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-2">
                      <AmountText
                        paise={item.closingPaise}
                        round
                        size="sm"
                        sign="auto"
                        tone={item.closingPaise < 0 ? 'destructive' : 'muted'}
                      />
                      {isSelected ? <Check size={15} color={palette.primary} /> : null}
                    </View>
                  </Pressable>
                </React.Fragment>
              );
            })
          )}
        </View>
      ) : null}
    </View>
  );
}
