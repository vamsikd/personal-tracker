import { Wallet } from 'lucide-react-native';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/feedback';
import { Badge, Card, Text } from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

export default function ModulesScreen() {
  const { palette, resolvedTheme } = useTheme();

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-4 pb-8 pt-4">
        <View className="flex-row items-center justify-between">
          <View className="gap-0.5">
            <Text variant="title">Personal Tracker</Text>
            <Text variant="caption">{formatDisplayDate(new Date())}</Text>
          </View>
          <Badge
            label={resolvedTheme === 'dark' ? 'Dark' : 'Light'}
            variant="default"
          />
        </View>

        <Card className="gap-2">
          <Text variant="caption">Phase 1 Shell Ready</Text>
          <Text variant="display" tabular>
            {formatPaise(0)}
          </Text>
          <Text variant="caption">
            Expense Tracker (BOW-02) will plug directly into this module shell.
          </Text>
        </Card>

        <EmptyState
          icon={<Wallet size={24} color={palette.primary} />}
          title="No modules active yet"
          description="Firebase sign-in and invite-only family sharing arrive in BOW-01 Phase 3, followed by Expense Tracker in BOW-02."
        />
      </ScrollView>
    </SafeAreaView>
  );
}
