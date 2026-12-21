import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  Wallet,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  BottomSheet,
  Button,
  ListRow,
  SegmentedControl,
  Separator,
  Text,
  TextField,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise, generateId, rupeesToPaise } from '@/core/utils';

import {
  type AllocationBucket,
  type AllocationBucketKind,
  type AllocationMonthEndPolicy,
  bucketIncludesInvestments,
  type BudgetConfig,
  CATEGORY_ICON_KEYS,
  type CategoryColorToken,
  type CategoryIconKey,
  EXPENSE_SCHEMA_VERSION,
  type ExpenseCategory,
  getAllocationBucketCategoryIds,
  getAllocationBucketMonthEndPolicy,
  type MonthlyBalanceSnapshot,
  resolveBucketFallbackContribution,
} from '../domain';

import { CategoryBadge } from './categoryVisuals';

type BucketTxType = 'expenses' | 'investments' | 'savings';
type BucketScope = 'group' | 'category';

const TX_TYPE_OPTIONS: readonly { value: BucketTxType; label: string; subtitle: string }[] = [
  { value: 'expenses', label: 'Expenses', subtitle: 'Track expense categories' },
  { value: 'investments', label: 'Investments', subtitle: 'Track investment group' },
  {
    value: 'savings',
    label: 'Buffer',
    subtitle: 'Manual fund with no linked transactions',
  },
];

export interface ManageAllocationBucketsSheetProps {
  visible: boolean;
  initialMode?: 'list' | 'create';
  initialEditBucket?: AllocationBucket | null;
  monthLabel: string;
  buckets: readonly AllocationBucket[];
  categories: readonly ExpenseCategory[];
  existingSnapshot: MonthlyBalanceSnapshot | null;
  budgetConfig: BudgetConfig | null;
  userUid: string;
  isSaving: boolean;
  onSaveBucket: (bucket: AllocationBucket, openingBalancePaise?: number) => Promise<void>;
  onClose: () => void;
}

export function ManageAllocationBucketsSheet(props: ManageAllocationBucketsSheetProps) {
  if (!props.visible) {
    return null;
  }

  return (
    <ManageAllocationBucketsInner
      key={`${props.initialMode ?? 'list'}-${props.initialEditBucket?.id ?? 'none'}-${props.buckets.length}-${props.existingSnapshot?.updatedAt ?? 'none'}`}
      {...props}
    />
  );
}

function formatMappedUnitsSummary(
  bucket: AllocationBucket,
  categoryById: ReadonlyMap<string, ExpenseCategory>,
): string {
  const catNames = getAllocationBucketCategoryIds(bucket).map(
    (id) => categoryById.get(id)?.name ?? id,
  );
  const includesInv = bucketIncludesInvestments(bucket);
  const units = includesInv ? ['Investments', ...catNames] : catNames;
  if (units.length === 0) {
    return 'Standalone';
  }
  if (units.length <= 2) {
    return units.join(', ');
  }
  return `${units[0]}, ${units[1]} +${units.length - 2}`;
}

function parseSignedRupees(
  raw: string,
  label: string,
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned.length === 0) {
    return { ok: true, paise: 0 };
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: `${label} must be a valid rupee amount.` };
  }
  return { ok: true, paise: rupeesToPaise(parsed) };
}

function formatPaiseInput(paise: number): string {
  return paise === 0 ? '' : String(paise / 100);
}

function computeAutoBudgetSumPaise(
  budgetConfig: BudgetConfig | null,
  nextTxType: BucketTxType | null,
  nextCatIds: readonly string[],
): number {
  if (!nextTxType || nextTxType === 'savings') {
    return 0;
  }
  if (nextTxType === 'investments') {
    return budgetConfig?.monthlyInvestmentTargetPaise ?? 0;
  }
  let total = 0;
  for (const catId of nextCatIds) {
    total += budgetConfig?.categoryLimits[catId] ?? 0;
  }
  return total;
}

