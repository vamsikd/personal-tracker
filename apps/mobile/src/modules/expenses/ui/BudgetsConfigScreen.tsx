import { useRouter } from 'expo-router';
import { Bell, PieChart } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ErrorBanner } from '@/components/feedback';
import {
  Button,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { rupeesToPaise } from '@/core/utils';

import { type BudgetConfig, EXPENSE_SCHEMA_VERSION } from '../domain';
import {
  useBudgetConfig,
  useExpenseCategories,
  useExpenseSpace,
  useSaveBudgetConfig,
} from '../hooks';

import { CategoryBadge } from './categoryVisuals';

export function BudgetsConfigScreen() {
  const budgetsQuery = useBudgetConfig();
  const { categories } = useExpenseCategories();

  if (budgetsQuery.isLoading) {
    return (
      <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background p-4">
        <CardSkeleton />
      </SafeAreaView>
    );
  }

  return (
    <BudgetsConfigForm
      key={budgetsQuery.data?.updatedAt ?? 'empty'}
      initial={budgetsQuery.data ?? null}
      categories={categories}
    />
  );
}

function BudgetsConfigForm({
  initial,
  categories,
}: {
  initial: BudgetConfig | null;
  categories: ReturnType<typeof useExpenseCategories>['categories'];
}) {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid } = useExpenseSpace();
  const saveMutation = useSaveBudgetConfig();

  const [monthlyInput, setMonthlyInput] = useState(
    initial?.monthlyLimitPaise ? String(initial.monthlyLimitPaise / 100) : '',
  );
  const [thresholdPct, setThresholdPct] = useState<number>(initial?.warningThresholdPct ?? 80);
  const [categoryInputs, setCategoryInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initial) {
      for (const [catId, paise] of Object.entries(initial.categoryLimits)) {
        map[catId] = String(paise / 100);
      }
    }
    return map;
  });
  const [error, setError] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === 'expense' && c.isActive && c.id !== 'cat_transfer'),
    [categories],
  );

  const handleSave = async () => {
    setError(null);

    let monthlyLimitPaise: number | null = null;
    const trimmedMonthly = monthlyInput.replace(/,/g, '').trim();
    if (trimmedMonthly.length > 0) {
      const val = Number(trimmedMonthly);
      if (!Number.isFinite(val) || val <= 0) {
        setError('Overall monthly budget must be greater than ₹0 (or leave empty).');
        return;
      }
      monthlyLimitPaise = rupeesToPaise(val);
    }

    const categoryLimits: Record<string, number> = {};
    for (const [catId, raw] of Object.entries(categoryInputs)) {
      const cleaned = raw.replace(/,/g, '').trim();
      if (cleaned.length === 0) {
        continue;
      }
      const val = Number(cleaned);
      if (!Number.isFinite(val) || val <= 0) {
        setError('All category limits must be positive rupee amounts.');
        return;
      }
      categoryLimits[catId] = rupeesToPaise(val);
    }

    const nowIso = new Date().toISOString();
    try {
      await saveMutation.mutateAsync({
        id: 'budgets',
        monthlyLimitPaise,
        warningThresholdPct: thresholdPct,
        categoryLimits,
        createdByUid: initial?.createdByUid ?? userUid,
        createdAt: initial?.createdAt ?? nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      });
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save budgets.');
    }
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Budgets & Limits"
        subtitle="Monthly spending targets and alerts"
        onBack={() => router.back()}
        backLabel="Back"
        bordered
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-3 px-4 pb-10 pt-3"
      >
        {error ? <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel="Dismiss" /> : null}

        <SectionCard
          title="Overall Monthly Budget"
          icon={<PieChart size={16} color={palette.primary} />}
          compact
        >
          <View className="h-12 flex-row items-center rounded-xl border border-input bg-muted px-3">
            <Text variant="heading" className="mr-2 text-muted-foreground">
              ₹
            </Text>
            <TextInput
              value={monthlyInput}
              onChangeText={setMonthlyInput}
              placeholder="e.g., 100000 (optional)"
              placeholderTextColor={palette.mutedForeground}
              keyboardType="decimal-pad"
              style={{ color: palette.foreground }}
              className="flex-1 text-[17px] font-semibold"
            />
          </View>
        </SectionCard>

        <SectionCard
          title="Warning Threshold"
          infoTip="Progress bars turn amber and a local notification fires when spending reaches this percentage of your budget."
          icon={<Bell size={16} color={palette.primary} />}
          compact
        >
          <SegmentedControl<string>
            accessibilityLabel="Budget warning threshold"
            value={String(thresholdPct)}
            onChange={(val) => setThresholdPct(Number(val))}
            options={[
              { value: '70', label: '70%' },
              { value: '80', label: '80%' },
              { value: '85', label: '85%' },
              { value: '90', label: '90%' },
            ]}
          />
        </SectionCard>

        <SectionCard
          title="Category Budgets (Monthly)"
          infoTip="Leave any category blank to track it without a cap."
          compact
        >
          {expenseCategories.map((cat, idx) => (
            <React.Fragment key={cat.id}>
              {idx > 0 ? <Separator /> : null}
              <View className="flex-row items-center gap-3 py-1.5">
                <CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />
                <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                  {cat.name}
                </Text>
                <View className="h-10 w-28 flex-row items-center rounded-xl border border-input bg-muted px-2.5">
                  <Text variant="caption" className="mr-1 text-muted-foreground">
                    ₹
                  </Text>
                  <TextInput
                    value={categoryInputs[cat.id] ?? ''}
                    onChangeText={(text) =>
                      setCategoryInputs((prev) => ({ ...prev, [cat.id]: text }))
                    }
                    placeholder="None"
                    placeholderTextColor={palette.mutedForeground}
                    keyboardType="decimal-pad"
                    style={{ color: palette.foreground }}
                    className="flex-1 text-right text-[14px] font-medium"
                  />
                </View>
              </View>
            </React.Fragment>
          ))}
        </SectionCard>

        <Button
          label={saveMutation.isPending ? 'Saving Budgets...' : 'Save Budgets'}
          disabled={saveMutation.isPending}
          onPress={() => void handleSave()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
