import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

const INDICATOR_INSET = 12;
const SCROLLABLE_INDICATOR_INSET = 8;
const TAB_DURATION_MS = 220;

export interface TabBarOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  Icon?: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
}

export interface TabBarProps<T extends string> {
  options: readonly TabBarOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  scrollable?: boolean;
  className?: string;
}

/**
 * Standard app-wide underline section tabs (no pills or boxes).
 * Matches the bottom navigation bar's `tabActive` / `tabInactive` tokens and icon weight,
 * with a smooth sliding underline indicator.
 */
export function TabBar<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  scrollable = false,
  className,
}: TabBarProps<T>) {
  const { palette } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const [tabRects, setTabRects] = useState<Record<number, { x: number; width: number }>>({});
  const [indicatorX] = useState(() => new Animated.Value(0));
  const [scrollIndicatorLeft] = useState(() => new Animated.Value(0));
  const [scrollIndicatorWidth] = useState(() => new Animated.Value(0));
  const hasPositionedRef = useRef(false);
  const hasScrollPositionedRef = useRef(false);

  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const tabWidth = options.length > 0 ? containerWidth / options.length : 0;
  const activeRect = tabRects[activeIndex];

  useEffect(() => {
    if (scrollable) {
      return;
    }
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
  }, [activeIndex, indicatorX, scrollable, tabWidth]);

  useEffect(() => {
    if (!scrollable || !activeRect) {
      return;
    }
    const targetLeft = activeRect.x + SCROLLABLE_INDICATOR_INSET;
    const targetWidth = Math.max(0, activeRect.width - SCROLLABLE_INDICATOR_INSET * 2);
    if (!hasScrollPositionedRef.current) {
      hasScrollPositionedRef.current = true;
      scrollIndicatorLeft.setValue(targetLeft);
      scrollIndicatorWidth.setValue(targetWidth);
      return;
    }

    Animated.parallel([
      Animated.timing(scrollIndicatorLeft, {
        toValue: targetLeft,
        duration: TAB_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(scrollIndicatorWidth, {
        toValue: targetWidth,
        duration: TAB_DURATION_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [activeRect, scrollIndicatorLeft, scrollIndicatorWidth, scrollable]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && nextWidth !== containerWidth) {
      setContainerWidth(nextWidth);
    }
  };

  const handleTabLayout = (index: number, event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    setTabRects((prev) => {
      const existing = prev[index];
      if (existing && existing.x === x && existing.width === width) {
        return prev;
      }
      return { ...prev, [index]: { x, width } };
    });
  };

  const indicatorWidth = Math.max(0, tabWidth - INDICATOR_INSET * 2);

  if (scrollable) {
    return (
      <View className={cn('border-b border-border bg-card', className)}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <View
            accessibilityRole="tablist"
            accessibilityLabel={accessibilityLabel}
            className="relative flex-row"
            style={{ flexGrow: 1 }}
          >
            {options.map((opt, index) => {
              const selected = value === opt.value;
              const tint = selected ? palette.tabActive : palette.tabInactive;
              const Icon = opt.Icon;
              const displayLabel =
                typeof opt.count === 'number' && opt.count > 0
                  ? `${opt.label} (${opt.count})`
                  : opt.label;

              return (
                <Pressable
                  key={opt.value}
                  onLayout={(event) => handleTabLayout(index, event)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => onChange(opt.value)}
                  className="min-h-[42px] flex-grow flex-row items-center justify-center gap-1 px-2.5 active:opacity-80"
                >
                  {Icon ? (
                    <Icon size={15} color={tint} strokeWidth={selected ? 2.2 : 1.75} />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={{ color: tint }}
                    className={cn('text-[13px]', selected ? 'font-semibold' : 'font-medium')}
                  >
                    {displayLabel}
                  </Text>
                </Pressable>
              );
            })}

            {activeRect ? (
              <Animated.View
                pointerEvents="none"
                style={{
                  left: scrollIndicatorLeft,
                  width: scrollIndicatorWidth,
                  height: 1.5,
                  backgroundColor: palette.tabActive,
                }}
                className="absolute bottom-0 rounded-full"
              />
            ) : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      onLayout={handleLayout}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cn('relative flex-row border-b border-border bg-card', className)}
    >
      {options.map((opt) => {
        const selected = value === opt.value;
        const tint = selected ? palette.tabActive : palette.tabInactive;
        const Icon = opt.Icon;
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
            className="h-[42px] flex-1 flex-row items-center justify-center gap-1.5 px-2 active:opacity-80"
          >
            {Icon ? <Icon size={15} color={tint} strokeWidth={selected ? 2.2 : 1.75} /> : null}
            <Text
              numberOfLines={1}
              style={{ color: tint }}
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
            height: 1.5,
            backgroundColor: palette.tabActive,
            transform: [{ translateX: indicatorX }],
          }}
          className="absolute bottom-0 rounded-full"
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
