import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  MessageSquareText,
  Settings,
  Share2,
  X,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, View } from 'react-native';

import { BottomSheet, Button, Separator, Text } from '@/components/ui';
import type { AppNotificationIcon, AppNotificationItem, AppNotificationTone } from '@/core/notifications';
import { useTheme } from '@/core/theme';

export interface NotificationCenterSheetProps {
  visible: boolean;
  items: readonly AppNotificationItem[];
  onClose: () => void;
  onDismiss: (id: string) => void;
  onClearAll: () => void;
  onOpenPreferences: () => void;
}

function resolveToneVisual(
  tone: AppNotificationTone,
  palette: ReturnType<typeof useTheme>['palette'],
): { iconColor: string; bgColor: string; fgColor: string } {
  switch (tone) {
    case 'destructive':
      return {
        iconColor: palette.destructive,
        bgColor: `${palette.destructive}22`,
        fgColor: palette.destructiveForeground,
      };
    case 'warning':
      return {
        iconColor: palette.warning,
        bgColor: `${palette.warning}22`,
        fgColor: palette.warningForeground,
      };
    case 'success':
      return {
        iconColor: palette.success,
        bgColor: `${palette.success}22`,
        fgColor: palette.successForeground,
      };
    default:
      return {
        iconColor: palette.primary,
        bgColor: palette.primarySoft,
        fgColor: palette.primaryForeground,
      };
  }
}

function renderNotificationIcon(icon: AppNotificationIcon, color: string) {
  switch (icon) {
    case 'sms':
      return <MessageSquareText size={16} color={color} />;
    case 'budget':
      return <AlertTriangle size={16} color={color} />;
    case 'share':
      return <Share2 size={16} color={color} />;
    default:
      return <Bell size={16} color={color} />;
  }
}

export function NotificationCenterSheet({
  visible,
  items,
  onClose,
  onDismiss,
  onClearAll,
  onOpenPreferences,
}: NotificationCenterSheetProps) {
  const { palette } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Notifications"
      footer={
        <Button
          label="Notification Settings"
          variant="secondary"
          leftIcon={<Settings size={15} color={palette.secondaryForeground} />}
          onPress={() => {
            onClose();
            onOpenPreferences();
          }}
        />
      }
    >
      {items.length === 0 ? (
        <View className="items-center gap-2 py-8">
          <View
            style={{ backgroundColor: `${palette.success}22` }}
            className="h-11 w-11 items-center justify-center rounded-2xl"
          >
            <CheckCircle2 size={22} color={palette.success} />
          </View>
          <Text variant="heading">You&apos;re all caught up</Text>
          <Text variant="caption" className="text-center">
            Pending SMS reviews, budget alerts, and share invites will appear here.
          </Text>
        </View>
      ) : (
        <View className="gap-1">
          <View className="flex-row items-center justify-between pb-1">
            <Text variant="caption" className="font-medium">
              {`${items.length} ${items.length === 1 ? 'alert' : 'alerts'}`}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear all notifications"
              hitSlop={10}
              onPress={onClearAll}
              className="py-1 active:opacity-75"
            >
              <Text variant="caption" className="font-medium text-primary">
                Clear all
              </Text>
            </Pressable>
          </View>

          {items.map((item, idx) => {
            const toneVisual = resolveToneVisual(item.tone, palette);
            return (
              <React.Fragment key={item.id}>
                {idx > 0 ? <Separator /> : null}
                <View className="min-h-[58px] flex-row items-center gap-2.5 py-2">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={item.title}
                    onPress={() => {
                      onClose();
                      item.onPress();
                    }}
                    className="flex-1 flex-row items-center gap-3 active:opacity-75"
                  >
                    {item.highlightCount !== undefined ? (
                      <View
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          backgroundColor: toneVisual.iconColor,
                        }}
                        className="items-center justify-center"
                      >
                        <Text
                          tabular
                          style={{ color: toneVisual.fgColor }}
                          className="text-[18px] font-bold leading-5"
                        >
                          {item.highlightCount > 99 ? '99+' : item.highlightCount}
                        </Text>
                      </View>
                    ) : (
                      <View
                        style={{ backgroundColor: toneVisual.bgColor }}
                        className="h-9 w-9 items-center justify-center rounded-xl"
                      >
                        {renderNotificationIcon(item.icon, toneVisual.iconColor)}
                      </View>
                    )}
                    <View className="flex-1 gap-0.5">
                      <Text variant="body" numberOfLines={1} className="font-semibold">
                        {item.title}
                      </Text>
                      <Text variant="caption" numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Dismiss ${item.title}`}
                    hitSlop={10}
                    onPress={() => onDismiss(item.id)}
                    className="h-9 w-9 items-center justify-center rounded-xl active:opacity-70"
                  >
                    <X size={16} color={palette.mutedForeground} />
                  </Pressable>
                </View>
              </React.Fragment>
            );
          })}
        </View>
      )}
    </BottomSheet>
  );
}