function buildEditFormDefaults(
  bucket: AllocationBucket,
  existingSnapshot: MonthlyBalanceSnapshot | null,
  budgetConfig: BudgetConfig | null,
) {
  const catIds = getAllocationBucketCategoryIds(bucket);
  const hasInv = bucketIncludesInvestments(bucket);
  const nextTxType: BucketTxType =
    catIds.length > 0 ? 'expenses' : hasInv ? 'investments' : 'savings';
  const nextScope: BucketScope = nextTxType === 'investments' ? 'group' : 'category';
  const isManual = bucket.defaultMonthlyAllocationPaise !== null;
  const autoSum = computeAutoBudgetSumPaise(budgetConfig, nextTxType, catIds);

  return {
    nameInput: bucket.name,
    openingInput: formatPaiseInput(existingSnapshot?.allocationOpeningsPaise[bucket.id] ?? 0),
    txType: nextTxType,
    scope: nextScope,
    selectedCategoryIds: catIds,
    hasManuallyEditedContribution: isManual,
    defaultAllocInput: isManual
      ? String((bucket.defaultMonthlyAllocationPaise ?? 0) / 100)
      : autoSum > 0
        ? String(autoSum / 100)
        : '',
    iconInput: bucket.icon,
    colorInput: bucket.colorToken,
    monthEndPolicy: getAllocationBucketMonthEndPolicy(bucket),
  };
}

