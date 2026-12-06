import { useRouter } from 'expo-router';
import { Home, List, PieChart, SlidersHorizontal } from 'lucide-react-native';
import React from 'react';
import { Pressable } from 'react-native';

import { ModuleShell, type ModuleTabItem } from '@/components/shell';
import { useAccess } from '@/core/access';
import { useTheme } from '@/core/theme';

const EXPENSE_TABS: readonly ModuleTabItem[] = [
  { name: 'index', title: 'Home', Icon: Home },
  { name: 'transactions', title: 'Transactions', Icon: List },
  { name: 'insights', title: 'Insights', Icon: PieChart },
];

export default function ExpenseTrackerLayout() {
  const router = useRouter();
  const { palette } = useTheme();
  const { getModuleAccess } = useAccess();
  const access = getModuleAccess('expenses');
  const canConfigure = access.permission === 'owner' || access.permission === 'editor';

  return (
    <ModuleShell
      moduleKey="expenses"
      moduleTitle="Expense Tracker"
      tabs={EXPENSE_TABS}
      topBarRightSlot={
        canConfigure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Expense settings"
            onPress={() => router.push('/expenses/settings')}
            className="h-10 w-10 items-center justify-center rounded-xl active:opacity-75"
          >
            <SlidersHorizontal size={19} color={palette.foreground} />
          </Pressable>
        ) : undefined
      }
    />
  );
}
