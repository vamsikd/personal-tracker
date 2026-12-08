import { Home, List, PieChart, Settings } from 'lucide-react-native';
import React from 'react';

import { ModuleShell, type ModuleTabItem } from '@/components/shell';
import { useExpenseNotifications } from '@/modules/expenses';

const EXPENSE_TABS: readonly ModuleTabItem[] = [
  { name: 'index', title: 'Home', Icon: Home },
  { name: 'transactions', title: 'Transactions', Icon: List },
  { name: 'insights', title: 'Insights', Icon: PieChart },
  { name: 'expense-settings', title: 'Settings', Icon: Settings },
];

export default function ExpenseTrackerLayout() {
  const notifications = useExpenseNotifications();

  return (
    <ModuleShell
      moduleKey="expenses"
      moduleTitle="Expense Tracker"
      tabs={EXPENSE_TABS}
      moduleNotifications={notifications}
    />
  );
}
