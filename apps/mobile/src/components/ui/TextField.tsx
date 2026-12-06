import React from 'react';
import { TextInput, type TextInputProps, View } from 'react-native';

import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { Text } from './Text';

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  helperText?: string;
  containerClassName?: string;
  inputClassName?: string;
}

export function TextField({
  label,
  error,
  helperText,
  containerClassName,
  inputClassName,
  placeholderTextColor,
  ...props
}: TextFieldProps) {
  const { palette } = useTheme();

  return (
    <View className={cn('gap-1.5', containerClassName)}>
      <Text variant="caption">{label}</Text>
      <TextInput
        placeholderTextColor={placeholderTextColor ?? palette.mutedForeground}
        className={cn(
          'min-h-[48px] rounded-lg border bg-muted px-3 text-[15px] text-foreground',
          error ? 'border-destructive' : 'border-input',
          inputClassName,
        )}
        {...props}
      />
      {error ? (
        <Text variant="caption" className="text-destructive">
          {error}
        </Text>
      ) : helperText ? (
        <Text variant="caption">{helperText}</Text>
      ) : null}
    </View>
  );
}
