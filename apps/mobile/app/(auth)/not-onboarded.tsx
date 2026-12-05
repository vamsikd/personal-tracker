import { Lock } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import { Badge, Button, Card, Text } from '@/components/ui';
import { useAccess } from '@/core/access';
import { useAuth } from '@/core/auth';
import { useTheme } from '@/core/theme';

export default function NotOnboardedScreen() {
  const { palette } = useTheme();
  const { user, signOut } = useAuth();
  const { status, accessError, refreshAccess } = useAccess();
  const [isChecking, setIsChecking] = useState(false);

  const isRevoked = status === 'revoked';

  const handleRecheck = async () => {
    setIsChecking(true);
    try {
      await refreshAccess();
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background px-4 py-8">
      <View className="flex-1 justify-center gap-6">
        <View className="items-center gap-3">
          <View className="h-16 w-16 items-center justify-center rounded-2xl border border-border bg-card">
            <Lock size={30} color={isRevoked ? palette.destructive : palette.warning} />
          </View>
          <Badge
            label={isRevoked ? 'Access Revoked' : 'Not Onboarded'}
            variant={isRevoked ? 'destructive' : 'warning'}
          />
          <Text variant="title" className="text-center">
            {isRevoked ? 'Access has been revoked' : 'Private App — Invite Required'}
          </Text>
          <Text variant="body" className="max-w-[320px] text-center text-muted-foreground">
            {isRevoked
              ? 'Your access to Personal Tracker was revoked by the Owner. Please reach out if you believe this is a mistake.'
              : 'This is a private app—please reach out to get onboarded first.'}
          </Text>
        </View>

        {accessError ? (
          <ErrorBanner message={accessError} onRetry={() => void handleRecheck()} />
        ) : null}

        <Card className="gap-3">
          {user?.email ? (
            <View className="gap-0.5 rounded-lg bg-muted p-3">
              <Text variant="caption">Signed in as</Text>
              <Text variant="body" className="font-medium">
                {user.email}
              </Text>
            </View>
          ) : null}

          <Button
            label={isChecking ? 'Checking access...' : 'Check Access Again'}
            disabled={isChecking}
            onPress={() => {
              void handleRecheck();
            }}
          />
          <Button
            label="Sign Out"
            variant="secondary"
            onPress={() => {
              void signOut();
            }}
          />
        </Card>
      </View>
    </SafeAreaView>
  );
}
