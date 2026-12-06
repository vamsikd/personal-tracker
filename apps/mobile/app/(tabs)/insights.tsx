import { PieChart } from 'lucide-react-native';
import React from 'react';
import { ScrollView } from 'react-native';

import { EmptyState } from '@/components/feedback';
import { useTheme } from '@/core/theme';

export default function ExpenseInsightsScreen() {
  const { palette } = useTheme();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="flex-1 justify-center px-4 pb-8 pt-4"
    >
      <EmptyState
        icon={<PieChart size={24} color={palette.primary} />}
        title="No insights yet"
        description="Category breakdowns and monthly trends will appear once you add expenses."
      />
    </ScrollView>
  );
}
