import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowLeft, MailPlus, Trash2, UserCheck } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { CardSkeleton, ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import { Badge, Button, Card, Separator, Text } from '@/components/ui';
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
import { cn } from '@/core/utils';

const emailSchema = z.string().trim().email('Enter a valid Gmail / email address');

const ROLE_OPTIONS: readonly { value: ShareRole | 'none'; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'editor', label: 'Editor' },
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
    mutationFn: async (params: { member: MemberDoc; moduleKey: ModuleKey; role: ShareRole | 'none' }) => {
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
          description="Only the app Owner can manage invites and family module sharing."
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

  return (
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to settings"
            onPress={() => router.back()}
            className="h-12 w-12 items-center justify-center rounded-xl bg-muted"
          >
            <ArrowLeft size={20} color={palette.foreground} />
          </Pressable>
          <View className="flex-1">
            <Text variant="title">Access & Family</Text>
            <Text variant="caption">Invite accounts and control module roles.</Text>
          </View>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-4 px-4 pb-10 pt-4"
        >
          {mutationError ? (
            <ErrorBanner
              message={
                mutationError instanceof Error ? mutationError.message : 'Action failed.'
              }
            />
          ) : null}

          <Card className="gap-3">
            <View className="flex-row items-center gap-2">
              <MailPlus size={18} color={palette.primary} />
              <Text variant="heading">Invite Family Member</Text>
            </View>

            <View className="gap-1.5">
              <Text variant="caption">Google Account Email</Text>
              <TextInput
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="name@gmail.com"
                placeholderTextColor={palette.mutedForeground}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                className="min-h-[48px] rounded-lg border border-input bg-muted px-3 text-[15px] text-foreground"
              />
              {emailError ? (
                <Text variant="caption" className="text-destructive">
                  {emailError}
                </Text>
              ) : null}
            </View>

            {KNOWN_MODULES.map((moduleKey) => {
              const currentRole = inviteModules[moduleKey] ?? 'none';
              return (
                <View key={moduleKey} className="gap-2">
                  <Text variant="caption">{MODULE_LABELS[moduleKey]} access</Text>
                  <View className="flex-row gap-2">
                    {ROLE_OPTIONS.map((opt) => {
                      const active = currentRole === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          onPress={() =>
                            setInviteModules((prev) => setModuleRole(prev, moduleKey, opt.value))
                          }
                          className={cn(
                            'min-h-[48px] flex-1 items-center justify-center rounded-xl border px-3',
                            active ? 'border-primary bg-primary' : 'border-border bg-muted',
                          )}
                        >
                          <Text
                            className={cn(
                              'text-[14px] font-medium',
                              active ? 'text-primary-foreground' : 'text-foreground',
                            )}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}

            <Button
              label={upsertInviteMutation.isPending ? 'Saving invite...' : 'Save Invite'}
              disabled={upsertInviteMutation.isPending}
              onPress={handleAddInvite}
            />
          </Card>

          <View className="gap-2">
            <Text variant="heading">Pending Invites</Text>
            {invitesQuery.isLoading ? (
              <CardSkeleton />
            ) : invitesQuery.error ? (
              <ErrorBanner
                message="Could not load pending invites."
                onRetry={() => void invitesQuery.refetch()}
              />
            ) : (invitesQuery.data?.length ?? 0) === 0 ? (
              <Card>
                <Text variant="caption">No pending invites.</Text>
              </Card>
            ) : (
              invitesQuery.data?.map((invite) => (
                <Card key={invite.emailLower} className="flex-row items-center gap-3">
                  <View className="flex-1 gap-1">
                    <Text variant="body" className="font-medium">
                      {invite.emailLower}
                    </Text>
                    <View className="flex-row flex-wrap gap-1.5">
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
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove invite for ${invite.emailLower}`}
                    onPress={() => setInviteToDelete(invite.emailLower)}
                    className="h-12 w-12 items-center justify-center rounded-xl bg-muted"
                  >
                    <Trash2 size={18} color={palette.destructive} />
                  </Pressable>
                </Card>
              ))
            )}
          </View>

          <View className="gap-2">
            <Text variant="heading">Onboarded Members</Text>
            {membersQuery.isLoading ? (
              <CardSkeleton />
            ) : membersQuery.error ? (
              <ErrorBanner
                message="Could not load onboarded members."
                onRetry={() => void membersQuery.refetch()}
              />
            ) : nonOwnerMembers.length === 0 ? (
              <Card className="flex-row items-center gap-3">
                <UserCheck size={18} color={palette.mutedForeground} />
                <Text variant="caption" className="flex-1">
                  Only you (Owner) are onboarded so far.
                </Text>
              </Card>
            ) : (
              nonOwnerMembers.map((member) => (
                <Card key={member.uid} className="gap-3">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-1">
                      <Text variant="body" className="font-medium">
                        {member.displayName ?? member.email}
                      </Text>
                      <Text variant="caption">{member.email}</Text>
                    </View>
                    <Badge
                      label={member.status === 'active' ? 'Active' : 'Revoked'}
                      variant={member.status === 'active' ? 'success' : 'destructive'}
                    />
                  </View>

                  <Separator />

                  {KNOWN_MODULES.map((moduleKey) => {
                    const currentRole = member.sharedModules[moduleKey]?.role ?? 'none';
                    return (
                      <View key={moduleKey} className="gap-2">
                        <Text variant="caption">{MODULE_LABELS[moduleKey]}</Text>
                        <View className="flex-row gap-2">
                          {ROLE_OPTIONS.map((opt) => {
                            const active = currentRole === opt.value && member.status === 'active';
                            return (
                              <Pressable
                                key={opt.value}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: active }}
                                disabled={updateMemberRoleMutation.isPending}
                                onPress={() =>
                                  updateMemberRoleMutation.mutate({
                                    member,
                                    moduleKey,
                                    role: opt.value,
                                  })
                                }
                                className={cn(
                                  'min-h-[48px] flex-1 items-center justify-center rounded-xl border px-3',
                                  active ? 'border-primary bg-primary' : 'border-border bg-muted',
                                )}
                              >
                                <Text
                                  className={cn(
                                    'text-[14px] font-medium',
                                    active ? 'text-primary-foreground' : 'text-foreground',
                                  )}
                                >
                                  {opt.label}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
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
                </Card>
              ))
            )}
          </View>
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
