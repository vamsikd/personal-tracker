import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Eye, LogOut, Pencil, Tag, Trash2, Users } from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  getRegisteredModule,
  getWorkspaceModeMeta,
  resolveWorkspaceMode,
} from '@/components/shell';
import {
  Button,
  ProfileRow,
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

const SHARE_ROLE_OPTIONS: readonly {
  value: ShareRole;
  label: string;
  Icon: typeof Eye;
}[] = [
  { value: 'viewer', label: 'Viewer', Icon: Eye },
  { value: 'editor', label: 'Editor', Icon: Pencil },
];

function parseModuleKey(raw: string | string[] | undefined): ModuleKey | null {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (candidate && (KNOWN_MODULES as readonly string[]).includes(candidate)) {
    return candidate as ModuleKey;
  }
  return null;
}

export default function ModuleMembersScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { palette } = useTheme();
  const { user } = useAuth();
  const { member, getModuleAccess, leaveSharedModule, refreshAccess } = useAccess();
  const params = useLocalSearchParams<{ moduleKey?: string }>();
  const moduleKey = parseModuleKey(params.moduleKey);

  const [renameSpaceInput, setRenameSpaceInput] = useState<string | null>(null);
  const [shareToRemove, setShareToRemove] = useState<ShareInviteDoc | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const incomingPointer = moduleKey ? member?.sharedModules[moduleKey] : undefined;
  const isRecipient = Boolean(incomingPointer && incomingPointer.ownerUid !== user?.uid);

  const outgoingQuery = useQuery({
    queryKey: ['sharing', 'outgoing', user?.uid],
    queryFn: () => (user ? sharingRepository.listOutgoingShareInvites(user.uid) : Promise.resolve([])),
    enabled: Boolean(user && moduleKey && !isRecipient),
  });

  const ownerGrantsQuery = useQuery({
    queryKey: ['sharing', 'owner-grants', user?.uid, moduleKey],
    queryFn: () =>
      user && moduleKey
        ? sharingRepository.listModuleGrantMembers(user.uid, moduleKey)
        : Promise.resolve([]),
    enabled: Boolean(user && moduleKey && !isRecipient),
  });

  const rosterQuery = useQuery({
    queryKey: ['sharing', 'roster', incomingPointer?.ownerUid, moduleKey],
    queryFn: () =>
      incomingPointer && moduleKey
        ? sharingRepository.listModuleGrantMembers(incomingPointer.ownerUid, moduleKey)
        : Promise.resolve([]),
    enabled: Boolean(incomingPointer && moduleKey && isRecipient),
  });

  const ownerGrantByUid = new Map(
    (ownerGrantsQuery.data ?? []).map((entry) => [entry.uid, entry]),
  );

  const moduleOutgoing = (outgoingQuery.data ?? []).filter(
    (item) =>
      item.moduleKey === moduleKey && (item.status === 'accepted' || item.status === 'pending'),
  );
  const currentSpaceName = moduleOutgoing.find((item) => item.spaceName)?.spaceName ?? '';

  const updateSpaceNameMutation = useMutation({
    mutationFn: async (nextName: string) => {
      if (!user || !moduleKey) {
        throw new Error('Missing user or module.');
      }
      await sharingRepository.updateOutgoingSpaceName({
        ownerUid: user.uid,
        invites: moduleOutgoing,
        moduleKey,
        spaceName: nextName,
      });
    },
    onSuccess: () => {
      setRenameSpaceInput(null);
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
      void refreshAccess();
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: async (args: { invite: ShareInviteDoc; role: ShareRole }) => {
      if (!user) {
        throw new Error('Missing user.');
      }
      await sharingRepository.updateOutgoingShareRole({
        ownerUid: user.uid,
        invite: args.invite,
        role: args.role,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (invite: ShareInviteDoc) => {
      if (!user) {
        throw new Error('Missing user.');
      }
      await sharingRepository.revokeOutgoingShare({ ownerUid: user.uid, invite });
    },
    onSuccess: () => {
      setShareToRemove(null);
      void queryClient.invalidateQueries({ queryKey: ['sharing', 'outgoing', user?.uid] });
      void queryClient.invalidateQueries({
        queryKey: ['sharing', 'owner-grants', user?.uid, moduleKey],
      });
      void refreshAccess();
    },
  });

  const leaveMutation = useMutation({
    mutationFn: async () => {
      if (!moduleKey) {
        return;
      }
      await leaveSharedModule(moduleKey);
    },
    onSuccess: () => {
      setConfirmLeave(false);
      router.back();
    },
  });

  if (!moduleKey) {
    return (
      <SafeAreaView className="flex-1 bg-background px-4 py-6">
        <EmptyState
          title="Module not found"
          description="Select a shared module from Module Sharing."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }

  const modMeta = getRegisteredModule(moduleKey);
  const access = getModuleAccess(moduleKey);
  const modeMeta = getWorkspaceModeMeta(resolveWorkspaceMode(access), access.spaceName);

  const mutationError =
    updateSpaceNameMutation.error ??
    updateRoleMutation.error ??
    removeMemberMutation.error ??
    leaveMutation.error;

  const roleOptions = SHARE_ROLE_OPTIONS.map(({ value, label, Icon }) => ({
    value,
    label,
    renderIcon: (selected: boolean) => (
      <Icon size={14} color={selected ? palette.primary : palette.mutedForeground} />
    ),
  }));

  const ownerMemberCount = 1 + moduleOutgoing.length;
  const recipientMemberCount = 1 + (rosterQuery.data?.length ?? 0);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScreenHeader
          title={modMeta?.title ?? MODULE_LABELS[moduleKey]}
          subtitle={modeMeta.label}
          onBack={() => router.back()}
          backLabel="Back to module sharing"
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

          {!isRecipient ? (
            <>
              {moduleOutgoing.length > 0 ? (
                <SectionCard
                  title="Shared Name"
                  icon={<Tag size={16} color={palette.primary} />}
                  compact
                >
                  <TextField
                    label="Family / shared name (optional)"
                    value={renameSpaceInput ?? currentSpaceName}
                    onChangeText={setRenameSpaceInput}
                    placeholder="e.g., Home, Family"
                    maxLength={40}
                  />
                  {renameSpaceInput !== null &&
                  renameSpaceInput.trim() !== currentSpaceName ? (
                    <Button
                      label={
                        updateSpaceNameMutation.isPending ? 'Saving name...' : 'Save Shared Name'
                      }
                      variant="secondary"
                      disabled={updateSpaceNameMutation.isPending}
                      onPress={() => updateSpaceNameMutation.mutate(renameSpaceInput)}
                    />
                  ) : null}
                </SectionCard>
              ) : null}

              <SectionCard
                title="Members"
                icon={<Users size={16} color={palette.primary} />}
                count={ownerMemberCount}
                compact
              >
                {outgoingQuery.isLoading ? (
                  <CardSkeleton />
                ) : outgoingQuery.error ? (
                  <ErrorBanner
                    message="Could not load module members."
                    onRetry={() => void outgoingQuery.refetch()}
                  />
                ) : (
                  <View className="gap-3 pt-1">
                    <Separator />
                    <ProfileRow
                      name={user?.displayName ? `${user.displayName} (You)` : 'You'}
                      email={user?.email}
                      photoUrl={user?.photoUrl}
                      badgeLabel="Owner"
                      badgeVariant="primary"
                      avatarSize="sm"
                    />

                    {moduleOutgoing.length === 0 ? (
                      <>
                        <Separator />
                        <Text variant="caption">
                          No other members yet. Use the Share tab to invite family members to this
                          module.
                        </Text>
                      </>
                    ) : (
                      moduleOutgoing.map((invite) => {
                        const liveGrant = invite.toUid ? ownerGrantByUid.get(invite.toUid) : undefined;
                        const memberName = liveGrant?.displayName ?? invite.toDisplayName;
                        const memberPhoto = liveGrant?.photoUrl ?? invite.toPhotoUrl;
                        return (
                          <React.Fragment key={invite.id}>
                            <Separator />
                            <View className="gap-2.5">
                              <ProfileRow
                                name={memberName ?? invite.toEmailLower}
                                email={
                                  memberName
                                    ? invite.toEmailLower
                                    : invite.status === 'accepted'
                                      ? 'Active member'
                                      : 'Pending acceptance'
                                }
                                photoUrl={memberPhoto}
                                badgeLabel={invite.status === 'accepted' ? 'Active' : 'Pending'}
                                badgeVariant={invite.status === 'accepted' ? 'success' : 'warning'}
                                avatarSize="sm"
                              />

                              <SegmentedControl
                                accessibilityLabel={`Permission for ${memberName ?? invite.toEmailLower}`}
                                value={invite.role}
                                disabled={updateRoleMutation.isPending}
                                onChange={(role) => updateRoleMutation.mutate({ invite, role })}
                                options={roleOptions}
                              />

                              <Button
                                label={
                                  invite.status === 'accepted'
                                    ? 'Remove Member'
                                    : 'Cancel Share Invite'
                                }
                                variant="destructive"
                                leftIcon={<Trash2 size={15} color={palette.destructiveForeground} />}
                                onPress={() => setShareToRemove(invite)}
                              />
                            </View>
                          </React.Fragment>
                        );
                      })
                    )}
                  </View>
                )}
              </SectionCard>
            </>
          ) : (
            <>
              <SectionCard
                title="Members"
                icon={<Users size={16} color={palette.primary} />}
                count={recipientMemberCount}
                compact
              >
                {rosterQuery.isLoading ? (
                  <CardSkeleton />
                ) : rosterQuery.error ? (
                  <ErrorBanner
                    message="Could not load shared module members."
                    onRetry={() => void rosterQuery.refetch()}
                  />
                ) : (
                  <View className="gap-3 pt-1">
                    <Separator />
                    <ProfileRow
                      name={
                        incomingPointer?.ownerDisplayName ??
                        incomingPointer?.ownerEmail ??
                        'Module Owner'
                      }
                      email={incomingPointer?.ownerEmail ?? 'Module owner'}
                      photoUrl={incomingPointer?.ownerPhotoUrl}
                      badgeLabel="Owner"
                      badgeVariant="primary"
                      avatarSize="sm"
                    />

                    {(rosterQuery.data ?? []).map((entry) => {
                      const isSelf = entry.uid === user?.uid;
                      const baseName = entry.displayName ?? entry.email;
                      return (
                        <React.Fragment key={entry.uid}>
                          <Separator />
                          <ProfileRow
                            name={isSelf ? `${baseName} (You)` : baseName}
                            email={
                              entry.displayName
                                ? entry.email
                                : isSelf
                                  ? 'Your access level'
                                  : 'Shared member'
                            }
                            photoUrl={entry.photoUrl}
                            badgeLabel={entry.role === 'editor' ? 'Editor' : 'Read-only'}
                            badgeVariant={entry.role === 'editor' ? 'primary' : 'warning'}
                            avatarSize="sm"
                          />
                        </React.Fragment>
                      );
                    })}
                  </View>
                )}
              </SectionCard>

              <Button
                label="Leave Shared Module"
                variant="destructive"
                leftIcon={<LogOut size={16} color={palette.destructiveForeground} />}
                onPress={() => setConfirmLeave(true)}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={shareToRemove !== null}
        title="Remove member?"
        description={`Remove ${shareToRemove?.toEmailLower ?? ''} from ${MODULE_LABELS[moduleKey]}? They will return to their own personal workspace.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setShareToRemove(null)}
        onConfirm={() => {
          if (shareToRemove) {
            removeMemberMutation.mutate(shareToRemove);
          }
        }}
      />

      <ConfirmDialog
        visible={confirmLeave}
        title="Leave shared module?"
        description={`Leave ${MODULE_LABELS[moduleKey]} and return to your own personal workspace? Your prior personal entries remain untouched.`}
        confirmLabel="Leave"
        destructive
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => leaveMutation.mutate()}
      />
    </SafeAreaView>
  );
}
