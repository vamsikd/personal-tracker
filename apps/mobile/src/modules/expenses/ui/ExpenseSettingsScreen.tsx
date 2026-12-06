import { useRouter } from 'expo-router';
import {
  CreditCard,
  MessageSquareText,
  PieChart,
  Settings,
  Tag,
} from 'lucide-react-native';
import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/feedback';
import { GroupedSection, ListRow, ScreenHeader, Separator } from '@/components/ui';
import { useTheme } from '@/core/theme';

import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useMerchantAliases,
  usePaymentSources,
} from '../hooks';

export function ExpenseSettingsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { canWrite } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const { data: budgets } = useBudgetConfig();

  if (!canWrite) {
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
        <ScreenHeader
          title="Expense Settings"
          onBack={() => router.back()}
          backLabel="Back"
          bordered
        />
        <ScrollView contentContainerClassName="flex-1 justify-center px-4">
          <EmptyState
            title="Read-only access"
            description="Only owners and editors can change Expense Tracker settings."
            actionLabel="Go Back"
            onAction={() => router.back()}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const customSourceCount = paymentSources.filter((s) => !s.isBuiltIn && s.isActive).length;
  const activeCatCount = categories.filter((c) => c.isActive).length;
  const budgetedCatCount = budgets ? Object.keys(budgets.categoryLimits).length : 0;

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Expense Settings"
        subtitle="Manage categories, cards, budgets & SMS"
        onBack={() => router.back()}
        backLabel="Back"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        <GroupedSection title="Expense Configuration">
          <ListRow
            icon={<Tag size={18} color={palette.primary} />}
            title="Categories"
            subtitle={`${activeCatCount} active expense & income categories`}
            showChevron
            onPress={() => router.push('/expenses/categories')}
          />
          <Separator />
          <ListRow
            icon={<CreditCard size={18} color={palette.primary} />}
            title="Payment Sources"
            subtitle={
              customSourceCount > 0
                ? `${customSourceCount} custom ${customSourceCount === 1 ? 'card/account' : 'cards/accounts'} + UPI & Cash`
                : 'Add credit cards, debit cards & bank accounts'
            }
            showChevron
            onPress={() => router.push('/expenses/payment-sources')}
          />
          <Separator />
          <ListRow
            icon={<PieChart size={18} color={palette.primary} />}
            title="Budgets & Limits"
            subtitle={
              budgets?.monthlyLimitPaise || budgetedCatCount > 0
                ? `${budgetedCatCount} category ${budgetedCatCount === 1 ? 'limit' : 'limits'} · Alert at ${budgets?.warningThresholdPct ?? 80}%`
                : 'Set monthly & category spending limits'
            }
            showChevron
            onPress={() => router.push('/expenses/budgets')}
          />
          <Separator />
          <ListRow
            icon={<MessageSquareText size={18} color={palette.primary} />}
            title="SMS & Merchant Aliases"
            subtitle={
              aliases.length > 0
                ? `Scan modes & ${aliases.length} learned ${aliases.length === 1 ? 'alias' : 'aliases'}`
                : 'Auto-detection modes & shorthand aliases'
            }
            showChevron
            onPress={() => router.push('/expenses/sms-settings')}
          />
        </GroupedSection>

        <GroupedSection title="App-Wide Settings">
          <ListRow
            icon={<Settings size={18} color={palette.mutedForeground} />}
            title="Open Personal Tracker Settings"
            subtitle="Notifications, Data Export, Theme & Module Sharing"
            showChevron
            onPress={() => router.push('/settings')}
          />
        </GroupedSection>
      </ScrollView>
    </SafeAreaView>
  );
}
