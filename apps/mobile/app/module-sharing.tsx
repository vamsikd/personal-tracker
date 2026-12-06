import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowRight,
  Check,
  Eye,
  Inbox,
  Layers,
  Pencil,
  Send,
  Share2,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { getRegisteredModule } from '@/components/shell';
import {
  Badge,
  Button,
  Card,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  TabBar,
  TabContent,
  Text,
  TextField,
} from '@/components/ui';
import {
  KNOWN_MODULES,
  MODULE_LABELS,
  type ModuleKey,
  type ShareInviteDoc,
  type ShareRole,
  sharingRepository,
  useAccess,
} from '@/core/access';
import { useAuth } from '@/core/auth';
import { useTheme } from '@/core/theme';

const emailSchema = z.string().trim().email('Enter a valid Gmail / email address');

type SharingTab = 'share' | 'invites' | 'modules';

const TAB_ORDER: readonly SharingTab[] = ['share', 'invites', 'modules'];

function parseInitialTab(raw: string | string[] | undefined): SharingTab {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (candidate === 'share' || candidate === 'invites' || candidate === 'modules') {
    return candidate;
  }
  return 'share';
}

const SHARE_ROLE_OPTIONS: readonly {
  value: ShareRole;
  label: string;
  Icon: typeof Eye;
}[] = [
  { value: 'viewer', label: 'Viewer', Icon: Eye },
  { value: 'editor', label: 'Editor', Icon: Pencil },
];

