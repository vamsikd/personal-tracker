import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

const TRACK_WIDTH = 42;
const TRACK_HEIGHT = 24;
const THUMB_SIZE = 18;
const TRACK_BORDER = 1;
const TRACK_PADDING = 2;
const TRAVEL_X = TRACK_WIDTH - THUMB_SIZE - (TRACK_PADDING + TRACK_BORDER) * 2;

export interface ToggleProps {
  value: boolean;
  onValueChange: (nextValue: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  className?: string;
}

/**
 * Standard app-wide boolean switch (`primary` blue track when ON, crisp white round thumb
 * in both Dark and Light themes) with smooth native-driver slide animation.
 */
export function Toggle({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  className,
}: ToggleProps) {
  const { palette } = useTheme();
  const [translateX] = useState(() => new Animated.Value(value ? TRAVEL_X : 0));
  const hasMountedRef = useRef(false);

  useEffect(() => {
    const toValue = value ? TRAVEL_X : 0;
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      translateX.setValue(toValue);
      return;
    }

    Animated.timing(translateX, {
      toValue,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [translateX, value]);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={12}
      onPress={() => onValueChange(!value)}
      className={cn(disabled && 'opacity-50', className)}
    >
      <View
        style={{
          width: TRACK_WIDTH,
          height: TRACK_HEIGHT,
          padding: TRACK_PADDING,
          backgroundColor: value ? palette.primary : palette.muted,
          borderColor: value ? palette.primary : palette.border,
          borderWidth: TRACK_BORDER,
        }}
        className="justify-center rounded-full"
      >
        <Animated.View
          style={{
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            backgroundColor: palette.primaryForeground,
            transform: [{ translateX }],
          }}
          className="rounded-full"
        />
      </View>
    </Pressable>
  );
}
