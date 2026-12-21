import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { BottomSheet, Button, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';

import {
  buildIndianFiscalYearRange,
  buildMonthRange,
  buildMonthWindow,
  type MonthRange,
  type MonthWindow,
  shiftMonthWindow,
} from '../domain';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTH_ROWS: readonly (readonly number[])[] = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
];

interface MonthGridProps {
  year: number;
  onChangeYear: (year: number) => void;
  currentMonthKey: string;
  selectedStartKey: string;
  selectedEndKey: string;
  onSelectMonth: (month: MonthWindow) => void;
}

function MonthGrid({
  year,
  onChangeYear,
  currentMonthKey,
  selectedStartKey,
  selectedEndKey,
  onSelectMonth,
}: MonthGridProps) {
  const { palette } = useTheme();
  const [rangeLow, rangeHigh] =
    selectedStartKey <= selectedEndKey
      ? [selectedStartKey, selectedEndKey]
      : [selectedEndKey, selectedStartKey];

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous year"
          hitSlop={8}
          onPress={() => onChangeYear(year - 1)}
          className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted active:opacity-75"
        >
          <ChevronLeft size={16} color={palette.foreground} />
        </Pressable>

        <Text variant="body" tabular className="font-semibold text-foreground">
          {String(year)}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next year"
          hitSlop={8}
          onPress={() => onChangeYear(year + 1)}
          className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted active:opacity-75"
        >
          <ChevronRight size={16} color={palette.foreground} />
        </Pressable>
      </View>

      <View className="gap-2">
        {MONTH_ROWS.map((row, rowIdx) => (
          <View key={rowIdx} className="flex-row gap-2">
            {row.map((monthNum) => {
              const win = buildMonthWindow(year, monthNum);
              const isEndpoint = win.monthKey === rangeLow || win.monthKey === rangeHigh;
              const isInRange = win.monthKey > rangeLow && win.monthKey < rangeHigh;
              const isCurrent = win.monthKey === currentMonthKey;

              const cellClassName = isEndpoint
                ? 'flex-1 items-center justify-center rounded-xl border border-primary bg-primary py-2.5 active:opacity-85'
                : isInRange
                  ? 'flex-1 items-center justify-center rounded-xl border border-primary-soft-border bg-primary-soft py-2.5 active:opacity-80'
                  : isCurrent
                    ? 'flex-1 items-center justify-center rounded-xl border border-primary/50 bg-muted py-2.5 active:opacity-80'
                    : 'flex-1 items-center justify-center rounded-xl border border-border bg-muted py-2.5 active:opacity-80';

              const labelClassName = isEndpoint
                ? 'text-[13px] font-semibold text-primary-foreground'
                : isInRange
                  ? 'text-[13px] font-semibold text-primary'
                  : 'text-[13px] font-medium text-foreground';

              return (
                <Pressable
                  key={win.monthKey}
                  accessibilityRole="button"
                  accessibilityLabel={win.fullLabel}
                  accessibilityState={{ selected: isEndpoint || isInRange }}
                  onPress={() => onSelectMonth(win)}
                  className={cellClassName}
                >
                  <Text className={labelClassName}>{MONTH_LABELS[monthNum - 1]}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

export interface MonthSwitcherProps {
  value: MonthWindow;
  onChange: (next: MonthWindow) => void;
  onResetCurrent?: () => void;
  isCurrentMonth?: boolean;
}

export function MonthSwitcher({
  value,
  onChange,
  onResetCurrent,
  isCurrentMonth = true,
}: MonthSwitcherProps) {
  const { palette } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(value.year);

  const currentMonth = useMemo(() => {
    const now = new Date();
    return buildMonthWindow(now.getFullYear(), now.getMonth() + 1);
  }, []);
  const lastMonth = useMemo(() => shiftMonthWindow(currentMonth, -1), [currentMonth]);

  const openPicker = () => {
    setPickerYear(value.year);
    setSheetOpen(true);
  };

  const selectAndClose = (month: MonthWindow) => {
    setSheetOpen(false);
    onChange(month);
  };

  return (
    <>
      <View className="flex-row items-center gap-1.5">
        <View className="flex-row items-center rounded-lg border border-border bg-card">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            hitSlop={6}
            onPress={() => onChange(shiftMonthWindow(value, -1))}
            className="h-8 w-8 items-center justify-center rounded-l-lg active:opacity-70"
          >
            <ChevronLeft size={16} color={palette.foreground} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Select month, currently ${value.fullLabel}`}
            hitSlop={4}
            onPress={openPicker}
            className="h-8 flex-row items-center gap-1.5 px-2 active:opacity-70"
          >
            <Calendar size={13} color={palette.primary} />
            <Text variant="caption" className="font-semibold text-foreground">
              {value.fullLabel}
            </Text>
            <ChevronDown size={13} color={palette.mutedForeground} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            hitSlop={6}
            onPress={() => onChange(shiftMonthWindow(value, 1))}
            className="h-8 w-8 items-center justify-center rounded-r-lg active:opacity-70"
          >
            <ChevronRight size={16} color={palette.foreground} />
          </Pressable>
        </View>

        {!isCurrentMonth && onResetCurrent ? (
          <Button
            label="This Month"
            variant="secondary"
            size="xs"
            leftIcon={<RotateCcw size={12} color={palette.secondaryForeground} />}
            accessibilityLabel="Reset to current month"
            onPress={onResetCurrent}
          />
        ) : null}
      </View>

      <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title="Select Month">
        <View className="gap-4 pb-1">
          <View className="flex-row gap-2">
            {[
              { label: 'This Month', target: currentMonth },
              { label: 'Last Month', target: lastMonth },
            ].map((preset) => {
              const isSelected = value.monthKey === preset.target.monthKey;
              return (
                <Pressable
                  key={preset.label}
                  accessibilityRole="button"
                  onPress={() => selectAndClose(preset.target)}
                  className={
                    isSelected
                      ? 'rounded-full border border-primary-soft-border bg-primary-soft px-3 py-1.5 active:opacity-80'
                      : 'rounded-full border border-border bg-muted px-3 py-1.5 active:opacity-80'
                  }
                >
                  <Text
                    variant="caption"
                    className={
                      isSelected ? 'font-semibold text-primary' : 'font-medium text-foreground'
                    }
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <MonthGrid
            year={pickerYear}
            onChangeYear={setPickerYear}
            currentMonthKey={currentMonth.monthKey}
            selectedStartKey={value.monthKey}
            selectedEndKey={value.monthKey}
            onSelectMonth={selectAndClose}
          />
        </View>
      </BottomSheet>
    </>
  );
}

export interface MonthRangeSwitcherProps {
  value: MonthRange;
  currentMonth: MonthWindow;
  onChange: (next: MonthRange) => void;
}

export function MonthRangeSwitcher({
  value,
  currentMonth,
  onChange,
}: MonthRangeSwitcherProps) {
  const { palette } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(value.start.year);
  const [draftStart, setDraftStart] = useState<MonthWindow>(value.start);
  const [draftEnd, setDraftEnd] = useState<MonthWindow>(value.end);
  const [activeField, setActiveField] = useState<'from' | 'to'>('from');

  const isCurrentSingleMonth =
    value.isSingleMonth && value.start.monthKey === currentMonth.monthKey;

  const presets = useMemo(() => {
    const lastMonth = shiftMonthWindow(currentMonth, -1);
    const fyRange = buildIndianFiscalYearRange(currentMonth);
    const fyStartShort = String(fyRange.start.year).slice(-2);
    const fyEndShort = String(fyRange.start.year + 1).slice(-2);

    return [
      { key: 'this_month', label: 'This Month', range: buildMonthRange(currentMonth) },
      { key: 'last_month', label: 'Last Month', range: buildMonthRange(lastMonth) },
      {
        key: 'last_3m',
        label: 'Last 3M',
        range: buildMonthRange(shiftMonthWindow(currentMonth, -2), currentMonth),
      },
      {
        key: 'last_6m',
        label: 'Last 6M',
        range: buildMonthRange(shiftMonthWindow(currentMonth, -5), currentMonth),
      },
      { key: 'fy', label: `FY ${fyStartShort}–${fyEndShort}`, range: fyRange },
      {
        key: 'ytd',
        label: 'YTD',
        range: buildMonthRange(buildMonthWindow(currentMonth.year, 1), currentMonth),
      },
    ];
  }, [currentMonth]);

  const openPicker = () => {
    setDraftStart(value.start);
    setDraftEnd(value.end);
    setActiveField('from');
    setPickerYear(value.start.year);
    setSheetOpen(true);
  };

  const applyPreset = (range: MonthRange) => {
    setSheetOpen(false);
    onChange(range);
  };

  const handleSelectDraftMonth = (month: MonthWindow) => {
    if (activeField === 'from') {
      setDraftStart(month);
      if (month.monthKey > draftEnd.monthKey) {
        setDraftEnd(month);
      }
      setActiveField('to');
      return;
    }

    if (month.monthKey < draftStart.monthKey) {
      const normalized = buildMonthRange(draftStart, month);
      setDraftStart(normalized.start);
      setDraftEnd(normalized.end);
      return;
    }
    setDraftEnd(month);
  };

  const previewRange = buildMonthRange(draftStart, draftEnd);
  const previewCountLabel = `${previewRange.monthCount} ${previewRange.monthCount === 1 ? 'month' : 'months'}`;

  return (
    <>
      <View className="flex-row items-center gap-1.5">
        {value.isSingleMonth ? (
          <View className="flex-row items-center rounded-lg border border-border bg-card">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              hitSlop={6}
              onPress={() => onChange(buildMonthRange(shiftMonthWindow(value.start, -1)))}
              className="h-8 w-8 items-center justify-center rounded-l-lg active:opacity-70"
            >
              <ChevronLeft size={16} color={palette.foreground} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Select period, currently ${value.label}`}
              hitSlop={4}
              onPress={openPicker}
              className="h-8 flex-row items-center gap-1.5 px-2 active:opacity-70"
            >
              <Calendar size={13} color={palette.primary} />
              <Text variant="caption" className="font-semibold text-foreground">
                {value.label}
              </Text>
              <ChevronDown size={13} color={palette.mutedForeground} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next month"
              hitSlop={6}
              onPress={() => onChange(buildMonthRange(shiftMonthWindow(value.start, 1)))}
              className="h-8 w-8 items-center justify-center rounded-r-lg active:opacity-70"
            >
              <ChevronRight size={16} color={palette.foreground} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Select period, currently ${value.label}`}
            hitSlop={6}
            onPress={openPicker}
            className="h-8 flex-row items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 active:opacity-70"
          >
            <Calendar size={13} color={palette.primary} />
            <Text variant="caption" className="font-semibold text-foreground">
              {value.label}
            </Text>
            <ChevronDown size={13} color={palette.mutedForeground} />
          </Pressable>
        )}

        {!isCurrentSingleMonth ? (
          <Button
            label="This Month"
            variant="secondary"
            size="xs"
            leftIcon={<RotateCcw size={12} color={palette.secondaryForeground} />}
            accessibilityLabel="Reset to current month"
            onPress={() => onChange(buildMonthRange(currentMonth))}
          />
        ) : null}
      </View>

      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Select Period"
        footer={
          <View className="flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text variant="body" numberOfLines={1} className="font-semibold text-foreground">
                {previewRange.label}
              </Text>
              <Text variant="caption" tabular>
                {previewCountLabel}
              </Text>
            </View>
            <Button
              label="Apply"
              size="sm"
              onPress={() => {
                setSheetOpen(false);
                onChange(previewRange);
              }}
            />
          </View>
        }
      >
        <View className="gap-4 pb-1">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="flex-row gap-2 pr-2"
          >
            {presets.map((preset) => {
              const isSelected =
                value.start.monthKey === preset.range.start.monthKey &&
                value.end.monthKey === preset.range.end.monthKey;
              return (
                <Pressable
                  key={preset.key}
                  accessibilityRole="button"
                  onPress={() => applyPreset(preset.range)}
                  className={
                    isSelected
                      ? 'rounded-full border border-primary-soft-border bg-primary-soft px-3 py-1.5 active:opacity-80'
                      : 'rounded-full border border-border bg-muted px-3 py-1.5 active:opacity-80'
                  }
                >
                  <Text
                    variant="caption"
                    className={
                      isSelected ? 'font-semibold text-primary' : 'font-medium text-foreground'
                    }
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View className="gap-3">
            <View className="flex-row items-center gap-2">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Select start month, currently ${draftStart.fullLabel}`}
                accessibilityState={{ selected: activeField === 'from' }}
                onPress={() => {
                  setActiveField('from');
                  setPickerYear(draftStart.year);
                }}
                className={
                  activeField === 'from'
                    ? 'flex-1 gap-0.5 rounded-xl border border-primary bg-primary-soft px-3 py-2 active:opacity-80'
                    : 'flex-1 gap-0.5 rounded-xl border border-border bg-muted px-3 py-2 active:opacity-80'
                }
              >
                <Text
                  variant="caption"
                  className={
                    activeField === 'from'
                      ? 'text-[10px] font-semibold uppercase tracking-wide text-primary'
                      : 'text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'
                  }
                >
                  From
                </Text>
                <Text
                  variant="body"
                  numberOfLines={1}
                  className={
                    activeField === 'from'
                      ? 'font-semibold text-primary'
                      : 'font-semibold text-foreground'
                  }
                >
                  {draftStart.fullLabel}
                </Text>
              </Pressable>

              <ArrowRight size={16} color={palette.mutedForeground} />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Select end month, currently ${draftEnd.fullLabel}`}
                accessibilityState={{ selected: activeField === 'to' }}
                onPress={() => {
                  setActiveField('to');
                  setPickerYear(draftEnd.year);
                }}
                className={
                  activeField === 'to'
                    ? 'flex-1 gap-0.5 rounded-xl border border-primary bg-primary-soft px-3 py-2 active:opacity-80'
                    : 'flex-1 gap-0.5 rounded-xl border border-border bg-muted px-3 py-2 active:opacity-80'
                }
              >
                <Text
                  variant="caption"
                  className={
                    activeField === 'to'
                      ? 'text-[10px] font-semibold uppercase tracking-wide text-primary'
                      : 'text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'
                  }
                >
                  To
                </Text>
                <Text
                  variant="body"
                  numberOfLines={1}
                  className={
                    activeField === 'to'
                      ? 'font-semibold text-primary'
                      : 'font-semibold text-foreground'
                  }
                >
                  {draftEnd.fullLabel}
                </Text>
              </Pressable>
            </View>

            <MonthGrid
              year={pickerYear}
              onChangeYear={setPickerYear}
              currentMonthKey={currentMonth.monthKey}
              selectedStartKey={draftStart.monthKey}
              selectedEndKey={draftEnd.monthKey}
              onSelectMonth={handleSelectDraftMonth}
            />
          </View>
        </View>
      </BottomSheet>
    </>
  );
}
