import { useRouter } from 'expo-router';
import {
  CreditCard,
  MessageSquareText,
  PieChart,
  Settings,
  Sparkles,
  Tag,
} from 'lucide-react-native';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/feedback';
import { Badge, GroupedSection, InfoTip, ListRow, ScreenHeader, Separator, Text } from '@/components/ui';
import { useAuth } from '@/core/auth';
import { useTheme } from '@/core/theme';

import { isOneTimeCategory } from '../domain';
import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useMerchantAliases,
  usePaymentSources,
} from '../hooks';

export interface ExpenseSettingsScreenProps {
  embedded?: boolean;
}

export function ExpenseSettingsScreen({ embedded = false }: ExpenseSettingsScreenProps) {
  const router = useRouter();
  const { palette } = useTheme();
  const { user } = useAuth();
  const { canRead, canWrite, isSharedSpace, permission, spaceName } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { paymentSources } = usePaymentSources();
  const { data: aliases = [] } = useMerchantAliases();
  const { data: budgets } = useBudgetConfig();

  if (!canRead) {
    const emptyBody = (
      <ScrollView contentContainerClassName="flex-1 justify-center px-4">
        <EmptyState
          title="No access to Expense Settings"
          description="Ask the app administrator to verify your account access."
          actionLabel={embedded ? undefined : 'Go Back'}
          onAction={embedded ? undefined : () => router.back()}
        />
      </ScrollView>
    );

    if (embedded) {
      return <View className="flex-1 bg-background">{emptyBody}</View>;
    }

    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
        <ScreenHeader
          title="Expense Settings"
          onBack={() => router.back()}
          backLabel="Back"
          bordered
        />
        {emptyBody}
      </SafeAreaView>
    );
  }

  const customSourceCount = paymentSources.filter((s) => !s.isBuiltIn && s.isActive).length;
  const activeCatCount = categories.filter((c) => c.isActive).length;
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const budgetedCatCount = budgets
    ? Object.entries(budgets.categoryLimits).filter(([categoryId, limit]) => {
        if (!Number.isInteger(limit) || limit <= 0 || isOneTimeCategory(categoryId)) {
          return false;
        }
        const cat = categoryById.get(categoryId);
        return !cat || (cat.isActive && cat.kind === 'expense');
      }).length
    : 0;

  const spaceLabel = isSharedSpace
    ? spaceName?.trim() || 'Shared Space'
    : user?.displayName?.trim() || 'Personal';
  const spaceInfoMessage = isSharedSpace
    ? canWrite
      ? 'Categories, payment sources, budgets, and aliases sync with this shared space.'
      : 'Viewing shared categories, payment sources, budgets, and aliases in read-only mode.'
    : 'Categories, payment sources, budgets, and aliases are saved to your personal expense space.';

  const content = (
    <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
      <View className="flex-row items-center justify-between gap-2 rounded-2xl border border-primary-soft-border bg-primary-soft px-3.5 py-2.5">
        <View className="flex-1 flex-row items-center gap-1.5">
          <Text variant="body" numberOfLines={1} className="shrink font-semibold text-foreground">
            {spaceLabel}
          </Text>
          <InfoTip title={spaceLabel} message={spaceInfoMessage} />
        </View>
        <Badge
          label={
            isSharedSpace
              ? permission === 'owner'
                ? 'Owner'
                : canWrite
                  ? 'Editor'
                  : 'Read-only'
              : 'Personal'
          }
          variant={isSharedSpace ? (canWrite ? 'primary' : 'warning') : 'default'}
        />
      </View>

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
              ? `${customSourceCount} custom ${customSourceCount === 1 ? 'card/account' : 'cards/accounts'} + Cash & Other`
              : 'Credit cards & bank accounts + Cash & Other'
          }
          showChevron
          onPress={() => router.push('/expenses/payment-sources')}
        />
        <Separator />
        <ListRow
          icon={<PieChart size={18} color={palette.primary} />}
          title="Budgets & Limits"
          subtitle={
            budgets?.monthlyLimitPaise ||
            budgets?.monthlyInvestmentTargetPaise ||
            budgetedCatCount > 0
              ? [
                  budgetedCatCount > 0
                    ? `${budgetedCatCount} category ${budgetedCatCount === 1 ? 'limit' : 'limits'}`
                    : null,
                  budgets?.monthlyInvestmentTargetPaise ? 'Investments budgeted' : null,
                  `Alert at ${budgets?.warningThresholdPct ?? 80}%`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Set monthly, investment & category targets'
          }
          showChevron
          onPress={() => router.push('/expenses/budgets')}
        />
        <Separator />
        <ListRow
          icon={<Sparkles size={18} color={palette.primary} />}
          title="Merchant Aliases"
          subtitle={
            aliases.length > 0
              ? `${aliases.length} learned ${aliases.length === 1 ? 'alias' : 'aliases'}`
              : 'Map shorthand notes like BB → BigBasket'
          }
          showChevron
          onPress={() => router.push('/expenses/aliases')}
        />
        <Separator />
        <ListRow
          icon={<MessageSquareText size={18} color={palette.primary} />}
          title="SMS Detection"
          subtitle={
            canWrite
              ? 'On-device bank SMS capture (this phone)'
              : 'Scan your bank SMS into shared In Review'
          }
          showChevron
          onPress={() => router.push('/expenses/sms-settings')}
        />
      </GroupedSection>

      <GroupedSection title="App-Wide Settings">
        <ListRow
          icon={<Settings size={18} color={palette.mutedForeground} />}
          title="App Settings"
          subtitle="Notifications, Data Export, Theme & Module Sharing"
          showChevron
          onPress={() => router.push('/settings')}
        />
      </GroupedSection>
    </ScrollView>
  );

  if (embedded) {
    return <View className="flex-1 bg-background">{content}</View>;
  }

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Expense Settings"
        subtitle="Manage categories, cards, budgets & SMS"
        onBack={() => router.back()}
        backLabel="Back"
        bordered
      />
      {content}
    </SafeAreaView>
  );
}