function ManageAllocationBucketsInner({
  visible,
  initialMode = 'list',
  initialEditBucket = null,
  monthLabel,
  buckets,
  categories,
  existingSnapshot,
  budgetConfig,
  userUid,
  isSaving,
  onSaveBucket,
  onClose,
}: ManageAllocationBucketsSheetProps) {
  const { palette } = useTheme();
  const initialEditDefaults = initialEditBucket
    ? buildEditFormDefaults(initialEditBucket, existingSnapshot, budgetConfig)
    : null;

  const [view, setView] = useState<'list' | 'form'>(
    initialEditBucket || initialMode === 'create' ? 'form' : 'list',
  );
  const [editing, setEditing] = useState<AllocationBucket | null>(initialEditBucket);
  const [nameInput, setNameInput] = useState(initialEditDefaults?.nameInput ?? '');
  const [openingInput, setOpeningInput] = useState(initialEditDefaults?.openingInput ?? '');
  const [txType, setTxType] = useState<BucketTxType | null>(initialEditDefaults?.txType ?? null);
  const [txDropdownOpen, setTxDropdownOpen] = useState(false);
  const [scope, setScope] = useState<BucketScope>(initialEditDefaults?.scope ?? 'category');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(
    initialEditDefaults?.selectedCategoryIds ?? [],
  );
  const [defaultAllocInput, setDefaultAllocInput] = useState(
    initialEditDefaults?.defaultAllocInput ?? '',
  );
  const [hasManuallyEditedContribution, setHasManuallyEditedContribution] = useState(
    initialEditDefaults?.hasManuallyEditedContribution ?? false,
  );
  const [iconInput, setIconInput] = useState<CategoryIconKey>(
    initialEditDefaults?.iconInput ?? 'wallet',
  );
  const [colorInput, setColorInput] = useState<CategoryColorToken>(
    initialEditDefaults?.colorInput ?? 'blue',
  );
  const [monthEndPolicy, setMonthEndPolicy] = useState<AllocationMonthEndPolicy>(
    initialEditDefaults?.monthEndPolicy ?? 'rollover',
  );
  const [error, setError] = useState<string | null>(null);

  const sortedBuckets = useMemo(
    () =>
      buckets
        .filter((b) => b.deletedAt === null)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [buckets],
  );

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((c) => c.deletedAt === null && c.isActive && c.kind === 'expense')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categories],
  );

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const { activeCategoryOwnerMap, activeInvestmentsOwnerName } = useMemo(() => {
    const ownerMap = new Map<string, string>();
    let invOwner: string | null = null;
    for (const b of sortedBuckets) {
      if (b.id === editing?.id || !b.isActive) {
        continue;
      }
      for (const catId of getAllocationBucketCategoryIds(b)) {
        ownerMap.set(catId, b.name);
      }
      if (bucketIncludesInvestments(b)) {
        invOwner = b.name;
      }
    }
    return { activeCategoryOwnerMap: ownerMap, activeInvestmentsOwnerName: invOwner };
  }, [editing?.id, sortedBuckets]);

  const syncAutoContribution = (
    nextTxType: BucketTxType | null,
    nextCatIds: readonly string[],
    manualFlag: boolean,
  ) => {
    if (manualFlag) {
      return;
    }
    const sum = computeAutoBudgetSumPaise(budgetConfig, nextTxType, nextCatIds);
    setDefaultAllocInput(sum > 0 ? String(sum / 100) : '');
  };

  const autoBudgetSumPaise = computeAutoBudgetSumPaise(budgetConfig, txType, selectedCategoryIds);
  const selectedTxLabel = txType
    ? (TX_TYPE_OPTIONS.find((opt) => opt.value === txType)?.label ?? null)
    : null;
  const invTargetPaise = budgetConfig?.monthlyInvestmentTargetPaise ?? null;

  const takenExpenseCategoryCount = useMemo(
    () => expenseCategories.filter((c) => activeCategoryOwnerMap.has(c.id)).length,
    [activeCategoryOwnerMap, expenseCategories],
  );

  const openCreate = () => {
    setEditing(null);
    setNameInput('');
    setOpeningInput('');
    setTxType(null);
    setTxDropdownOpen(false);
    setScope('category');
    setSelectedCategoryIds([]);
    setDefaultAllocInput('');
    setHasManuallyEditedContribution(false);
    setIconInput('wallet');
    setColorInput('blue');
    setMonthEndPolicy('rollover');
    setError(null);
    setView('form');
  };

  const openEdit = (bucket: AllocationBucket) => {
    const defaults = buildEditFormDefaults(bucket, existingSnapshot, budgetConfig);

    setEditing(bucket);
    setNameInput(defaults.nameInput);
    setOpeningInput(defaults.openingInput);
    setTxType(defaults.txType);
    setTxDropdownOpen(false);
    setScope(defaults.scope);
    setSelectedCategoryIds(defaults.selectedCategoryIds);
    setHasManuallyEditedContribution(defaults.hasManuallyEditedContribution);
    setDefaultAllocInput(defaults.defaultAllocInput);
    setIconInput(defaults.iconInput);
    setColorInput(defaults.colorInput);
    setMonthEndPolicy(defaults.monthEndPolicy);
    setError(null);
    setView('form');
  };

  const handleToggleActive = async (bucket: AllocationBucket, nextActive: boolean) => {
    setError(null);
    if (nextActive) {
      const bucketCatIds = getAllocationBucketCategoryIds(bucket);
      const bucketHasInv = bucketIncludesInvestments(bucket);
      for (const other of sortedBuckets) {
        if (other.id === bucket.id || !other.isActive) {
          continue;
        }
        const otherCatSet = new Set(getAllocationBucketCategoryIds(other));
        const sharedCatId = bucketCatIds.find((catId) => otherCatSet.has(catId));
        if (sharedCatId) {
          const catName = categoryById.get(sharedCatId)?.name ?? sharedCatId;
          setError(
            `Cannot reactivate: "${other.name}" is already actively linked to ${catName}.`,
          );
          return;
        }
        if (bucketHasInv && bucketIncludesInvestments(other)) {
          setError(
            `Cannot reactivate: "${other.name}" is already actively tracking Investments.`,
          );
          return;
        }
      }
    }
    try {
      await onSaveBucket({
        ...bucket,
        isActive: nextActive,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bucket.');
    }
  };

  const handleSelectTxType = (nextType: BucketTxType) => {
    setError(null);
    setTxDropdownOpen(false);
    if (nextType === 'savings') {
      setTxType('savings');
      setScope('group');
      setSelectedCategoryIds([]);
      setMonthEndPolicy('rollover');
      syncAutoContribution('savings', [], hasManuallyEditedContribution);
      return;
    }
    if (nextType === 'investments') {
      setTxType('investments');
      setScope('group');
      setSelectedCategoryIds([]);
      if (!editing && nameInput.trim().length === 0) {
        setNameInput('Investments');
        setIconInput('trending-up');
        setColorInput('emerald');
      }
      syncAutoContribution('investments', [], hasManuallyEditedContribution);
      return;
    }
    const nextCatIds = txType === 'expenses' ? selectedCategoryIds : [];
    setTxType('expenses');
    setScope('category');
    setSelectedCategoryIds(nextCatIds);
    syncAutoContribution('expenses', nextCatIds, hasManuallyEditedContribution);
  };

  const handleSelectScope = (nextScope: BucketScope) => {
    if (txType !== 'expenses') {
      return;
    }
    setError(null);
    setScope(nextScope);
    if (nextScope === 'group') {
      const availableIds = expenseCategories
        .filter((c) => !activeCategoryOwnerMap.has(c.id))
        .map((c) => c.id);
      setSelectedCategoryIds(availableIds);
      if (!editing && nameInput.trim().length === 0) {
        setNameInput('Expenses');
      }
      syncAutoContribution('expenses', availableIds, hasManuallyEditedContribution);
    }
  };

  const handleToggleCategory = (cat: ExpenseCategory) => {
    const exists = selectedCategoryIds.includes(cat.id);
    const nextIds = exists
      ? selectedCategoryIds.filter((id) => id !== cat.id)
      : [...selectedCategoryIds, cat.id];

    if (!exists && !editing && selectedCategoryIds.length === 0 && nameInput.trim().length === 0) {
      setNameInput(cat.name);
      setIconInput(cat.icon);
      setColorInput(cat.colorToken);
    }
    setSelectedCategoryIds(nextIds);
    syncAutoContribution('expenses', nextIds, hasManuallyEditedContribution);
  };

  const handleUseAutoContribution = () => {
    setHasManuallyEditedContribution(false);
    setDefaultAllocInput(autoBudgetSumPaise > 0 ? String(autoBudgetSumPaise / 100) : '');
  };

  const handleSave = async () => {
    setError(null);
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setError('Enter a bucket name.');
      return;
    }

    const parsedOpening = parseSignedRupees(openingInput, 'Opening balance');
    if (!parsedOpening.ok) {
      setError(parsedOpening.error);
      return;
    }

    if (!txType) {
      setError('Select a transaction type.');
      return;
    }

    if (txType === 'expenses') {
      if (selectedCategoryIds.length === 0) {
        setError('Select at least one expense category.');
        return;
      }
      for (const catId of selectedCategoryIds) {
        const ownerName = activeCategoryOwnerMap.get(catId);
        if (ownerName) {
          const catName = categoryById.get(catId)?.name ?? catId;
          setError(`${catName} is already linked to "${ownerName}".`);
          return;
        }
      }
    }

    if (txType === 'investments' && activeInvestmentsOwnerName) {
      setError(`Investments is already linked to "${activeInvestmentsOwnerName}".`);
      return;
    }

    let defaultMonthlyAllocationPaise: number | null = null;
    const cleanedDefault = defaultAllocInput.replace(/,/g, '').trim();
    if (cleanedDefault.length > 0) {
      const parsed = Number(cleanedDefault);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError('Monthly contribution must be a non-negative rupee amount.');
        return;
      }
      const parsedPaise = rupeesToPaise(parsed);
      if (!hasManuallyEditedContribution && autoBudgetSumPaise > 0 && parsedPaise === autoBudgetSumPaise) {
        defaultMonthlyAllocationPaise = null;
      } else {
        defaultMonthlyAllocationPaise = parsedPaise;
      }
    }

    const derivedKind: AllocationBucketKind =
      txType === 'expenses'
        ? 'category'
        : txType === 'investments'
          ? 'investment'
          : 'standalone';

    const nowIso = new Date().toISOString();
    const maxSortOrder = sortedBuckets.reduce((max, b) => Math.max(max, b.sortOrder), -1);

    const payload: AllocationBucket = {
      id: editing?.id ?? `bkt_${generateId().slice(0, 8)}`,
      name: trimmedName.slice(0, 40),
      kind: derivedKind,
      linkedCategoryId: txType === 'expenses' ? (selectedCategoryIds[0] ?? null) : null,
      linkedCategoryIds: txType === 'expenses' ? selectedCategoryIds : [],
      includesInvestments:
        txType === 'investments'
          ? true
          : txType === 'expenses'
            ? (editing?.includesInvestments ?? false)
            : false,
      defaultMonthlyAllocationPaise,
      monthEndPolicy: derivedKind === 'standalone' ? 'rollover' : monthEndPolicy,
      icon: iconInput,
      colorToken: colorInput,
      isActive: editing?.isActive ?? true,
      sortOrder: editing?.sortOrder ?? maxSortOrder + 1,
      createdByUid: editing?.createdByUid ?? userUid,
      createdAt: editing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: editing?.schemaVersion ?? EXPENSE_SCHEMA_VERSION,
    };

    try {
      await onSaveBucket(payload, parsedOpening.paise);
      if (initialEditBucket || (initialMode === 'create' && !editing)) {
        onClose();
      } else {
        setView('list');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save allocation bucket.');
    }
  };

  const title =
    view === 'list'
      ? 'Manage Allocation Buckets'
      : editing
        ? 'Edit Allocation Bucket'
        : 'New Allocation Bucket';

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        view === 'list' ? (
          <Button
            label="New Allocation Bucket"
            leftIcon={<Plus size={16} color={palette.primaryForeground} />}
            onPress={openCreate}
          />
        ) : (
          <Button
            label={isSaving ? 'Saving...' : editing ? 'Save Bucket' : 'Create Bucket'}
            loading={isSaving}
            onPress={() => void handleSave()}
          />
        )
      }
    >
      {error ? <ErrorBanner message={error} /> : null}

      {view === 'list' ? (
        sortedBuckets.length === 0 ? (
          <EmptyState
            icon={<Wallet size={22} color={palette.primary} />}
            title="No allocation buckets yet"
            description="Create virtual buckets for savings, expenses, or investments to track your monthly plan."
          />
        ) : (
          <View>
            {sortedBuckets.map((bucket, idx) => {
              const unitSummary = formatMappedUnitsSummary(bucket, categoryById);
              const fallback = resolveBucketFallbackContribution(bucket, budgetConfig);
              const subtitle = [
                unitSummary,
                bucket.defaultMonthlyAllocationPaise !== null
                  ? `Default ${formatPaise(bucket.defaultMonthlyAllocationPaise, { round: true })}`
                  : fallback.contributionPaise > 0
                    ? `Auto ${formatPaise(fallback.contributionPaise, { round: true })}`
                    : null,
              ]
                .filter(Boolean)
                .join(' · ');

              return (
                <React.Fragment key={bucket.id}>
                  {idx > 0 ? <Separator /> : null}
                  <ListRow
                    icon={
                      <CategoryBadge
                        icon={bucket.icon}
                        colorToken={bucket.colorToken}
                        size="sm"
                      />
                    }
                    title={bucket.name}
                    subtitle={subtitle}
                    rightSlot={
                      <View className="flex-row items-center gap-2">
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${bucket.name}`}
                          onPress={() => openEdit(bucket)}
                          className="h-9 w-9 items-center justify-center rounded-xl bg-muted active:opacity-75"
                        >
                          <Pencil size={15} color={palette.foreground} />
                        </Pressable>
                        <Toggle
                          accessibilityLabel={`Toggle ${bucket.name}`}
                          value={bucket.isActive}
                          disabled={isSaving}
                          onValueChange={(next) => void handleToggleActive(bucket, next)}
                        />
                      </View>
                    }
                  />
                </React.Fragment>
              );
            })}
          </View>
        )
      ) : (
        <View className="gap-3">
          {!initialEditBucket && (sortedBuckets.length > 0 || initialMode === 'list') ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to all buckets"
              onPress={() => {
                setError(null);
                setView('list');
              }}
              className="flex-row items-center gap-1 self-start rounded-lg py-1 pr-2 active:opacity-75"
            >
              <ChevronLeft size={16} color={palette.primary} />
              <Text variant="caption" className="font-semibold text-primary">
                All Buckets
              </Text>
            </Pressable>
          ) : null}

          <TextField
            label="Bucket Name *"
            value={nameInput}
            onChangeText={setNameInput}
            placeholder="e.g., Daily Living, Emergency Fund"
            maxLength={40}
          />

          <TextField
            label={`Opening Balance (${monthLabel}) (₹)`}
            infoTip={`Starting balance for ${monthLabel}. Negative values are allowed. Leave blank for ₹0.`}
            value={openingInput}
            onChangeText={setOpeningInput}
            placeholder="0"
            keyboardType="numbers-and-punctuation"
            maxLength={18}
          />

          <View className="gap-1.5">
            <Text variant="caption" className="font-medium">
              Transaction Type *
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Select transaction type"
              onPress={() => setTxDropdownOpen((prev) => !prev)}
              className="min-h-[48px] flex-row items-center justify-between gap-2 rounded-xl border border-input bg-muted px-3 py-2 active:opacity-80"
            >
              <View className="flex-1">
                <Text
                  variant="body"
                  numberOfLines={1}
                  className={selectedTxLabel ? 'font-medium' : 'text-muted-foreground'}
                >
                  {selectedTxLabel ?? 'Select'}
                </Text>
              </View>
              {txDropdownOpen ? (
                <ChevronUp size={18} color={palette.mutedForeground} />
              ) : (
                <ChevronDown size={18} color={palette.mutedForeground} />
              )}
            </Pressable>

            {txDropdownOpen ? (
              <View className="overflow-hidden rounded-xl border border-border bg-background">
                {TX_TYPE_OPTIONS.map((opt, idx) => {
                  const isSelected = txType === opt.value;
                  return (
                    <React.Fragment key={opt.value}>
                      {idx > 0 ? <Separator /> : null}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => handleSelectTxType(opt.value)}
                        className="min-h-[50px] flex-row items-center justify-between gap-2 px-3 py-2 active:opacity-75"
                      >
                        <View className="flex-1 gap-0.5">
                          <Text variant="body" numberOfLines={1} className="font-medium">
                            {opt.label}
                          </Text>
                          <Text variant="caption" numberOfLines={1}>
                            {opt.subtitle}
                          </Text>
                        </View>
                        {isSelected ? <Check size={16} color={palette.primary} /> : null}
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </View>
            ) : null}
          </View>

          {txType === 'expenses' || txType === 'investments' ? (
            <View className="gap-2">
              <Text variant="caption" className="font-medium">
                Scope
              </Text>
              <SegmentedControl<BucketScope>
                accessibilityLabel="Allocation bucket scope"
                value={txType === 'investments' ? 'group' : scope}
                disabled={txType === 'investments'}
                onChange={handleSelectScope}
                options={[
                  {
                    value: 'group',
                    label: 'Group',
                    renderIcon: (selected) => (
                      <Layers
                        size={13}
                        color={selected ? palette.primary : palette.mutedForeground}
                      />
                    ),
                  },
                  {
                    value: 'category',
                    label: 'Category',
                    renderIcon: (selected) => (
                      <ListChecks
                        size={13}
                        color={selected ? palette.primary : palette.mutedForeground}
                      />
                    ),
                  },
                ]}
              />

              {txType === 'investments' ? (
                <View className="gap-1.5 rounded-xl border border-border bg-muted/60 px-3 py-2.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text variant="caption" className="font-medium text-foreground">
                      Investments group budget
                    </Text>
                    <Text variant="caption" tabular className="font-semibold text-foreground">
                      {invTargetPaise != null
                        ? `${formatPaise(invTargetPaise, { round: true })}/mo`
                        : 'Not set'}
                    </Text>
                  </View>
                  <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
                    Investments budgets are configured at the group level (locked for now).
                  </Text>
                  {activeInvestmentsOwnerName ? (
                    <Text variant="caption" className="font-medium text-warning">
                      {`Already linked to "${activeInvestmentsOwnerName}".`}
                    </Text>
                  ) : null}
                </View>
              ) : scope === 'group' ? (
                <View className="gap-1 rounded-xl border border-border bg-muted/60 px-3 py-2.5">
                  <Text variant="caption" tabular className="font-medium text-foreground">
                    {`Includes ${selectedCategoryIds.length} available expense ${selectedCategoryIds.length === 1 ? 'category' : 'categories'}.`}
                  </Text>
                  {takenExpenseCategoryCount > 0 ? (
                    <Text
                      variant="caption"
                      className="text-[11px] leading-4 text-muted-foreground/80"
                    >
                      {`${takenExpenseCategoryCount} ${takenExpenseCategoryCount === 1 ? 'category is' : 'categories are'} already linked to other buckets and excluded.`}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View className="gap-1.5">
                  <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
                    Select one or more expense categories to combine in this bucket.
                  </Text>
                  <View className="overflow-hidden rounded-xl border border-border bg-background">
                    {expenseCategories.map((cat, idx) => {
                      const ownerName = activeCategoryOwnerMap.get(cat.id);
                      const isTaken = Boolean(ownerName);
                      const isChecked = selectedCategoryIds.includes(cat.id);
                      const catLimitPaise = budgetConfig?.categoryLimits[cat.id];
                      return (
                        <React.Fragment key={cat.id}>
                          {idx > 0 ? <Separator /> : null}
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: isChecked, disabled: isTaken }}
                            disabled={isTaken}
                            onPress={() => handleToggleCategory(cat)}
                            className={`min-h-[48px] flex-row items-center gap-2.5 px-3 py-2 ${isTaken ? 'opacity-45' : 'active:opacity-75'}`}
                          >
                            <View
                              className={`h-5 w-5 items-center justify-center rounded-md border ${
                                isChecked
                                  ? 'border-primary bg-primary'
                                  : 'border-input bg-background'
                              }`}
                            >
                              {isChecked ? (
                                <Check
                                  size={13}
                                  strokeWidth={3}
                                  color={palette.primaryForeground}
                                />
                              ) : null}
                            </View>
                            <CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />
                            <View className="flex-1 gap-0.5">
                              <Text variant="body" numberOfLines={1}>
                                {cat.name}
                              </Text>
                              <Text variant="caption" tabular className="text-[11px] leading-4">
                                {catLimitPaise != null
                                  ? `${formatPaise(catLimitPaise, { round: true })}/mo`
                                  : 'NA'}
                              </Text>
                            </View>
                            {isTaken ? <Badge label="Linked" variant="default" /> : null}
                          </Pressable>
                        </React.Fragment>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          ) : null}

          <View className="gap-1">
            <TextField
              label="Monthly Contribution (₹)"
              infoTip="Auto-filled from Budgets & Limits based on your selection above. Edit if you want a custom monthly amount."
              value={defaultAllocInput}
              onChangeText={(text) => {
                setHasManuallyEditedContribution(true);
                setDefaultAllocInput(text);
              }}
              placeholder={autoBudgetSumPaise > 0 ? String(autoBudgetSumPaise / 100) : '0'}
              keyboardType="decimal-pad"
              maxLength={16}
            />
            {!hasManuallyEditedContribution && autoBudgetSumPaise > 0 ? (
              <Text variant="caption" tabular className="text-[11px] leading-4 text-muted-foreground/80">
                {`Synced with Budgets & Limits (${formatPaise(autoBudgetSumPaise, { round: true })}/mo). Edit to override.`}
              </Text>
            ) : hasManuallyEditedContribution && autoBudgetSumPaise > 0 ? (
              <View className="flex-row flex-wrap items-center gap-x-2 gap-y-0.5">
                <Text
                  variant="caption"
                  tabular
                  className="text-[11px] leading-4 text-muted-foreground/80"
                >
                  {`Custom amount (linked budgets total ${formatPaise(autoBudgetSumPaise, { round: true })}/mo).`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Use auto budget sum"
                  onPress={handleUseAutoContribution}
                  className="active:opacity-75"
                >
                  <Text variant="caption" className="text-[11px] font-semibold leading-4 text-primary">
                    Use auto
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
                Optional recurring monthly amount. Leave blank for ₹0.
              </Text>
            )}
          </View>

          {txType === 'expenses' || txType === 'investments' ? (
            <View className="gap-1.5">
              <Text variant="caption" className="font-medium">
                Month-End Behavior
              </Text>
              <SegmentedControl<AllocationMonthEndPolicy>
                accessibilityLabel="Month-end behavior"
                value={monthEndPolicy}
                onChange={setMonthEndPolicy}
                options={[
                  { value: 'rollover', label: 'Rollover' },
                  { value: 'sweep_to_buffer', label: 'Sweep to Buffer' },
                ]}
              />
              <Text variant="caption" className="text-[11px] leading-4 text-muted-foreground/80">
                {monthEndPolicy === 'rollover'
                  ? 'Posts Allocated − Used as closing entry and carries the balance forward.'
                  : 'Sweeps the full closing balance (excess or deficit) into Buffer, resetting next month to ₹0.'}
              </Text>
            </View>
          ) : null}

          <View className="gap-2">
            <Text variant="caption" className="font-medium">
              Icon
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {CATEGORY_ICON_KEYS.map((key) => {
                const selected = key === iconInput;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setIconInput(key)}
                    className={`rounded-xl p-1 ${
                      selected ? 'border-2 border-primary' : 'border border-transparent'
                    }`}
                  >
                    <CategoryBadge icon={key} colorToken={colorInput} size="sm" />
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}
