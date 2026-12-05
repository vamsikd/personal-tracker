import React, { useEffect, useState } from 'react';
import { Animated, View, type ViewProps } from 'react-native';

import { cn } from '@/core/utils';

export function Skeleton({ className, style, ...props }: ViewProps) {
  const [opacity] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return (
    <Animated.View
      accessibilityRole="progressbar"
      className={cn('rounded-lg bg-muted', className)}
      style={[{ opacity }, style]}
      {...props}
    />
  );
}

export function CardSkeleton() {
  return (
    <View className="gap-3 rounded-xl border border-border bg-card p-4">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </View>
  );
}
