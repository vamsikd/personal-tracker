import { Info, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { useTheme } from '@/core/theme';

import { Button } from './Button';
import { Text } from './Text';

export interface InfoTipProps {
  title?: string;
  message: string;
  accessibilityLabel?: string;
}

/**
 * Standard app-wide info tip trigger + fade modal card.
 * Keeps form and section cards compact by moving multi-line helper copy behind an `Info` icon.
 */
export function InfoTip({ title, message, accessibilityLabel }: InfoTipProps) {
  const { palette } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? (title ? `About ${title}` : 'More information')}
        hitSlop={10}
        onPress={() => setOpen(true)}
        className="h-7 w-7 items-center justify-center rounded-full active:opacity-70"
      >
        <Info size={16} color={palette.mutedForeground} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View className="flex-1 items-center justify-center px-6">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close info"
            onPress={() => setOpen(false)}
            className="absolute bottom-0 left-0 right-0 top-0 bg-black/55"
          />

          <View className="w-full max-w-[340px] gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1 flex-row items-center gap-2">
                <View className="h-8 w-8 items-center justify-center rounded-full bg-primary-soft">
                  <Info size={16} color={palette.primary} />
                </View>
                <Text className="flex-1 text-[15px] font-semibold text-foreground" numberOfLines={1}>
                  {title ?? 'Info'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Dismiss info"
                hitSlop={8}
                onPress={() => setOpen(false)}
                className="h-8 w-8 items-center justify-center rounded-full active:opacity-70"
              >
                <X size={16} color={palette.mutedForeground} />
              </Pressable>
            </View>

            <Text className="text-[14px] leading-5 text-muted-foreground">{message}</Text>

            <Button label="Got It" variant="secondary" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}
