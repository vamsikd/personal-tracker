import { ChevronRight, Settings, User, Users, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark, ProfileRow, Separator, Text } from '@/components/ui';
import { type ModuleKey, useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { useTheme } from '@/core/theme';
import { cn } from '@/core/utils';

import { REGISTERED_MODULES, type RegisteredModule } from './moduleRegistry';
import { getWorkspaceModeMeta, resolveWorkspaceMode } from './workspaceMode';

const DRAWER_WIDTH = 300;

export interface AppDrawerProps {
  visible: boolean;
  activeModule: ModuleKey;
  onClose: () => void;
  onSelectModule: (module: RegisteredModule) => void;
  onOpenSettings: () => void;
}

export function AppDrawer({
  visible,
  activeModule,
  onClose,
  onSelectModule,
  onOpenSettings,
}: AppDrawerProps) {
  const insets = useSafeAreaInsets();
  const { palette, resolvedTheme } = useTheme();
  const { user } = useAuth();
  const { isOwner, getModuleAccess } = useAccess();

  const [isRendered, setIsRendered] = useState(visible);
  if (visible && !isRendered) {
    setIsRendered(true);
  }

  const [slideAnim] = useState(() => new Animated.Value(-DRAWER_WIDTH));
  const [fadeAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      slideAnim.setValue(-DRAWER_WIDTH);
      fadeAnim.setValue(0);

      const frameId = requestAnimationFrame(() => {
        Animated.parallel([
          Animated.timing(slideAnim, {
            toValue: 0,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start();
      });

      return () => cancelAnimationFrame(frameId);
    }

    if (!isRendered) {
      return;
    }

    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: -DRAWER_WIDTH,
        duration: 210,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setIsRendered(false);
      }
    });
  }, [fadeAnim, isRendered, slideAnim, visible]);

  const visibleModules = REGISTERED_MODULES.filter(
    (mod) => getModuleAccess(mod.key).permission !== 'none',
  );

  if (!isRendered) {
    return null;
  }

  return (
    <Modal
      visible={isRendered}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View className="flex-1 flex-row">
        <Animated.View
          style={{ opacity: fadeAnim }}
          className="absolute bottom-0 left-0 right-0 top-0 bg-black/60"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close navigation menu"
            onPress={onClose}
            className="flex-1"
          />
        </Animated.View>

        <Animated.View
          style={{
            width: DRAWER_WIDTH,
            paddingTop: insets.top + 8,
            paddingBottom: Math.max(insets.bottom, 16),
            transform: [{ translateX: slideAnim }],
          }}
          className="h-full border-r border-border bg-card"
        >
          <View className="flex-row items-center justify-between gap-2 px-4 pb-3">
            <View className="flex-row items-center gap-2.5">
              <BrandMark size="md" />
              <View>
                <Text variant="heading">Personal Tracker</Text>
                <Text variant="caption">Personal workspace</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close menu"
              onPress={onClose}
              className="h-12 w-12 items-center justify-center rounded-xl active:opacity-80"
            >
              <X size={20} color={palette.mutedForeground} />
            </Pressable>
          </View>

          <Separator />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open account settings"
            onPress={() => {
              onClose();
              onOpenSettings();
            }}
            className="px-4 py-2 active:opacity-80"
          >
            <ProfileRow
              name={user?.displayName}
              email={user?.email}
              photoUrl={user?.photoUrl}
              badgeLabel={isOwner ? 'Admin' : 'Member'}
              badgeVariant={isOwner ? 'primary' : 'default'}
              avatarSize="sm"
            />
          </Pressable>

          <Separator />

          <ScrollView contentContainerClassName="gap-1.5 px-3 py-3">
            <Text variant="caption" className="px-2 pb-1 font-medium">
              MODULES
            </Text>

            {visibleModules.length === 0 ? (
              <View className="rounded-xl bg-muted px-3 py-3">
                <Text variant="caption">No modules enabled for your account yet.</Text>
              </View>
            ) : (
              visibleModules.map((mod) => {
                const selected = mod.key === activeModule;
                const access = getModuleAccess(mod.key);
                const modeMeta = getWorkspaceModeMeta(
                  resolveWorkspaceMode(access),
                  access.spaceName,
                );
                const Icon = mod.Icon;

                const modeIconColor =
                  modeMeta.tone === 'primary'
                    ? palette.primary
                    : modeMeta.tone === 'warning'
                      ? palette.warning
                      : palette.mutedForeground;

                return (
                  <Pressable
                    key={mod.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      onClose();
                      onSelectModule(mod);
                    }}
                    className={cn(
                      'min-h-[48px] flex-row items-center gap-3 rounded-xl border px-3 py-2.5 active:opacity-80',
                      selected
                        ? 'border-primary-soft-border bg-primary-soft'
                        : 'border-transparent bg-transparent',
                    )}
                  >
                    <Icon
                      size={20}
                      color={selected ? palette.primary : palette.mutedForeground}
                    />
                    <View className="flex-1 gap-0.5">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text
                          variant="body"
                          numberOfLines={1}
                          className={cn(
                            'flex-1 font-medium',
                            selected
                              ? resolvedTheme === 'dark'
                                ? 'text-foreground'
                                : 'text-primary'
                              : 'text-foreground',
                          )}
                        >
                          {mod.title}
                        </Text>
                        {modeMeta.isShared ? (
                          <Users size={15} color={modeIconColor} />
                        ) : (
                          <User size={15} color={modeIconColor} />
                        )}
                      </View>
                      <Text variant="caption" numberOfLines={1}>
                        {modeMeta.isShared ? modeMeta.label : mod.subtitle}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <Separator />

          <View className="px-3 pt-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => {
                onClose();
                onOpenSettings();
              }}
              className="min-h-[48px] flex-row items-center gap-3 rounded-xl px-3 py-2 active:opacity-80"
            >
              <Settings size={20} color={palette.mutedForeground} />
              <View className="flex-1">
                <Text variant="body" className="font-medium">
                  Settings
                </Text>
                <Text variant="caption">Appearance, invites & sharing</Text>
              </View>
              <ChevronRight size={18} color={palette.mutedForeground} />
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
