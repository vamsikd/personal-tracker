import React from 'react';
import { View } from 'react-native';

import { BottomSheet, Button, SegmentedControl, Text } from '@/components/ui';

import type { BucketLedgerScope } from '../domain';

export type AllocationLedgerTypeFilter = 'all' | 'transfers' | 'closings';

export interface AllocationLedgerFilterSheetProps {
  visible: boolean;
  scope: BucketLedgerScope;
  typeFilter: AllocationLedgerTypeFilter;
  onChangeScope: (scope: BucketLedgerScope) => void;
  onChangeTypeFilter: (filter: AllocationLedgerTypeFilter) => void;
  onReset: () => void;
  onClose: () => void;
}

export function AllocationLedgerFilterSheet({
  visible,
  scope,
  typeFilter,
  onChangeScope,
  onChangeTypeFilter,
  onReset,
  onClose,
}: AllocationLedgerFilterSheetProps) {
  const hasActiveFilters = scope !== 'month' || typeFilter !== 'all';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Filter Ledger"
      footer={
        <View className="flex-row gap-2.5">
          {hasActiveFilters ? (
            <Button label="Reset" variant="secondary" onPress={onReset} className="flex-1" />
          ) : null}
          <Button label="Done" variant="primary" onPress={onClose} className="flex-1" />
        </View>
      }
    >
      <View className="gap-4">
        <View className="gap-1.5">
          <Text variant="caption" className="font-medium">
            Period
          </Text>
          <SegmentedControl<BucketLedgerScope>
            accessibilityLabel="Ledger period scope"
            value={scope}
            onChange={onChangeScope}
            options={[
              { value: 'month', label: 'This Month' },
              { value: 'all_time', label: 'All Time' },
            ]}
          />
        </View>

        <View className="gap-1.5">
          <Text variant="caption" className="font-medium">
            Entry Type
          </Text>
          <SegmentedControl<AllocationLedgerTypeFilter>
            accessibilityLabel="Ledger entry type filter"
            value={typeFilter}
            onChange={onChangeTypeFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'transfers', label: 'Transfers' },
              { value: 'closings', label: 'Closings' },
            ]}
          />
        </View>
      </View>
    </BottomSheet>
  );
}
