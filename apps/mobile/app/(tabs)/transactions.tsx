import { Receipt } from 'lucide-react-native';
import React from 'react';
import { ScrollView } from 'react-native';

import { EmptyState } from '@/components/feedback';
import { useTheme } from '@/core/theme';

export default function ExpenseTransactionsScreen() {
  const { palette } = useTheme();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="flex-1 justify-center px-4 pb-8 pt-4"
    >
      <EmptyState
        icon={<Receipt size={24} color={palette.primary} />}
        title="No transactions yet"
        description="Your chronological expense feed and search filters will appear here."
      />
    </ScrollView>
  );
}