export default function ModuleSharingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const queryClient = useQueryClient();
  const { palette } = useTheme();
  const { user } = useAuth();
  const {
    member,
    pendingIncomingShares,
    acceptIncomingShare,
    declineIncomingShare,
    refreshAccess,
  } = useAccess();

  const [activeTab, setActiveTab] = useState<SharingTab>(() => parseInitialTab(params.tab));
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [spaceNameInput, setSpaceNameInput] = useState('');
  const [selectedModule, setSelectedModule] = useState<ModuleKey>(KNOWN_MODULES[0]);
  const [selectedRole, setSelectedRole] = useState<ShareRole>('editor');

  const outgoingQuery = useQuery({
    queryKey: ['sharing', 'outgoing', user?.uid],
    queryFn: () => (user ? sharingRepository.listOutgoingShareInvites(user.uid) : Promise.resolve([])),
    enabled: Boolean(user),
  });

  const activeOutgoing = (outgoingQuery.data ?? []).filter(
    (item) => item.status === 'pending' || item.status === 'accepted',
  );
  const currentModuleSpaceName =
    activeOutgoing.find((item) => item.moduleKey === selectedModule && item.spaceName)?.spaceName ??
    '';

  const sendShareMutation = useMutation({
    mutationFn: async (toEmail: string) => {
      if (!user) {
        throw new Error('You must be signed in to share a module.');
      }
      const effectiveSpaceName = spaceNameInput.trim() || currentModuleSpaceName;
      return sharingRepository.sendShareInvite({
        fromUser: user,
        toEmail,
        moduleKey: selectedModule,
        role: selectedRole,
        spaceName: effectiveSpaceName,
      });
    },
    onSuccess: () => {
      setEmailInput('');
      setEmailError(null);
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
      void refreshAccess();
      setActiveTab('modules');
    },
  });

  const acceptMutation = useMutation({
    mutationFn: (invite: ShareInviteDoc) => acceptIncomingShare(invite),
    onSuccess: () => {
      void refreshAccess();
      setActiveTab('modules');
    },
  });

  const declineMutation = useMutation({
    mutationFn: (invite: ShareInviteDoc) => declineIncomingShare(invite),
  });

  const handleSendShare = () => {
    const parsed = emailSchema.safeParse(emailInput);
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? 'Invalid email');
      return;
    }
    const normalized = parsed.data.toLowerCase();
    if (user && normalized === user.email.trim().toLowerCase()) {
      setEmailError('You cannot share a module with yourself.');
      return;
    }
    setEmailError(null);
    sendShareMutation.mutate(normalized);
  };

  // Build unified list of shared modules (either shared by me OR shared with me)
  const sharedModuleCards = KNOWN_MODULES.flatMap((moduleKey) => {
    const incomingPointer = member?.sharedModules[moduleKey];
    const outgoingForModule = activeOutgoing.filter((item) => item.moduleKey === moduleKey);

    if (incomingPointer && incomingPointer.ownerUid !== user?.uid) {
      return [
        {
          moduleKey,
          roleLabel: incomingPointer.role === 'editor' ? 'Editor' : 'Read-only',
          roleVariant: (incomingPointer.role === 'editor' ? 'primary' : 'warning') as
            | 'primary'
            | 'warning',
          subtitle: incomingPointer.spaceName
            ? `${incomingPointer.spaceName} · Shared by ${incomingPointer.ownerEmail ?? 'owner'}`
            : `Shared by ${incomingPointer.ownerEmail ?? 'owner'}`,
        },
      ];
    }

    if (outgoingForModule.length > 0) {
      const acceptedCount = outgoingForModule.filter((i) => i.status === 'accepted').length;
      const pendingCount = outgoingForModule.filter((i) => i.status === 'pending').length;
      const spaceName = outgoingForModule.find((i) => i.spaceName)?.spaceName ?? null;
      const totalMembers = 1 + acceptedCount;
      const memberText = `${totalMembers} ${totalMembers === 1 ? 'member' : 'members'}`;
      const pendingText = pendingCount > 0 ? ` · ${pendingCount} pending` : '';
      const prefix = spaceName ? `${spaceName} · ` : '';

      return [
        {
          moduleKey,
          roleLabel: 'Owner',
          roleVariant: 'primary' as const,
          subtitle: `${prefix}${memberText}${pendingText}`,
        },
      ];
    }

    return [];
  });

  const mutationError =
    sendShareMutation.error ?? acceptMutation.error ?? declineMutation.error;

  const tabOptions = [
    {
      value: 'share' as const,
      label: 'Share',
      Icon: Share2,
    },
    {
      value: 'invites' as const,
      label: 'Invites',
      count: pendingIncomingShares.length,
      Icon: Inbox,
    },
    {
      value: 'modules' as const,
      label: 'Modules',
      count: sharedModuleCards.length,
      Icon: Layers,
    },
  ];

  const roleOptions = SHARE_ROLE_OPTIONS.map(({ value, label, Icon }) => ({
    value,
    label,
    renderIcon: (selected: boolean) => (
      <Icon size={14} color={selected ? palette.primary : palette.mutedForeground} />
    ),
  }));

  const moduleOptions = KNOWN_MODULES.map((key) => {
    const modMeta = getRegisteredModule(key);
    const ModIcon = modMeta?.Icon;
    return {
      value: key,
      label: modMeta?.title ?? MODULE_LABELS[key],
      renderIcon: ModIcon
        ? (selected: boolean) => (
            <ModIcon size={14} color={selected ? palette.primary : palette.mutedForeground} />
          )
        : undefined,
    };
  });

  const activeTabIndex = TAB_ORDER.indexOf(activeTab);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScreenHeader
          title="Module Sharing"
          subtitle="Share modules and manage members"
          onBack={() => router.back()}
          backLabel="Back to settings"
        />

        <TabBar
          accessibilityLabel="Module sharing tabs"
          value={activeTab}
          onChange={setActiveTab}
          options={tabOptions}
        />

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-3 px-4 pb-8 pt-3"
        >
          {mutationError ? (
            <ErrorBanner
              message={
                mutationError instanceof Error ? mutationError.message : 'Action failed.'
              }
            />
          ) : null}

          <TabContent activeIndex={activeTabIndex}>
            {activeTab === 'share' ? (
              <SectionCard
                title="Share a Module"
                icon={<Share2 size={17} color={palette.primary} />}
              >
                <Text variant="caption">
                  Share one of your modules with another onboarded user. They must accept before
                  seeing your data; unshared modules stay private.
                </Text>

                <TextField
                  label="Recipient email address"
                  value={emailInput}
                  onChangeText={(text) => {
                    setEmailInput(text);
                    if (emailError) {
                      setEmailError(null);
                    }
                  }}
                  placeholder="name@gmail.com"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  error={emailError}
                />

                <TextField
                  label="Family / shared name (optional)"
                  value={spaceNameInput}
                  onChangeText={setSpaceNameInput}
                  placeholder={currentModuleSpaceName || 'e.g., Home, Family'}
                  maxLength={40}
                />

                <View className="gap-2">
                  <Text variant="caption" className="font-medium">
                    Module
                  </Text>
                  <SegmentedControl
                    accessibilityLabel="Select module to share"
                    value={selectedModule}
                    onChange={setSelectedModule}
                    options={moduleOptions}
                  />
                </View>

                <View className="gap-2">
                  <Text variant="caption" className="font-medium">
                    Permission
                  </Text>
                  <SegmentedControl
                    accessibilityLabel="Select permission level"
                    value={selectedRole}
                    onChange={setSelectedRole}
                    options={roleOptions}
                  />
                </View>

                <Button
                  label={sendShareMutation.isPending ? 'Sharing...' : 'Send Share Invite'}
                  disabled={sendShareMutation.isPending}
                  leftIcon={<Send size={16} color={palette.primaryForeground} />}
                  rightIcon={<ArrowRight size={16} color={palette.primaryForeground} />}
                  onPress={handleSendShare}
                />
              </SectionCard>
            ) : activeTab === 'invites' ? (
              pendingIncomingShares.length === 0 ? (
                <EmptyState
                  icon={<Inbox size={22} color={palette.primary} />}
                  title="No incoming share invites"
                  description="When someone shares a module with you, you can accept or decline it here."
                />
              ) : (
                <SectionCard
                  title="Incoming Share Invites"
                  icon={<Inbox size={16} color={palette.primary} />}
                  count={pendingIncomingShares.length}
                  compact
                >
                  <View className="gap-3 pt-1">
                    {pendingIncomingShares.map((invite) => (
                      <React.Fragment key={invite.id}>
                        <Separator />
                        <View className="gap-2.5">
                          <View className="flex-row items-start justify-between gap-2">
                            <View className="flex-1 gap-0.5">
                              <Text variant="body" className="font-medium">
                                {invite.spaceName
                                  ? `${invite.spaceName} · ${MODULE_LABELS[invite.moduleKey]}`
                                  : MODULE_LABELS[invite.moduleKey]}
                              </Text>
                              <Text variant="caption">
                                From{' '}
                                {invite.fromDisplayName
                                  ? `${invite.fromDisplayName} (${invite.fromEmail})`
                                  : invite.fromEmail}
                              </Text>
                            </View>
                            <Badge
                              label={invite.role === 'editor' ? 'Editor' : 'Read-only'}
                              variant={invite.role === 'editor' ? 'primary' : 'warning'}
                            />
                          </View>

                          <Text variant="caption">
                            Accepting switches {MODULE_LABELS[invite.moduleKey]} to their shared
                            space. Your personal entries remain safe if you leave later.
                          </Text>

                          <View className="flex-row gap-2">
                            <View className="flex-1">
                              <Button
                                label={acceptMutation.isPending ? 'Accepting...' : 'Accept'}
                                disabled={acceptMutation.isPending || declineMutation.isPending}
                                leftIcon={<Check size={16} color={palette.primaryForeground} />}
                                onPress={() => acceptMutation.mutate(invite)}
                              />
                            </View>
                            <View className="flex-1">
                              <Button
                                label="Decline"
                                variant="secondary"
                                disabled={acceptMutation.isPending || declineMutation.isPending}
                                leftIcon={<X size={16} color={palette.secondaryForeground} />}
                                onPress={() => declineMutation.mutate(invite)}
                              />
                            </View>
                          </View>
                        </View>
                      </React.Fragment>
                    ))}
                  </View>
                </SectionCard>
              )
            ) : outgoingQuery.isLoading ? (
              <CardSkeleton />
            ) : outgoingQuery.error ? (
              <ErrorBanner
                message="Could not load shared modules."
                onRetry={() => void outgoingQuery.refetch()}
              />
            ) : sharedModuleCards.length === 0 ? (
              <EmptyState
                icon={<Layers size={22} color={palette.primary} />}
                title="No shared modules yet"
                description="Modules you share with others or accept from family will appear here."
                actionLabel="Share a Module"
                onAction={() => setActiveTab('share')}
              />
            ) : (
              <View className="gap-2.5">
                {sharedModuleCards.map((item) => {
                  const modMeta = getRegisteredModule(item.moduleKey);
                  const ModIcon = modMeta?.Icon;
                  return (
                    <Card key={item.moduleKey} className="px-3 py-1.5">
                      <ListRow
                        icon={ModIcon ? <ModIcon size={16} color={palette.primary} /> : undefined}
                        iconContainer
                        title={modMeta?.title ?? MODULE_LABELS[item.moduleKey]}
                        subtitle={item.subtitle}
                        rightSlot={<Badge label={item.roleLabel} variant={item.roleVariant} />}
                        showChevron
                        onPress={() =>
                          router.push({
                            pathname: '/module-members',
                            params: { moduleKey: item.moduleKey },
                          })
                        }
                      />
                    </Card>
                  );
                })}
              </View>
            )}
          </TabContent>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
