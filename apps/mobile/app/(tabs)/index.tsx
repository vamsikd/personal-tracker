import { Wallet } from 'lucide-react-native';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/feedback';
import { Badge, Card, Text } from '@/components/ui';
import { useAccess } from '@/core/access';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

export default function ModulesScreen() {
  const { palette } = useTheme();
  const { getModuleAccess } = useAccess();
  const expenseAccess = getModuleAccess('expenses');

  const accessBadge =
    expenseAccess.isSharedSpace && expenseAccess.permission === 'editor'
      ? { label: 'Shared · Editor', variant: 'primary' as const }
      : expenseAccess.isSharedSpace && expenseAccess.permission === 'viewer'
        ? { label: 'Shared · Read-only', variant: 'warning' as const }
        : expenseAccess.permission === 'owner'
          ? { label: 'Private · Owner', variant: 'default' as const }
          : { label: 'No Module Access', variant: 'destructive' as const };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-4 pb-8 pt-4">
        <View className="flex-row items-center justify-between gap-2">
          <View className="gap-0.5">
            <Text variant="title">Personal Tracker</Text>
            <Text variant="caption">{formatDisplayDate(new Date())}</Text>
          </View>
          <Badge label={accessBadge.label} variant={accessBadge.variant} />
        </View>

        {expenseAccess.permission !== 'none' ? (
          <Card className="gap-2">
            <Text variant="caption">Expense Tracker Space</Text>
            <Text variant="display" tabular>
              {formatPaise(0)}
            </Text>
            <Text variant="caption">
              {expenseAccess.permission === 'viewer'
                ? 'Read-only access granted. Expense Tracker UI lands next in BOW-02.'
                : 'Ready for BOW-02 Expense Tracker entries and offline Firestore sync.'}
            </Text>
          </Card>
        ) : null}

        <EmptyState
          icon={<Wallet size={24} color={palette.primary} />}
          title={
            expenseAccess.permission === 'none'
              ? 'No shared modules yet'
              : 'Expense Tracker coming next'
          }
          description={
            expenseAccess.permission === 'none'
              ? 'Ask the Owner to grant you Viewer or Editor access to a module from Settings -> Access & Family.'
              : 'Auth, invite-only access, and family sharing are wired. Expense Tracker arrives next in BOW-02.'
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}
