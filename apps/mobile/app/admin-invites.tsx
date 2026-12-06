import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Clock,
  Mail,
  MailPlus,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { CardSkeleton, ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Button,
  ListRow,
  ProfileRow,
  ScreenHeader,
  SectionCard,
  Separator,
  TabBar,
  TabContent,
  Text,
  TextField,
} from '@/components/ui';
import { inviteRepository, type MemberDoc, useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { useTheme } from '@/core/theme';

const emailSchema = z.string().trim().email('Enter a valid Gmail / email address');

type AdminTab = 'invite' | 'members';

export default function AdminInvitesScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { palette } = useTheme();
  const { user } = useAuth();
  const { isOwner, ownerUid } = useAccess();

  const [activeTab, setActiveTab] = useState<AdminTab>('invite');
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [inviteToDelete, setInviteToDelete] = useState<string | null>(null);
  const [memberToRevoke, setMemberToRevoke] = useState<MemberDoc | null>(null);

  const invitesQuery = useQuery({
    queryKey: ['admin', 'invites'],
    queryFn: () => inviteRepository.listInvites(),
    enabled: isOwner,
  });

  const membersQuery = useQuery({
    queryKey: ['admin', 'members'],
    queryFn: () => inviteRepository.listMembers(),
    enabled: isOwner,
  });

  const upsertInviteMutation = useMutation({
    mutationFn: async (email: string) => {
      if (!ownerUid) {
        throw new Error('Missing owner UID.');
      }
      return inviteRepository.upsertInvite({ email, ownerUid });
    },
    onSuccess: () => {
      setEmailInput('');
      setEmailError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'invites'] });
      setActiveTab('members');
    },
  });

  const deleteInviteMutation = useMutation({
    mutationFn: (emailLower: string) => inviteRepository.deleteInvite(emailLower),
    onSuccess: () => {
      setInviteToDelete(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'invites'] });
    },
  });

  const revokeMemberMutation = useMutation({
    mutationFn: async (member: MemberDoc) => {
      if (!ownerUid) {
        throw new Error('Missing owner UID.');
      }
      await inviteRepository.revokeMember({ ownerUid, member });
    },
    onSuccess: () => {
      setMemberToRevoke(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'invites'] });
    },
  });

  const restoreMemberMutation = useMutation({
    mutationFn: (member: MemberDoc) => inviteRepository.restoreMember(member),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'members'] });
    },
  });

  if (!isOwner) {
    return (
      <SafeAreaView className="flex-1 bg-background px-4 py-6">
        <EmptyState
          title="Admin Access Required"
          description="Only the app administrator can manage onboarding invites."
          actionLabel="Go Back"
          onAction={() => router.back()}
        />
      </SafeAreaView>
    );
  }

  const pendingInvites = invitesQuery.data ?? [];
  const nonOwnerMembers = (membersQuery.data ?? []).filter((m) => m.uid !== ownerUid);
  const totalMembersTabCount = nonOwnerMembers.length + pendingInvites.length;

  const handleAddInvite = () => {
    const parsed = emailSchema.safeParse(emailInput);
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? 'Invalid email');
      return;
    }

    const normalized = parsed.data.toLowerCase();
    if (user && normalized === user.email.trim().toLowerCase()) {
      setEmailError('Your admin account is already active.');
      return;
    }

    const existingMember = (membersQuery.data ?? []).find(
      (m) => m.email.trim().toLowerCase() === normalized,
    );
    if (existingMember) {
      setEmailError(
        existingMember.status === 'active'
          ? 'Already onboarded. Use Settings → Module Sharing to share modules with them.'
          : 'This member was revoked. Switch to the Members tab to restore access.',
      );
      return;
    }

    setEmailError(null);
    upsertInviteMutation.mutate(normalized);
  };

  const mutationError =
    upsertInviteMutation.error ??
    deleteInviteMutation.error ??
    revokeMemberMutation.error ??
    restoreMemberMutation.error;

  const tabOptions = [
    {
      value: 'invite' as const,
      label: 'Invite',
      Icon: MailPlus,
    },
    {
      value: 'members' as const,
      label: 'Members',
      count: totalMembersTabCount,
      Icon: Users,
    },
  ];

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <ScreenHeader
          title="Invites & Members"
          subtitle="App onboarding allowlist (Admin only)"
          onBack={() => router.back()}
          backLabel="Back to settings"
        />

        <TabBar
          accessibilityLabel="Invite and members tabs"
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

          <TabContent activeIndex={activeTab === 'invite' ? 0 : 1}>
            {activeTab === 'invite' ? (
              <SectionCard
                title="Invite User to App"
                infoTip="Invited users get their own private personal workspace on first sign-in. Share specific modules separately in Module Sharing."
                icon={<MailPlus size={17} color={palette.primary} />}
              >
                <TextField
                  label="Email address"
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

                <Button
                  label={upsertInviteMutation.isPending ? 'Adding invite...' : 'Add to Allowlist'}
                  disabled={upsertInviteMutation.isPending}
                  leftIcon={<Mail size={17} color={palette.primaryForeground} />}
                  rightIcon={<ArrowRight size={17} color={palette.primaryForeground} />}
                  onPress={handleAddInvite}
                />
              </SectionCard>
            ) : (
              <>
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
                    <Text variant="caption">
                      No onboarded members yet. Users appear here once they sign in.
                    </Text>
                  ) : (
                    <View className="gap-3 pt-1">
                      {nonOwnerMembers.map((member) => (
                        <React.Fragment key={member.uid}>
                          <Separator />
                          <View className="gap-2.5">
                            <ProfileRow
                              name={member.displayName}
                              email={member.email}
                              photoUrl={member.photoUrl}
                              badgeLabel={member.status === 'active' ? 'Active' : 'Revoked'}
                              badgeVariant={member.status === 'active' ? 'success' : 'destructive'}
                              avatarSize="sm"
                            />

                            {member.status === 'active' ? (
                              <Button
                                label="Revoke App Access"
                                variant="destructive"
                                onPress={() => setMemberToRevoke(member)}
                              />
                            ) : (
                              <Button
                                label={
                                  restoreMemberMutation.isPending ? 'Restoring...' : 'Restore Access'
                                }
                                variant="secondary"
                                disabled={restoreMemberMutation.isPending}
                                leftIcon={<RotateCcw size={16} color={palette.secondaryForeground} />}
                                onPress={() => restoreMemberMutation.mutate(member)}
                              />
                            )}
                          </View>
                        </React.Fragment>
                      ))}
                    </View>
                  )}
                </SectionCard>

                <SectionCard
                  title="Pending Invites"
                  icon={<Clock size={16} color={palette.primary} />}
                  count={pendingInvites.length}
                  compact
                >
                  {invitesQuery.isLoading ? (
                    <CardSkeleton />
                  ) : invitesQuery.error ? (
                    <ErrorBanner
                      message="Could not load pending invites."
                      onRetry={() => void invitesQuery.refetch()}
                    />
                  ) : pendingInvites.length === 0 ? (
                    <Text variant="caption">
                      No pending invites. Entries clear automatically when a user signs in.
                    </Text>
                  ) : (
                    <View className="gap-2 pt-1">
                      {pendingInvites.map((invite) => (
                        <React.Fragment key={invite.emailLower}>
                          <Separator />
                          <ListRow
                            icon={<Mail size={15} color={palette.primary} />}
                            iconContainer
                            title={invite.emailLower}
                            subtitle="Awaiting first Google sign-in"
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
                          />
                        </React.Fragment>
                      ))}
                    </View>
                  )}
                </SectionCard>
              </>
            )}
          </TabContent>
        </ScrollView>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={inviteToDelete !== null}
        title="Remove invite?"
        description={`Remove ${inviteToDelete ?? ''} from the onboarding allowlist? They will not be able to sign in unless invited again.`}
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
        title="Revoke app access?"
        description={`Block ${memberToRevoke?.email ?? ''} from accessing the app? Their personal entries remain intact in Firestore unless deleted manually.`}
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
