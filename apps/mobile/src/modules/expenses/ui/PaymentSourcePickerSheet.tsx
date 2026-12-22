import { Check, ChevronRight } from 'lucide-react-native';
import React, { useMemo } from 'react';

import { BottomSheet, ListRow, Separator } from '@/components/ui';
import { useTheme } from '@/core/theme';

import {
  formatPaymentSourceTypeLabel,
  isUnassignedPaymentSource,
  type PaymentSource,
} from '../domain';

import { BankBadge } from './BankBadge';

export interface PaymentSourcePickerSheetProps {
  visible: boolean;
  sources: readonly PaymentSource[];
  selectedSourceId?: string | null;
  showLastFourInTitle?: boolean;
  excludeOther?: boolean;
  onSelect: (source: PaymentSource) => void;
  onClose: () => void;
}

export function PaymentSourcePickerSheet({
  visible,
  sources,
  selectedSourceId,
  showLastFourInTitle = true,
  excludeOther = false,
  onSelect,
  onClose,
}: PaymentSourcePickerSheetProps) {
  const { palette } = useTheme();

  const activeSources = useMemo(
    () =>
      sources.filter(
        (s) =>
          s.isActive &&
          s.deletedAt === null &&
          (!excludeOther || !isUnassignedPaymentSource(s.id, s.sourceType)),
      ),
    [excludeOther, sources],
  );

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Payment Source">
      {activeSources.map((src, idx) => (
        <React.Fragment key={src.id}>
          {idx > 0 ? <Separator /> : null}
          <ListRow
            icon={
              <BankBadge
                name={src.friendlyName}
                institutionName={src.institutionName}
                sourceType={src.sourceType}
              />
            }
            title={
              showLastFourInTitle && src.lastFourDigits
                ? `${src.friendlyName} ··${src.lastFourDigits}`
                : src.friendlyName
            }
            subtitle={src.institutionName ?? formatPaymentSourceTypeLabel(src.sourceType)}
            rightSlot={
              src.id === selectedSourceId ? (
                <Check size={17} color={palette.primary} />
              ) : (
                <ChevronRight size={16} color={palette.mutedForeground} />
              )
            }
            onPress={() => onSelect(src)}
          />
        </React.Fragment>
      ))}
    </BottomSheet>
  );
}
