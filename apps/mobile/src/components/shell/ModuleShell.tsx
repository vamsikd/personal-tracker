import { Tabs, useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { type ModuleKey, useAccess } from '@/core/access';
import type { AppNotificationItem } from '@/core/notifications';
import { useTheme } from '@/core/theme';

import { AppDrawer } from './AppDrawer';
import { AppTopBar } from './AppTopBar';
import { ModuleTabIcon, useModuleTabScreenOptions } from './moduleTabs';
import { NotificationCenterSheet } from './NotificationCenterSheet';
import { useNotificationCenter } from './useNotificationCenter';
import { resolveWorkspaceMode } from './workspaceMode';

export interface ModuleTabItem {
  name: string;
  title: string;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
}

export interface ModuleShellProps {
  moduleKey: ModuleKey;
  moduleTitle: string;
  tabs: readonly ModuleTabItem[];
  topBarRightSlot?: React.ReactNode;
  moduleNotifications?: readonly AppNotificationItem[];
}

export function ModuleShell({
  moduleKey,
  moduleTitle,
  tabs,
  topBarRightSlot,
  moduleNotifications = [],
}: ModuleShellProps) {
  const router = useRouter();
  const { palette } = useTheme();
  const tabScreenOptions = useModuleTabScreenOptions();
  const { getModuleAccess } = useAccess();
  const notifications = useNotificationCenter(moduleNotifications);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const access = getModuleAccess(moduleKey);
  const mode = resolveWorkspaceMode(access);
  const badgeCount = notifications.count;
  const badgeLabel = badgeCount > 9 ? '9+' : String(badgeCount);

  return (
    <View className="flex-1 bg-background">
      <AppTopBar
        moduleTitle={moduleTitle}
        mode={mode}
        spaceName={access.spaceName}
        onOpenMenu={() => setDrawerOpen(true)}
        rightSlot={
          <View className="flex-row items-center gap-1">
            {topBarRightSlot}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                badgeCount > 0 ? `Notifications (${badgeCount} active)` : 'Notifications'
              }
              onPress={() => setNotificationsOpen(true)}
              className="h-12 w-12 items-center justify-center rounded-xl active:opacity-80"
            >
              <View className="relative items-center justify-center">
                <Bell size={21} color={palette.foreground} strokeWidth={2} />
                {badgeCount > 0 ? (
                  <View
                    style={{
                      backgroundColor: palette.primary,
                      borderColor: palette.card,
                      borderWidth: 1.5,
                    }}
                    className="absolute -right-2 -top-1.5 min-w-[18px] items-center justify-center rounded-full px-1 py-[1px]"
                  >
                    <Text
                      tabular
                      style={{ color: palette.primaryForeground, fontSize: 10, lineHeight: 12 }}
                      className="font-bold"
                    >
                      {badgeLabel}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          </View>
        }
      />

      <Tabs screenOptions={tabScreenOptions}>
        {tabs.map(({ name, title, Icon }) => (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title,
              tabBarIcon: ({ focused }) => (
                <ModuleTabIcon focused={focused} Icon={Icon} />
              ),
            }}
          />
        ))}
      </Tabs>

      <AppDrawer
        visible={drawerOpen}
        activeModule={moduleKey}
        onClose={() => setDrawerOpen(false)}
        onSelectModule={(mod) => {
          router.replace(mod.route);
        }}
        onOpenSettings={() => router.push('/settings')}
      />

      <NotificationCenterSheet
        visible={notificationsOpen}
        items={notifications.items}
        onClose={() => setNotificationsOpen(false)}
        onDismiss={notifications.dismiss}
        onClearAll={notifications.clearAll}
        onOpenPreferences={() => router.push('/notifications')}
      />
    </View>
  );
}
