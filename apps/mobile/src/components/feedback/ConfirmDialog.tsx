import React from 'react';
import { Modal, Pressable, View } from 'react-native';

import { Button, Text } from '@/components/ui';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss dialog"
        onPress={onCancel}
        className="flex-1 items-center justify-center bg-black/60 px-6"
      >
        <Pressable
          onPress={() => {
            // Prevent taps inside the dialog card from dismissing the backdrop.
          }}
          className="w-full max-w-[360px] gap-4 rounded-[20px] border border-border bg-card p-5"
        >
          <View className="gap-1.5">
            <Text variant="heading">{title}</Text>
            <Text variant="caption">{description}</Text>
          </View>
          <View className="flex-row justify-end gap-3 pt-1">
            <Button label={cancelLabel} variant="secondary" onPress={onCancel} className="flex-1" />
            <Button
              label={confirmLabel}
              variant={destructive ? 'destructive' : 'primary'}
              onPress={onConfirm}
              className="flex-1"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
