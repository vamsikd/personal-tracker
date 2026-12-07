import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  View,
} from 'react-native';

import { Text } from './Text';

const PILL_WIDTH = 62;
const PILL_GAP = 6;
const TRAY_PADDING = 8;
const OPEN_THRESHOLD = 38;
const EXIT_SLIDE_DISTANCE = 420;

export interface SwipeActionConfig {
  key: string;
  label: string;
  backgroundColor: string;
  foregroundColor: string;
  icon: React.ReactNode;
  loading?: boolean;
  /** When set, slides the row off-screen in this direction and smoothly collapses its height before invoking `onPress`. */
  exitDirection?: 'left' | 'right';
  onPress: () => void;
}

export interface SwipeableRowProps {
  children: React.ReactNode;
  leftActions?: readonly SwipeActionConfig[]; // Revealed by swiping right
  rightActions?: readonly SwipeActionConfig[]; // Revealed by swiping left
  onPress?: () => void;
  accessibilityLabel?: string;
}

function trayWidth(count: number): number {
  if (count <= 0) {
    return 0;
  }
  return count * PILL_WIDTH + (count - 1) * PILL_GAP + TRAY_PADDING * 2;
}

function createSwipeController(leftWidth: number, rightWidth: number) {
  const translateX = new Animated.Value(0);
  const exitTranslateX = new Animated.Value(0);
  const exitOpacity = new Animated.Value(1);
  const collapseProgress = new Animated.Value(1);
  const state = {
    leftWidth,
    rightWidth,
    currentOffset: 0,
    startOffset: 0,
    measuredHeight: 62,
    isExiting: false,
  };

  const snapTo = (target: number) => {
    if (state.isExiting) {
      return;
    }
    state.currentOffset = target;
    Animated.spring(translateX, {
      toValue: target,
      useNativeDriver: true,
      bounciness: 0,
      speed: 22,
    }).start();
  };

  const runExit = (
    direction: 'left' | 'right',
    onBeforeCollapse: (height: number) => void,
    onComplete: () => void,
  ) => {
    if (state.isExiting) {
      return;
    }
    state.isExiting = true;
    const targetX = direction === 'right' ? EXIT_SLIDE_DISTANCE : -EXIT_SLIDE_DISTANCE;

    // Phase 1 (native driver): slide entire row off-screen in the action direction.
    Animated.parallel([
      Animated.timing(exitTranslateX, {
        toValue: targetX,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(exitOpacity, {
        toValue: 0,
        duration: 210,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(() => {
      // Phase 2 (JS layout driver): mount exact row height first, then collapse smoothly.
      onBeforeCollapse(state.measuredHeight);
      requestAnimationFrame(() => {
        Animated.timing(collapseProgress, {
          toValue: 0,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start(() => {
          onComplete();
        });
      });
    });
  };

  const panResponder = PanResponder.create({
    onMoveShouldSetPanResponder: (_evt, gesture) =>
      !state.isExiting &&
      Math.abs(gesture.dx) > 10 &&
      Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
    onPanResponderGrant: () => {
      state.startOffset = state.currentOffset;
    },
    onPanResponderMove: (_evt, gesture) => {
      if (state.isExiting) {
        return;
      }
      const minX = -state.rightWidth;
      const maxX = state.leftWidth;
      const next = Math.max(minX, Math.min(maxX, state.startOffset + gesture.dx));
      translateX.setValue(next);
    },
    onPanResponderRelease: (_evt, gesture) => {
      if (state.isExiting) {
        return;
      }
      const finalPos = state.startOffset + gesture.dx;
      if (state.leftWidth > 0 && finalPos > OPEN_THRESHOLD) {
        snapTo(state.leftWidth);
        return;
      }
      if (state.rightWidth > 0 && finalPos < -OPEN_THRESHOLD) {
        snapTo(-state.rightWidth);
        return;
      }
      snapTo(0);
    },
    onPanResponderTerminate: () => {
      snapTo(0);
    },
  });

  return {
    translateX,
    exitTranslateX,
    exitOpacity,
    collapseProgress,
    panResponder,
    snapTo,
    runExit,
    isOpen: () => state.currentOffset !== 0,
    isExiting: () => state.isExiting,
    setMeasuredHeight: (h: number) => {
      if (!state.isExiting && h > 0) {
        state.measuredHeight = Math.ceil(h);
      }
    },
    setWidths: (nextLeft: number, nextRight: number) => {
      state.leftWidth = nextLeft;
      state.rightWidth = nextRight;
    },
  };
}

/**
 * Pure React Native horizontal swipe-to-reveal row (`PanResponder` + `Animated`)
 * with directional rounded action buttons and smooth slide-out + list-collapse exit.
 */
export function SwipeableRow({
  children,
  leftActions = [],
  rightActions = [],
  onPress,
  accessibilityLabel,
}: SwipeableRowProps) {
  const leftWidth = trayWidth(leftActions.length);
  const rightWidth = trayWidth(rightActions.length);
  const [controller] = useState(() => createSwipeController(leftWidth, rightWidth));
  const [collapsingHeight, setCollapsingHeight] = useState<number | null>(null);

  useEffect(() => {
    controller.setWidths(leftWidth, rightWidth);
  }, [controller, leftWidth, rightWidth]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const h = event.nativeEvent.layout.height;
    if (h > 0) {
      controller.setMeasuredHeight(h);
    }
  };

  const handleRowPress = () => {
    if (controller.isExiting()) {
      return;
    }
    if (controller.isOpen()) {
      controller.snapTo(0);
      return;
    }
    onPress?.();
  };

  const handleActionPress = (action: SwipeActionConfig) => {
    if (action.exitDirection) {
      controller.runExit(
        action.exitDirection,
        (measured) => setCollapsingHeight(measured),
        action.onPress,
      );
      return;
    }
    controller.snapTo(0);
    action.onPress();
  };

  const renderTray = (actions: readonly SwipeActionConfig[], side: 'left' | 'right') => (
    <View
      style={{ paddingHorizontal: TRAY_PADDING, gap: PILL_GAP }}
      className="flex-row items-center py-1.5"
    >
      {actions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          disabled={action.loading}
          onPress={() => handleActionPress(action)}
          style={{
            width: PILL_WIDTH,
            backgroundColor: action.backgroundColor,
            borderTopLeftRadius: side === 'left' ? 4 : 0,
            borderBottomLeftRadius: side === 'left' ? 4 : 0,
            borderTopRightRadius: side === 'right' ? 4 : 0,
            borderBottomRightRadius: side === 'right' ? 4 : 0,
            elevation: 2,
          }}
          className="h-full items-center justify-center gap-0.5 shadow-sm active:opacity-85"
        >
          {action.loading ? (
            <ActivityIndicator size="small" color={action.foregroundColor} />
          ) : (
            action.icon
          )}
          <Text
            variant="caption"
            style={{ color: action.foregroundColor }}
            className="text-[10px] font-semibold"
          >
            {action.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const animatedCollapseStyle =
    collapsingHeight !== null
      ? {
          height: controller.collapseProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [0, collapsingHeight],
          }),
        }
      : undefined;

  return (
    <Animated.View style={animatedCollapseStyle} className="overflow-hidden">
      <Animated.View
        onLayout={handleLayout}
        style={{
          opacity: controller.exitOpacity,
          transform: [{ translateX: controller.exitTranslateX }],
        }}
      >
        <View className="absolute bottom-0 left-0 right-0 top-0 flex-row justify-between bg-background/40">
          {leftActions.length > 0 ? renderTray(leftActions, 'left') : <View />}
          {rightActions.length > 0 ? renderTray(rightActions, 'right') : <View />}
        </View>

        <Animated.View
          style={{ transform: [{ translateX: controller.translateX }] }}
          className="bg-card"
          {...controller.panResponder.panHandlers}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPress={handleRowPress}
            className="active:opacity-80"
          >
            {children}
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
