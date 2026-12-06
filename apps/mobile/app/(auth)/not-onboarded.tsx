import { ArrowRight, Lock, LogOut, Mail, RefreshCw } from 'lucide-react-native';
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, ErrorBanner } from '@/components/feedback';
import { Badge, Button, Card, ProfileRow, Separator, Text } from '@/components/ui';
import { useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { getEnvConfigResult } from '@/core/config';
import { useTheme } from '@/core/theme';

export default function NotOnboardedScreen() {
  const { palette } = useTheme();
  const { user, signOut } = useAuth();
  const { status, accessError, refreshAccess } = useAccess();
  const [isChecking, setIsChecking] = useState(false);
  const [mailError, setMailError] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const isRevoked = status === 'revoked';
  const envResult = getEnvConfigResult();
  const ownerEmail = envResult.ok ? (envResult.config.ownerContactEmail ?? '') : '';

  const handleRecheck = async () => {
    setIsChecking(true);
    try {
      await refreshAccess();
    } finally {
      setIsChecking(false);
    }
  };

  const handleRequestAccess = async () => {
    setMailError(null);
    const subject = encodeURIComponent(
      isRevoked
        ? 'Personal Tracker — Access Restoration Request'
        : 'Personal Tracker — Access Request',
    );
    const body = encodeURIComponent(
      isRevoked
        ? `Hi,\n\nMy Personal Tracker access (${user?.email ?? 'my account'}) appears to be revoked. Could you please review it?\n\nThanks.`
        : `Hi,\n\nPlease onboard my Google account (${user?.email ?? 'my account'}) to Personal Tracker.\n\nThanks.`,
    );
    const mailtoUrl = `mailto:${ownerEmail}?subject=${subject}&body=${body}`;

    try {
      await Linking.openURL(mailtoUrl);
    } catch {
      setMailError('Could not open your email app. Please reach out to the owner directly.');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background px-4 py-8">
      <View className="flex-1 justify-center gap-6">
        <View className="flex-row items-center gap-3.5 px-1">
          <View className="h-10 w-10 items-center justify-center rounded-xl border border-border bg-card">
            <Lock size={20} color={isRevoked ? palette.destructive : palette.warning} />
          </View>
          <View className="flex-1 gap-0.5">
            <Text variant="title">
              {isRevoked ? 'Access Revoked' : 'Invite Required'}
            </Text>
            <Text variant="caption">
              {isRevoked
                ? 'Your access was revoked by the workspace owner.'
                : 'This workspace is private. Request an invite from the owner.'}
            </Text>
          </View>
        </View>

        {accessError ? (
          <ErrorBanner message={accessError} onRetry={() => void handleRecheck()} />
        ) : null}

        {mailError ? (
          <ErrorBanner
            message={mailError}
            onRetry={() => setMailError(null)}
            retryLabel="Dismiss"
          />
        ) : null}

        <Card className="gap-3">
          <Badge
            label={isRevoked ? 'Access Revoked' : 'Not Onboarded'}
            variant={isRevoked ? 'destructive' : 'warning'}
            className="self-center"
          />

          {user ? (
            <>
              <ProfileRow
                name={user.displayName}
                email={user.email}
                photoUrl={user.photoUrl}
                avatarSize="sm"
              />
              <Separator />
            </>
          ) : null}

          <Button
            label="Request Access"
            leftIcon={<Mail size={17} color={palette.primaryForeground} />}
            rightIcon={<ArrowRight size={17} color={palette.primaryForeground} />}
            onPress={() => {
              void handleRequestAccess();
            }}
          />

          <Button
            label={isChecking ? 'Checking access...' : 'Check Access Again'}
            variant="secondary"
            disabled={isChecking}
            leftIcon={<RefreshCw size={16} color={palette.secondaryForeground} />}
            onPress={() => {
              void handleRecheck();
            }}
          />

          <Button
            label="Sign Out"
            variant="secondary"
            leftIcon={
              <View style={{ transform: [{ scaleX: -1 }] }}>
                <LogOut size={17} color={palette.secondaryForeground} />
              </View>
            }
            onPress={() => setConfirmSignOut(true)}
          />
        </Card>
      </View>

      <ConfirmDialog
        visible={confirmSignOut}
        title="Sign out?"
        description="You can sign back in with your Google account at any time."
        confirmLabel="Sign Out"
        destructive
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut();
        }}
      />
    </SafeAreaView>
  );
}
