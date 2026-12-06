import { Tabs, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/ui';
import { type ModuleKey, useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';

import { AppDrawer } from './AppDrawer';
import { AppTopBar } from './AppTopBar';
import { ModuleTabIcon, useModuleTabScreenOptions } from './moduleTabs';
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
}

export function ModuleShell({
  moduleKey,
  moduleTitle,
  tabs,
  topBarRightSlot,
}: ModuleShellProps) {
  const router = useRouter();
  const tabScreenOptions = useModuleTabScreenOptions();
  const { user } = useAuth();
  const { getModuleAccess } = useAccess();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const access = getModuleAccess(moduleKey);
  const mode = resolveWorkspaceMode(access);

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
              accessibilityLabel="Open settings"
              onPress={() => router.push('/settings')}
              className="h-12 w-12 items-center justify-center rounded-full active:opacity-80"
            >
              <Avatar
                name={user?.displayName}
                email={user?.email}
                photoUrl={user?.photoUrl}
                size="sm"
              />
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
    </View>
  );
}
