import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Ban,
  Clock,
  Eye,
  Mail,
  MailPlus,
  Pencil,
  Trash2,
  Users,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { CardSkeleton, ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import { getRegisteredModule } from '@/components/shell';
import {
  Badge,
  Button,
  ListRow,
  ProfileRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
  TextField,
} from '@/components/ui';
import {
  accessRepository,
  KNOWN_MODULES,
  type MemberDoc,
  MODULE_LABELS,
  type ModuleKey,
  type ModuleRolesMap,
  setModuleRole,
  type ShareRole,
  useAccess,
} from '@/core/access';
import { useTheme } from '@/core/theme';

const emailSchema = z.string().trim().email('Enter a valid Gmail / email address');

const ROLE_OPTIONS: readonly {
  value: ShareRole | 'none';
  label: string;
  Icon: typeof Eye;
}[] = [
  { value: 'none', label: 'None', Icon: Ban },
  { value: 'viewer', label: 'Viewer', Icon: Eye },
  { value: 'editor', label: 'Editor', Icon: Pencil },
];

export default function AccessFamilyScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { palette } = useTheme();
  const { isOwner, ownerUid } = useAccess();

  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [inviteModules, setInviteModules] = useState<ModuleRolesMap>({ expenses: 'editor' });
  const [inviteToDelete, setInviteToDelete] = useState<string | null>(null);
  const [memberToRevoke, setMemberToRevoke] = useState<MemberDoc | null>(null);

  const invitesQuery = useQuery({
    queryKey: ['access', 'invites'],
    queryFn: () => accessRepository.listInvites(),
    enabled: isOwner,
  });

  const membersQuery = useQuery({
    queryKey: ['access', 'members'],
    queryFn: () => accessRepository.listMembers(),
    enabled: isOwner,
  });

  const upsertInviteMutation = useMutation({
    mutationFn: async () => {
      if (!ownerUid) {
        throw new Error('Missing owner UID.');
      }
      return accessRepository.upsertInvite({
        email: emailInput,
        ownerUid,
        modules: inviteModules,
      });
    },
    onSuccess: () => {
      setEmailInput('');
      setEmailError(null);
      void queryClient.invalidateQueries({ queryKey: ['access', 'invites'] });
    },
  });

  const deleteInviteMutation = useMutation({
    mutationFn: (emailLower: string) => accessRepository.deleteInvite(emailLower),
    onSuccess: () => {
      setInviteToDelete(null);
      void queryClient.invalidateQueries({ queryKey: ['access', 'invites'] });
    },
  });

  const updateMemberRoleMutation = useMutation({
    mutationFn: async (params: {
      member: MemberDoc;
      moduleKey: ModuleKey;
      role: ShareRole | 'none';
    }) => {
      if (!ownerUid) {
        throw new Error('Missing owner UID.');
      }
      const currentRoles: ModuleRolesMap = {};
      for (const key of KNOWN_MODULES) {
        const ptr = params.member.sharedModules[key];
        if (ptr) {
          currentRoles[key] = ptr.role;
        }
      }
      const nextModules = setModuleRole(currentRoles, params.moduleKey, params.role);
      await accessRepository.updateMemberGrants({
        ownerUid,
        member: params.member,
        modules: nextModules,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['access', 'members'] });
    },
  });

  const revokeMemberMutation = useMutation({
    mutationFn: async (member: MemberDoc) => {
      if (!ownerUid) {
        throw new Error('Missing owner UID.');
      }
      await accessRepository.revokeMember({ ownerUid, member });
    },
    onSuccess: () => {
      setMemberToRevoke(null);
      void queryClient.invalidateQueries({ queryKey: ['access', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['access', 'invites'] });
    },
  });

  if (!isOwner) {
    return (
      <SafeAreaView className="flex-1 bg-background px-4 py-6">
        <EmptyState
          title="Owner Access Required"
          description="Only the workspace owner can manage family access."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }

  const handleAddInvite = () => {
    const parsed = emailSchema.safeParse(emailInput);
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? 'Invalid email');
      return;
    }
    setEmailError(null);
    upsertInviteMutation.mutate();
  };

  const nonOwnerMembers = (membersQuery.data ?? []).filter((m) => m.uid !== ownerUid);
  const mutationError =
    upsertInviteMutation.error ??
    deleteInviteMutation.error ??
    updateMemberRoleMutation.error ??
    revokeMemberMutation.error;

  const roleOptions = ROLE_OPTIONS.map(({ value, label, Icon }) => ({
    value,
    label,
    renderIcon: (selected: boolean) => (
      <Icon size={14} color={selected ? palette.primary : palette.mutedForeground} />
    ),
  }));

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScreenHeader
          title="Family & Access"
          subtitle="Manage members and permissions"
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
            title="Invite Member"
            icon={<MailPlus size={18} color={palette.primary} />}
          >
            <TextField
              label="Email address"
              value={emailInput}
              onChangeText={setEmailInput}
              placeholder="name@gmail.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              error={emailError}
            />

            <View className="gap-2">
              <Text variant="caption" className="font-medium">
                Module Access
              </Text>
              {KNOWN_MODULES.map((moduleKey) => {
                const currentRole = inviteModules[moduleKey] ?? 'none';
                const modMeta = getRegisteredModule(moduleKey);
                const ModIcon = modMeta?.Icon;
                return (
                  <View key={moduleKey} className="gap-2">
                    <View className="flex-row items-center gap-2">
                      {ModIcon ? <ModIcon size={15} color={palette.primary} /> : null}
                      <Text variant="body" className="font-medium">
                        {modMeta?.title ?? MODULE_LABELS[moduleKey]}
                      </Text>
                    </View>
                    <SegmentedControl
                      accessibilityLabel={`${MODULE_LABELS[moduleKey]} invite role`}
                      value={currentRole}
                      onChange={(role) =>
                        setInviteModules((prev) => setModuleRole(prev, moduleKey, role))
                      }
                      options={roleOptions}
                    />
                  </View>
                );
              })}
            </View>

            <Button
              label={upsertInviteMutation.isPending ? 'Sending invite...' : 'Send Invite'}
              disabled={upsertInviteMutation.isPending}
              leftIcon={<Mail size={17} color={palette.primaryForeground} />}
              rightIcon={<ArrowRight size={17} color={palette.primaryForeground} />}
              onPress={handleAddInvite}
            />
          </SectionCard>

          <SectionCard
            title="Pending Invites"
            icon={<Clock size={16} color={palette.primary} />}
            count={invitesQuery.data?.length ?? 0}
            compact
          >
            {invitesQuery.isLoading ? (
              <CardSkeleton />
            ) : invitesQuery.error ? (
              <ErrorBanner
                message="Could not load pending invites."
                onRetry={() => void invitesQuery.refetch()}
              />
            ) : (invitesQuery.data?.length ?? 0) === 0 ? (
              <Text variant="caption">No pending invites.</Text>
            ) : (
              <View className="gap-2.5 pt-1">
                {invitesQuery.data?.map((invite) => (
                  <React.Fragment key={invite.emailLower}>
                    <Separator />
                    <ListRow
                      icon={<Mail size={15} color={palette.primary} />}
                      iconContainer
                      title={invite.emailLower}
                      rightSlot={
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove invite for ${invite.emailLower}`}
                          onPress={() => setInviteToDelete(invite.emailLower)}
                          className="h-9 w-9 items-center justify-center rounded-full bg-muted active:opacity-80"
                        >
                          <Trash2 size={15} color={palette.destructive} />
                        </Pressable>
                      }
                    >
                      <View className="flex-row flex-wrap gap-1.5 pt-1">
                        {KNOWN_MODULES.map((key) => {
                          const role = invite.modules[key];
                          return role ? (
                            <Badge
                              key={key}
                              label={`${MODULE_LABELS[key]}: ${role}`}
                              variant="default"
                            />
                          ) : null;
                        })}
                      </View>
                    </ListRow>
                  </React.Fragment>
                ))}
              </View>
            )}
          </SectionCard>

          <SectionCard
            title="Onboarded Members"
            icon={<Users size={16} color={palette.primary} />}
            count={nonOwnerMembers.length}
            compact
          >
            {membersQuery.isLoading ? (
              <CardSkeleton />
            ) : membersQuery.error ? (
              <ErrorBanner
                message="Could not load onboarded members."
                onRetry={() => void membersQuery.refetch()}
              />
            ) : nonOwnerMembers.length === 0 ? (
              <Text variant="caption">No other members yet.</Text>
            ) : (
              <View className="gap-3 pt-1">
                {nonOwnerMembers.map((member) => (
                  <React.Fragment key={member.uid}>
                    <Separator />
                    <View className="gap-2.5">
                      <ProfileRow
                        name={member.displayName}
                        email={member.email}
                        badgeLabel={member.status === 'active' ? 'Active' : 'Revoked'}
                        badgeVariant={member.status === 'active' ? 'success' : 'destructive'}
                        avatarSize="sm"
                      />

                      {KNOWN_MODULES.map((moduleKey) => {
                        const currentRole = member.sharedModules[moduleKey]?.role ?? 'none';
                        return (
                          <View key={moduleKey} className="gap-1.5">
                            <Text variant="caption">{MODULE_LABELS[moduleKey]}</Text>
                            <SegmentedControl
                              accessibilityLabel={`${MODULE_LABELS[moduleKey]} role for ${member.email}`}
                              value={member.status === 'active' ? currentRole : null}
                              disabled={updateMemberRoleMutation.isPending}
                              onChange={(role) =>
                                updateMemberRoleMutation.mutate({
                                  member,
                                  moduleKey,
                                  role,
                                })
                              }
                              options={roleOptions}
                            />
                          </View>
                        );
                      })}

                      {member.status === 'active' ? (
                        <Button
                          label="Revoke Access"
                          variant="destructive"
                          onPress={() => setMemberToRevoke(member)}
                        />
                      ) : null}
                    </View>
                  </React.Fragment>
                ))}
              </View>
            )}
          </SectionCard>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={inviteToDelete !== null}
        title="Remove invite?"
        description={`Cancel the pending invite for ${inviteToDelete ?? ''}? They will not be able to onboard unless invited again.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setInviteToDelete(null)}
        onConfirm={() => {
          if (inviteToDelete) {
            deleteInviteMutation.mutate(inviteToDelete);
          }
        }}
      />

      <ConfirmDialog
        visible={memberToRevoke !== null}
        title="Revoke member access?"
        description={`Revoke all shared access for ${memberToRevoke?.email ?? ''}? Any personal entries they created in their own space remain untouched.`}
        confirmLabel="Revoke"
        destructive
        onCancel={() => setMemberToRevoke(null)}
        onConfirm={() => {
          if (memberToRevoke) {
            revokeMemberMutation.mutate(memberToRevoke);
          }
        }}
      />
    </SafeAreaView>
  );
}
