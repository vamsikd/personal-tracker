import React, { useState } from 'react';
import { Image, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface AvatarProps {
  name?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<
  NonNullable<AvatarProps['size']>,
  { text: string; px: number }
> = {
  sm: { text: 'text-[14px]', px: 42 },
  md: { text: 'text-[16px]', px: 46 },
  lg: { text: 'text-[18px]', px: 54 },
};

function getInitial(name?: string | null, email?: string | null): string {
  const source = (name ?? '').trim() || (email ?? '').trim();
  const match = source.match(/[A-Za-z0-9]/);
  return (match?.[0] ?? '?').toUpperCase();
}

export function Avatar({ name, email, photoUrl, size = 'md', className }: AvatarProps) {
  const { palette, resolvedTheme } = useTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const initial = getInitial(name, email);
  const sizing = SIZE_CLASSES[size];
  const ringBorderWidth = 1.5;
  const ringGap = 2;
  const innerPx = sizing.px - (ringBorderWidth + ringGap) * 2;
  const trimmedPhotoUrl = photoUrl?.trim() ?? '';
  const showImage = trimmedPhotoUrl.length > 0 && failedUri !== trimmedPhotoUrl;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${name ?? email ?? 'User'} avatar`}
      style={{
        width: sizing.px,
        height: sizing.px,
        borderRadius: sizing.px / 2,
        borderWidth: ringBorderWidth,
        borderColor: palette.primary,
        padding: ringGap,
      }}
      className={cn('items-center justify-center rounded-full', className)}
    >
      {showImage ? (
        <Image
          source={{ uri: trimmedPhotoUrl }}
          style={{
            width: innerPx,
            height: innerPx,
            borderRadius: innerPx / 2,
          }}
          resizeMode="cover"
          onError={() => setFailedUri(trimmedPhotoUrl)}
        />
      ) : (
        <View
          style={{
            width: innerPx,
            height: innerPx,
            borderRadius: innerPx / 2,
          }}
          className="items-center justify-center bg-primary-soft"
        >
          <Text
            className={cn(
              'font-semibold',
              sizing.text,
              resolvedTheme === 'dark' ? 'text-foreground' : 'text-primary',
            )}
          >
            {initial}
          </Text>
        </View>
      )}
    </View>
  );
}
