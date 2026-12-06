import { Wallet } from 'lucide-react-native';
import React from 'react';
import { ScrollView, View } from 'react-native';

import { EmptyState } from '@/components/feedback';
import { Card, Text } from '@/components/ui';
import { useAccess } from '@/core/access';
import { useTheme } from '@/core/theme';
import { formatDisplayDate, formatPaise } from '@/core/utils';

export default function ExpenseHomeScreen() {
  const { palette } = useTheme();
  const { getModuleAccess } = useAccess();
  const expenseAccess = getModuleAccess('expenses');

  if (expenseAccess.permission === 'none') {
    return (
      <View className="flex-1 justify-center bg-background px-4">
        <EmptyState
          icon={<Wallet size={24} color={palette.primary} />}
          title="No access to Expense Tracker"
          description="Ask the workspace owner to grant you access from Family & Access."
        />
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-3 px-4 pb-8 pt-4"
    >
      <Card className="gap-1.5">
        <View className="flex-row items-center justify-between">
          <Text variant="caption">This Month</Text>
          <Text variant="caption">{formatDisplayDate(new Date())}</Text>
        </View>
        <Text variant="display" tabular>
          {formatPaise(0)}
        </Text>
        <Text variant="caption">
          {expenseAccess.permission === 'viewer'
            ? 'Read-only access'
            : 'No expenses recorded yet'}
        </Text>
      </Card>

      <EmptyState
        icon={<Wallet size={24} color={palette.primary} />}
        title="No expenses yet"
        description="Your monthly totals and recent activity will appear here."
      />
    </ScrollView>
  );
}
