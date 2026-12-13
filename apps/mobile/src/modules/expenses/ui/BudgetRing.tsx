import React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Text } from '@/components/ui';
import { useTheme } from '@/core/theme';

import type { BudgetStatus } from '../domain';

import { getBudgetStatusColor } from './categoryVisuals';

export interface BudgetRingProps {
  percentage: number | null;
  status: BudgetStatus;
  size?: number;
  strokeWidth?: number;
  accessibilityLabel?: string;
}

export function BudgetRing({
  percentage,
  status,
  size = 76,
  strokeWidth = 7,
  accessibilityLabel,
}: BudgetRingProps) {
  const { palette } = useTheme();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = percentage === null ? 0 : Math.max(0, Math.min(100, percentage));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;
  const activeColor = getBudgetStatusColor(status, palette);

  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center"
      accessibilityLabel={
        accessibilityLabel ??
        (percentage === null ? 'No monthly budget set' : `${percentage} percent of budget used`)
      }
    >
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={palette.muted}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {percentage !== null ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={activeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            fill="none"
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        ) : null}
      </Svg>

      <View className="absolute items-center justify-center">
        <Text
          variant="heading"
          tabular
          className={
            percentage !== null && percentage >= 100
              ? 'text-[15px] font-bold'
              : 'text-[17px] font-bold'
          }
        >
          {percentage === null ? '—' : `${percentage}%`}
        </Text>
      </View>
    </View>
  );
}
