import { Home, List, PieChart } from 'lucide-react-native';
import React from 'react';

import { ModuleShell, type ModuleTabItem } from '@/components/shell';

const EXPENSE_TABS: readonly ModuleTabItem[] = [
  { name: 'index', title: 'Home', Icon: Home },
  { name: 'transactions', title: 'Transactions', Icon: List },
  { name: 'insights', title: 'Insights', Icon: PieChart },
];

export default function ExpenseTrackerLayout() {
  return (
    <ModuleShell
      moduleKey="expenses"
      moduleTitle="Expense Tracker"
      tabs={EXPENSE_TABS}
    />
  );
}
