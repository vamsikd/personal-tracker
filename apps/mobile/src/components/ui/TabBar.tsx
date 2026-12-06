import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, type LayoutChangeEvent, Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

const INDICATOR_INSET = 12;
const TAB_DURATION_MS = 220;

export interface TabBarOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface TabBarProps<T extends string> {
  options: readonly TabBarOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  className?: string;
}

/**
 * Standard app-wide underline section tabs (no pills, boxes, or icons).
 * Matches the bottom navigation bar's `tabActive` / `tabInactive` tokens with a
 * smooth native-driver sliding underline indicator.
 */
export function TabBar<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  className,
}: TabBarProps<T>) {
  const { palette } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const [indicatorX] = useState(() => new Animated.Value(0));
  const hasPositionedRef = useRef(false);

  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const tabWidth = options.length > 0 ? containerWidth / options.length : 0;

  useEffect(() => {
    if (tabWidth <= 0) {
      return;
    }
    const targetX = activeIndex * tabWidth;
    if (!hasPositionedRef.current) {
      hasPositionedRef.current = true;
      indicatorX.setValue(targetX);
      return;
    }

    Animated.timing(indicatorX, {
      toValue: targetX,
      duration: TAB_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [activeIndex, indicatorX, tabWidth]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && nextWidth !== containerWidth) {
      setContainerWidth(nextWidth);
    }
  };

  const indicatorWidth = Math.max(0, tabWidth - INDICATOR_INSET * 2);

  return (
    <View
      onLayout={handleLayout}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cn('relative flex-row border-b border-border bg-card', className)}
    >
      {options.map((opt) => {
        const selected = value === opt.value;
        const displayLabel =
          typeof opt.count === 'number' && opt.count > 0
            ? `${opt.label} (${opt.count})`
            : opt.label;

        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(opt.value)}
            className="h-[40px] flex-1 items-center justify-center px-3 active:opacity-80"
          >
            <Text
              numberOfLines={1}
              style={{ color: selected ? palette.tabActive : palette.tabInactive }}
              className={cn('text-[13px]', selected ? 'font-semibold' : 'font-medium')}
            >
              {displayLabel}
            </Text>
          </Pressable>
        );
      })}

      {indicatorWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            width: indicatorWidth,
            left: INDICATOR_INSET,
            backgroundColor: palette.tabActive,
            transform: [{ translateX: indicatorX }],
          }}
          className="absolute bottom-0 h-[2px] rounded-full"
        />
      ) : null}
    </View>
  );
}

export interface TabContentProps {
  activeIndex: number;
  children: React.ReactNode;
  className?: string;
}

/**
 * Standard directional slide + fade transition paired with `TabBar` so every
 * tabbed screen across the app shares identical, smooth native-driver motion.
 */
export function TabContent({ activeIndex, children, className }: TabContentProps) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [translateX] = useState(() => new Animated.Value(0));
  const previousIndexRef = useRef(activeIndex);

  useEffect(() => {
    const prev = previousIndexRef.current;
    if (prev === activeIndex) {
      return;
    }
    previousIndexRef.current = activeIndex;

    const directionOffset = activeIndex > prev ? 14 : -14;
    opacity.setValue(0.15);
    translateX.setValue(directionOffset);

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeIndex, opacity, translateX]);

  return (
    <Animated.View
      style={{
        opacity,
        transform: [{ translateX }],
      }}
      className={cn('gap-3', className)}
    >
      {children}
    </Animated.View>
  );
}
