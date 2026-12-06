import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Check,
  Eye,
  Inbox,
  LogOut,
  Pencil,
  Send,
  Share2,
  Users,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { CardSkeleton, ConfirmDialog, ErrorBanner } from '@/components/feedback';
import { getRegisteredModule } from '@/components/shell';
import {
  Badge,
  Button,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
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
  const queryClient = useQueryClient();
  const { palette } = useTheme();
  const { user } = useAuth();
  const {
    member,
    pendingIncomingShares,
    acceptIncomingShare,
    declineIncomingShare,
    leaveSharedModule,
    refreshAccess,
  } = useAccess();

  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [spaceNameInput, setSpaceNameInput] = useState('');
  const [renameSpaceInput, setRenameSpaceInput] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<ModuleKey>(KNOWN_MODULES[0]);
  const [selectedRole, setSelectedRole] = useState<ShareRole>('editor');
  const [shareToRevoke, setShareToRevoke] = useState<ShareInviteDoc | null>(null);
  const [moduleToLeave, setModuleToLeave] = useState<ModuleKey | null>(null);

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
    },
  });

  const updateSpaceNameMutation = useMutation({
    mutationFn: async (nextName: string) => {
      if (!user) {
        throw new Error('Missing signed-in user.');
      }
      await sharingRepository.updateOutgoingSpaceName({
        ownerUid: user.uid,
        invites: activeOutgoing,
        moduleKey: selectedModule,
        spaceName: nextName,
      });
    },
    onSuccess: () => {
      setRenameSpaceInput(null);
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
      void refreshAccess();
    },
  });

  const acceptMutation = useMutation({
    mutationFn: (invite: ShareInviteDoc) => acceptIncomingShare(invite),
    onSuccess: () => {
      void refreshAccess();
    },
  });

  const declineMutation = useMutation({
    mutationFn: (invite: ShareInviteDoc) => declineIncomingShare(invite),
  });

  const updateRoleMutation = useMutation({
    mutationFn: async (params: { invite: ShareInviteDoc; role: ShareRole }) => {
      if (!user) {
        throw new Error('Missing signed-in user.');
      }
      await sharingRepository.updateOutgoingShareRole({
        ownerUid: user.uid,
        invite: params.invite,
        role: params.role,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
    },
  });

  const revokeOutgoingMutation = useMutation({
    mutationFn: async (invite: ShareInviteDoc) => {
      if (!user) {
        throw new Error('Missing signed-in user.');
      }
      await sharingRepository.revokeOutgoingShare({ ownerUid: user.uid, invite });
    },
    onSuccess: () => {
      setShareToRevoke(null);
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
      void refreshAccess();
    },
  });

  const leaveMutation = useMutation({
    mutationFn: (moduleKey: ModuleKey) => leaveSharedModule(moduleKey),
    onSuccess: () => {
      setModuleToLeave(null);
    },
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

  const sharedWithMeEntries = KNOWN_MODULES.flatMap((moduleKey) => {
    const pointer = member?.sharedModules[moduleKey];
    if (!pointer || pointer.ownerUid === user?.uid) {
      return [];
    }
    return [{ moduleKey, pointer }];
  });

  const mutationError =
    sendShareMutation.error ??
    updateSpaceNameMutation.error ??
    acceptMutation.error ??
    declineMutation.error ??
    updateRoleMutation.error ??
    revokeOutgoingMutation.error ??
    leaveMutation.error;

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

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScreenHeader
          title="Module Sharing"
          subtitle="Collaborate on specific modules"
          onBack={() => router.back()}
          backLabel="Back to settings"
          bordered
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

          <SectionCard
            title="Incoming Share Invites"
            icon={<Inbox size={16} color={palette.primary} />}
            count={pendingIncomingShares.length}
            compact
          >
            {pendingIncomingShares.length === 0 ? (
              <Text variant="caption">No incoming share invites right now.</Text>
            ) : (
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
                            From {invite.fromDisplayName ? `${invite.fromDisplayName} (${invite.fromEmail})` : invite.fromEmail}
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
            )}
          </SectionCard>

          <SectionCard
            title="Share a Module"
            icon={<Share2 size={18} color={palette.primary} />}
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

          <SectionCard
            title="Shared With Me"
            icon={<Users size={16} color={palette.primary} />}
            count={sharedWithMeEntries.length}
            compact
          >
            {sharedWithMeEntries.length === 0 ? (
              <Text variant="caption">
                You are currently using your own personal workspace for all modules.
              </Text>
            ) : (
              <View className="gap-3 pt-1">
                {sharedWithMeEntries.map(({ moduleKey, pointer }) => {
                  const modMeta = getRegisteredModule(moduleKey);
                  const ModIcon = modMeta?.Icon;
                  return (
                    <React.Fragment key={moduleKey}>
                      <Separator />
                      <View className="gap-2.5">
                        <ListRow
                          icon={
                            ModIcon ? <ModIcon size={16} color={palette.primary} /> : undefined
                          }
                          iconContainer
                          title={modMeta?.title ?? MODULE_LABELS[moduleKey]}
                          subtitle={
                            pointer.spaceName
                              ? `${pointer.spaceName}${pointer.ownerEmail ? ` · ${pointer.ownerEmail}` : ''}`
                              : pointer.ownerEmail
                                ? `Shared by ${pointer.ownerEmail}`
                                : 'Shared workspace'
                          }
                          rightSlot={
                            <Badge
                              label={pointer.role === 'editor' ? 'Editor' : 'Read-only'}
                              variant={pointer.role === 'editor' ? 'primary' : 'warning'}
                            />
                          }
                        />
                        <Button
                          label="Leave Shared Module"
                          variant="secondary"
                          leftIcon={<LogOut size={16} color={palette.secondaryForeground} />}
                          onPress={() => setModuleToLeave(moduleKey)}
                        />
                      </View>
                    </React.Fragment>
                  );
                })}
              </View>
            )}
          </SectionCard>

          <SectionCard
            title="Shared By Me"
            icon={<Send size={16} color={palette.primary} />}
            count={activeOutgoing.length}
            compact
          >
            {outgoingQuery.isLoading ? (
              <CardSkeleton />
            ) : outgoingQuery.error ? (
              <ErrorBanner
                message="Could not load modules you have shared."
                onRetry={() => void outgoingQuery.refetch()}
              />
            ) : activeOutgoing.length === 0 ? (
              <Text variant="caption">You haven&apos;t shared any modules yet.</Text>
            ) : (
              <View className="gap-3 pt-1">
                <Separator />
                <View className="gap-2">
                  <TextField
                    label={`${MODULE_LABELS[selectedModule]} shared name (optional)`}
                    value={renameSpaceInput ?? currentModuleSpaceName}
                    onChangeText={setRenameSpaceInput}
                    placeholder="e.g., Home, Family"
                    maxLength={40}
                  />
                  {renameSpaceInput !== null &&
                  renameSpaceInput.trim() !== currentModuleSpaceName ? (
                    <Button
                      label={updateSpaceNameMutation.isPending ? 'Saving name...' : 'Save Shared Name'}
                      variant="secondary"
                      disabled={updateSpaceNameMutation.isPending}
                      onPress={() => updateSpaceNameMutation.mutate(renameSpaceInput)}
                    />
                  ) : null}
                </View>

                {activeOutgoing.map((invite) => (
                  <React.Fragment key={invite.id}>
                    <Separator />
                    <View className="gap-2.5">
                      <View className="flex-row items-start justify-between gap-2">
                        <View className="flex-1 gap-0.5">
                          <Text variant="body" className="font-medium">
                            {invite.toEmailLower}
                          </Text>
                          <Text variant="caption">{MODULE_LABELS[invite.moduleKey]}</Text>
                        </View>
                        <Badge
                          label={invite.status === 'accepted' ? 'Active' : 'Pending'}
                          variant={invite.status === 'accepted' ? 'success' : 'warning'}
                        />
                      </View>

                      <SegmentedControl
                        accessibilityLabel={`Role for ${invite.toEmailLower}`}
                        value={invite.role}
                        disabled={updateRoleMutation.isPending}
                        onChange={(role) => updateRoleMutation.mutate({ invite, role })}
                        options={roleOptions}
                      />

                      <Button
                        label={invite.status === 'accepted' ? 'Stop Sharing' : 'Cancel Share Invite'}
                        variant="destructive"
                        onPress={() => setShareToRevoke(invite)}
                      />
                    </View>
                  </React.Fragment>
                ))}
              </View>
            )}
          </SectionCard>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={shareToRevoke !== null}
        title="Stop sharing module?"
        description={`Remove ${shareToRevoke?.toEmailLower ?? ''}'s access to your ${shareToRevoke ? MODULE_LABELS[shareToRevoke.moduleKey] : 'module'}? They will return to their own personal workspace.`}
        confirmLabel="Stop Sharing"
        destructive
        onCancel={() => setShareToRevoke(null)}
        onConfirm={() => {
          if (shareToRevoke) {
            revokeOutgoingMutation.mutate(shareToRevoke);
          }
        }}
      />

      <ConfirmDialog
        visible={moduleToLeave !== null}
        title="Leave shared module?"
        description={`Leave the shared ${moduleToLeave ? MODULE_LABELS[moduleToLeave] : 'module'} and switch back to your own personal workspace?`}
        confirmLabel="Leave"
        destructive
        onCancel={() => setModuleToLeave(null)}
        onConfirm={() => {
          if (moduleToLeave) {
            leaveMutation.mutate(moduleToLeave);
          }
        }}
      />
    </SafeAreaView>
  );
}
