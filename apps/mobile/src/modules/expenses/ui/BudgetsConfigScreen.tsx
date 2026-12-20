import { useRouter } from 'expo-router';
import { Bell, PieChart } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, ErrorBanner } from '@/components/feedback';
import {
  AmountText,
  Badge,
  Button,
  Card,
  InfoTip,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { rupeesToPaise } from '@/core/utils';

import { type BudgetConfig, EXPENSE_SCHEMA_VERSION, isOneTimeCategory } from '../domain';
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

function parseOptionalRupeesToPaise(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned.length === 0) {
    return 0;
  }
  const val = Number(cleaned);
  return Number.isFinite(val) && val > 0 ? rupeesToPaise(val) : 0;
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
  const { userUid, canWrite } = useExpenseSpace();
  const readOnly = !canWrite;
  const saveMutation = useSaveBudgetConfig();

  const [investmentInput, setInvestmentInput] = useState(
    initial?.monthlyInvestmentTargetPaise ? String(initial.monthlyInvestmentTargetPaise / 100) : '',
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
    () => categories.filter((c) => c.kind === 'expense' && c.isActive && !isOneTimeCategory(c)),
    [categories],
  );

  const derivedExpensesBudgetPaise = useMemo(
    () =>
      expenseCategories.reduce(
        (sum, cat) => sum + parseOptionalRupeesToPaise(categoryInputs[cat.id] ?? ''),
        0,
      ),
    [categoryInputs, expenseCategories],
  );

  const derivedInvestmentBudgetPaise = useMemo(
    () => parseOptionalRupeesToPaise(investmentInput),
    [investmentInput],
  );

  const overallBudgetPaise = derivedExpensesBudgetPaise + derivedInvestmentBudgetPaise;

  const handleSave = async () => {
    setError(null);

    let monthlyInvestmentTargetPaise: number | null = null;
    const trimmedInvestment = investmentInput.replace(/,/g, '').trim();
    if (trimmedInvestment.length > 0) {
      const val = Number(trimmedInvestment);
      if (!Number.isFinite(val) || val <= 0) {
        setError('Investments budget must be greater than ₹0 (or leave empty).');
        return;
      }
      monthlyInvestmentTargetPaise = rupeesToPaise(val);
    }

    const categoryLimits: Record<string, number> = {};
    let derivedExpenseSumPaise = 0;
    for (const cat of expenseCategories) {
      const raw = categoryInputs[cat.id] ?? '';
      const cleaned = raw.replace(/,/g, '').trim();
      if (cleaned.length === 0) {
        continue;
      }
      const val = Number(cleaned);
      if (!Number.isFinite(val) || val <= 0) {
        setError('All category limits must be positive rupee amounts.');
        return;
      }
      const paise = rupeesToPaise(val);
      categoryLimits[cat.id] = paise;
      derivedExpenseSumPaise += paise;
    }

    const monthlyLimitPaise = derivedExpenseSumPaise > 0 ? derivedExpenseSumPaise : null;

    Keyboard.dismiss();
    const nowIso = new Date().toISOString();
    try {
      await saveMutation.mutateAsync({
        id: 'budgets',
        monthlyLimitPaise,
        monthlyInvestmentTargetPaise,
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
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScreenHeader
          title="Budgets & Limits"
          subtitle={readOnly ? 'Shared monthly spending targets (read-only)' : 'Monthly spending targets and alerts'}
          onBack={() => router.back()}
          backLabel="Back"
          bordered
          rightSlot={
            readOnly ? (
              <Badge label="Read-only" variant="warning" />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save budgets"
                disabled={saveMutation.isPending}
                onPress={() => void handleSave()}
                className="rounded-xl px-2.5 py-1.5 active:opacity-75"
              >
                <Text variant="body" className="font-semibold text-primary">
                  {saveMutation.isPending ? 'Saving...' : 'Save'}
                </Text>
              </Pressable>
            )
          }
        />

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-3 px-4 pb-10 pt-3"
        >
        {error ? <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel="Dismiss" /> : null}

        <Card className="items-center gap-2.5 px-3.5 py-3.5">
          <View className="items-center gap-0.5">
            <View className="flex-row items-center justify-center gap-1.5">
              <PieChart size={15} color={palette.primary} />
              <Text className="text-[13px] font-medium text-muted-foreground">
                Overall Monthly Budget
              </Text>
              <InfoTip
                title="Overall Monthly Budget"
                message="Automatically derived as Expenses (sum of category budgets) + Investments."
              />
            </View>
            <AmountText
              paise={overallBudgetPaise}
              round
              size="hero"
              sign="none"
              className="text-[26px] leading-8"
            />
          </View>
          <View className="w-full flex-row items-center rounded-xl border border-border bg-muted/60 px-3 py-2">
            <View className="flex-1 items-center">
              <Text variant="caption">Expenses</Text>
              <AmountText paise={derivedExpensesBudgetPaise} round size="sm" sign="none" />
            </View>
            <View className="mx-3 h-7 w-px bg-border" />
            <View className="flex-1 items-center">
              <Text variant="caption">Investments</Text>
              <AmountText paise={derivedInvestmentBudgetPaise} round size="sm" sign="none" />
            </View>
          </View>
        </Card>

        <SectionCard
          title="Warning Threshold"
          infoTip="Progress bars turn amber and a local notification fires when spending reaches this percentage of your Expenses budget."
          icon={<Bell size={16} color={palette.primary} />}
          compact
        >
          <SegmentedControl<string>
            accessibilityLabel="Budget warning threshold"
            value={String(thresholdPct)}
            disabled={readOnly}
            onChange={(val) => setThresholdPct(Number(val))}
            options={['70', '80', '85', '90'].map((pct) => ({
              value: pct,
              label: `${pct}%`,
              renderIcon: (selected) => (
                <Bell
                  size={13}
                  color={selected ? palette.primary : palette.mutedForeground}
                />
              ),
            }))}
          />
        </SectionCard>

        <SectionCard
          title="Investments"
          infoTip="Configured at the Investments type level rather than per category. Excluded from the Operating Budget Ring."
          compact
        >
          <View className="mb-2 flex-row items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
            <View className="flex-1">
              <Text variant="caption" className="font-medium text-foreground">
                Category-level budgets
              </Text>
              <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
                Group-level only (locked for now)
              </Text>
            </View>
            <Toggle
              value={false}
              disabled
              onValueChange={() => {}}
              accessibilityLabel="Investments category-level budgets (locked off)"
            />
          </View>
          <View className="flex-row items-center gap-3 py-1.5">
            <CategoryBadge icon="trending-up" colorToken="emerald" size="sm" />
            <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
              Investments
            </Text>
            <View className="h-10 w-28 flex-row items-center rounded-xl border border-input bg-muted px-2.5">
              <Text variant="caption" className="mr-1 text-muted-foreground">
                ₹
              </Text>
              <TextInput
                value={investmentInput}
                editable={!readOnly}
                onChangeText={setInvestmentInput}
                placeholder="None"
                placeholderTextColor={palette.mutedForeground}
                keyboardType="decimal-pad"
                style={{ color: palette.foreground }}
                className="flex-1 text-right text-[14px] font-medium"
              />
            </View>
          </View>
        </SectionCard>

        <SectionCard
          title="Expenses"
          infoTip="Derived from the sum of category budgets below; drives Home's Operating Budget Ring. Leave any category blank to track without a cap."
          rightSlot={<AmountText paise={derivedExpensesBudgetPaise} round size="md" sign="none" />}
          compact
        >
          <View className="mb-2 flex-row items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2">
            <View className="flex-1">
              <Text variant="caption" className="font-medium text-foreground">
                Category-level budgets
              </Text>
              <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
                Per-category limits (locked for now · One-Time excluded)
              </Text>
            </View>
            <Toggle
              value
              disabled
              onValueChange={() => {}}
              accessibilityLabel="Expenses category-level budgets (locked on)"
            />
          </View>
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
                    editable={!readOnly}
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

        {!readOnly ? (
          <Button
            label={saveMutation.isPending ? 'Saving Budgets...' : 'Save Budgets'}
            loading={saveMutation.isPending}
            onPress={() => void handleSave()}
          />
        ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
