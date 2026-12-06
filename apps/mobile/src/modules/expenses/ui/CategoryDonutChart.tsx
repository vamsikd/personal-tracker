import React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise } from '@/core/utils';

import type { CategoryBreakdownItem, CategoryColorToken } from '../domain';

import { getCategorySwatch } from './categoryVisuals';

export interface CategoryDonutChartProps {
  items: readonly CategoryBreakdownItem[];
  totalPaise: number;
  size?: number;
  strokeWidth?: number;
}

interface DonutSlice {
  id: string;
  label: string;
  sharePct: number;
  amountPaise: number;
  color: string;
}

export function CategoryDonutChart({
  items,
  totalPaise,
  size = 136,
  strokeWidth = 18,
}: CategoryDonutChartProps) {
  const { palette, resolvedTheme } = useTheme();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const topItems = items.slice(0, 5);
  const restItems = items.slice(5);
  const restPaise = restItems.reduce((sum, item) => sum + item.amountPaise, 0);

  const slices: DonutSlice[] = topItems.map((item) => ({
    id: item.categoryId,
    label: item.categoryName,
    sharePct: item.sharePct,
    amountPaise: item.amountPaise,
    color: getCategorySwatch(item.colorToken, resolvedTheme).fg,
  }));

  if (restPaise > 0) {
    slices.push({
      id: '__others__',
      label: 'Others',
      sharePct: totalPaise > 0 ? Math.round((restPaise / totalPaise) * 100) : 0,
      amountPaise: restPaise,
      color: getCategorySwatch('slate' as CategoryColorToken, resolvedTheme).fg,
    });
  }

  let accumulatedFraction = 0;

  return (
    <View className="flex-row items-center gap-4">
      <View style={{ width: size, height: size }} className="items-center justify-center">
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={palette.muted}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {totalPaise > 0
            ? slices.map((slice) => {
                const fraction = slice.amountPaise / totalPaise;
                const arcLength = Math.max(2, fraction * circumference);
                const rotation = -90 + accumulatedFraction * 360;
                accumulatedFraction += fraction;
                return (
                  <Circle
                    key={slice.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke={slice.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${arcLength} ${circumference}`}
                    fill="none"
                    rotation={rotation}
                    origin={`${size / 2}, ${size / 2}`}
                  />
                );
              })
            : null}
        </Svg>

        <View className="absolute items-center justify-center px-3">
          <Text variant="body" tabular numberOfLines={1} className="font-bold">
            {formatPaise(totalPaise, { compact: true })}
          </Text>
          <Text variant="caption" className="text-[11px]">
            Expenses
          </Text>
        </View>
      </View>

      <View className="flex-1 gap-2">
        {slices.map((slice) => (
          <View key={slice.id} className="flex-row items-center justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-2">
              <View
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: slice.color,
                }}
              />
              <Text variant="caption" numberOfLines={1} className="flex-1 text-foreground">
                {slice.label}
              </Text>
            </View>
            <Text variant="caption" tabular className="font-semibold text-foreground">
              {`${slice.sharePct}%`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
