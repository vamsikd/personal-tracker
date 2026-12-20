import {
  Check,
  ChevronLeft,
  Layers,
  Pencil,
  Plus,
  TrendingUp,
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
  CATEGORY_COLOR_TOKENS,
  CATEGORY_ICON_KEYS,
  type CategoryColorToken,
  type CategoryIconKey,
  EXPENSE_SCHEMA_VERSION,
  type ExpenseCategory,
} from '../domain';

import { CategoryBadge, getCategorySwatch } from './categoryVisuals';

export interface ManageAllocationBucketsSheetProps {
  visible: boolean;
  initialMode?: 'list' | 'create';
  buckets: readonly AllocationBucket[];
  categories: readonly ExpenseCategory[];
  userUid: string;
  isSaving: boolean;
  onUpsertBucket: (bucket: AllocationBucket) => Promise<void>;
  onClose: () => void;
}

export function ManageAllocationBucketsSheet(props: ManageAllocationBucketsSheetProps) {
  if (!props.visible) {
    return null;
  }

  return (
    <ManageAllocationBucketsInner
      key={`${props.initialMode ?? 'list'}-${props.buckets.length}`}
      {...props}
    />
  );
}

function formatKindLabel(kind: AllocationBucketKind): string {
  switch (kind) {
    case 'category':
      return 'Category';
    case 'investment':
      return 'Investment';
    case 'standalone':
      return 'Standalone';
  }
}

function ManageAllocationBucketsInner({
  visible,
  initialMode = 'list',
  buckets,
  categories,
  userUid,
  isSaving,
  onUpsertBucket,
  onClose,
}: ManageAllocationBucketsSheetProps) {
  const { palette, resolvedTheme } = useTheme();
  const [view, setView] = useState<'list' | 'form'>(initialMode === 'create' ? 'form' : 'list');
  const [editing, setEditing] = useState<AllocationBucket | null>(null);
  const [kind, setKind] = useState<AllocationBucketKind>('category');
  const [nameInput, setNameInput] = useState('');
  const [linkedCategoryId, setLinkedCategoryId] = useState<string | null>(null);
  const [defaultAllocInput, setDefaultAllocInput] = useState('');
  const [iconInput, setIconInput] = useState<CategoryIconKey>('wallet');
  const [colorInput, setColorInput] = useState<CategoryColorToken>('blue');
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

  const activeLinkedCategoryIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of sortedBuckets) {
      if (
        b.id !== editing?.id &&
        b.isActive &&
        b.kind === 'category' &&
        b.linkedCategoryId
      ) {
        set.add(b.linkedCategoryId);
      }
    }
    return set;
  }, [editing?.id, sortedBuckets]);

  const openCreate = () => {
    setEditing(null);
    setKind('category');
    setNameInput('');
    setLinkedCategoryId(null);
    setDefaultAllocInput('');
    setIconInput('wallet');
    setColorInput('blue');
    setError(null);
    setView('form');
  };

  const openEdit = (bucket: AllocationBucket) => {
    setEditing(bucket);
    setKind(bucket.kind);
    setNameInput(bucket.name);
    setLinkedCategoryId(bucket.linkedCategoryId);
    setDefaultAllocInput(
      bucket.defaultMonthlyAllocationPaise !== null
        ? String(bucket.defaultMonthlyAllocationPaise / 100)
        : '',
    );
    setIconInput(bucket.icon);
    setColorInput(bucket.colorToken);
    setError(null);
    setView('form');
  };

  const handleToggleActive = async (bucket: AllocationBucket, nextActive: boolean) => {
    setError(null);
    if (nextActive && bucket.kind === 'category' && bucket.linkedCategoryId) {
      const conflict = sortedBuckets.find(
        (b) =>
          b.id !== bucket.id &&
          b.isActive &&
          b.kind === 'category' &&
          b.linkedCategoryId === bucket.linkedCategoryId,
      );
      if (conflict) {
        setError(
          `Cannot reactivate: "${conflict.name}" is already actively linked to that category.`,
        );
        return;
      }
    }
    try {
      await onUpsertBucket({
        ...bucket,
        isActive: nextActive,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bucket.');
    }
  };

  const handleSave = async () => {
    setError(null);
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setError('Enter a bucket name.');
      return;
    }

    if (kind === 'category') {
      if (!linkedCategoryId) {
        setError('Select an expense category to link.');
        return;
      }
      if (activeLinkedCategoryIds.has(linkedCategoryId)) {
        setError('That category is already linked to another active allocation bucket.');
        return;
      }
    }

    let defaultMonthlyAllocationPaise: number | null = null;
    const cleanedDefault = defaultAllocInput.replace(/,/g, '').trim();
    if (cleanedDefault.length > 0) {
      const parsed = Number(cleanedDefault);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError('Default monthly allocation must be a non-negative rupee amount.');
        return;
      }
      defaultMonthlyAllocationPaise = rupeesToPaise(parsed);
    }

    const nowIso = new Date().toISOString();
    const maxSortOrder = sortedBuckets.reduce((max, b) => Math.max(max, b.sortOrder), -1);

    const payload: AllocationBucket = {
      id: editing?.id ?? `bkt_${generateId().slice(0, 8)}`,
      name: trimmedName.slice(0, 40),
      kind,
      linkedCategoryId: kind === 'category' ? linkedCategoryId : null,
      defaultMonthlyAllocationPaise,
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
      await onUpsertBucket(payload);
      if (initialMode === 'create' && !editing) {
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
            label={isSaving ? 'Saving...' : 'Save Bucket'}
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
            description="Create category, investment, or standalone sinking-fund buckets to reconcile your monthly net position."
          />
        ) : (
          <View>
            {sortedBuckets.map((bucket, idx) => {
              const linkedCat = bucket.linkedCategoryId
                ? categoryById.get(bucket.linkedCategoryId)
                : undefined;
              const subtitle = [
                formatKindLabel(bucket.kind),
                linkedCat?.name,
                bucket.defaultMonthlyAllocationPaise !== null
                  ? `Default ${formatPaise(bucket.defaultMonthlyAllocationPaise, { round: true, spaced: true })}`
                  : bucket.kind === 'standalone'
                    ? null
                    : 'Auto from Budget',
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
          {sortedBuckets.length > 0 || initialMode === 'list' ? (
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

          <SegmentedControl<AllocationBucketKind>
            accessibilityLabel="Allocation bucket kind"
            value={kind}
            onChange={(next) => {
              setKind(next);
              if (next !== 'category') {
                setLinkedCategoryId(null);
              }
            }}
            options={[
              {
                value: 'category',
                label: 'Category',
                renderIcon: (selected) => (
                  <Layers
                    size={13}
                    color={selected ? palette.primary : palette.mutedForeground}
                  />
                ),
              },
              {
                value: 'investment',
                label: 'Investment',
                renderIcon: (selected) => (
                  <TrendingUp
                    size={13}
                    color={selected ? palette.primary : palette.mutedForeground}
                  />
                ),
              },
              {
                value: 'standalone',
                label: 'Standalone',
                renderIcon: (selected) => (
                  <Wallet
                    size={13}
                    color={selected ? palette.primary : palette.mutedForeground}
                  />
                ),
              },
            ]}
          />

          <TextField
            label="Bucket Name *"
            value={nameInput}
            onChangeText={setNameInput}
            placeholder={
              kind === 'category'
                ? 'e.g., Groceries Fund'
                : kind === 'investment'
                  ? 'e.g., Investments'
                  : 'e.g., Buffer Savings'
            }
            maxLength={40}
          />

          {kind === 'category' ? (
            <View className="gap-1.5">
              <Text variant="caption" className="font-medium">
                Linked Expense Category *
              </Text>
              <View className="overflow-hidden rounded-xl border border-border bg-background">
                {expenseCategories.map((cat, idx) => {
                  const isTaken = activeLinkedCategoryIds.has(cat.id);
                  const isSelected = linkedCategoryId === cat.id;
                  return (
                    <React.Fragment key={cat.id}>
                      {idx > 0 ? <Separator /> : null}
                      <Pressable
                        accessibilityRole="button"
                        disabled={isTaken}
                        onPress={() => {
                          setLinkedCategoryId(cat.id);
                          if (!editing && nameInput.trim().length === 0) {
                            setNameInput(cat.name);
                            setIconInput(cat.icon);
                            setColorInput(cat.colorToken);
                          }
                        }}
                        className={`min-h-[44px] flex-row items-center gap-2.5 px-3 py-2 ${isTaken ? 'opacity-45' : 'active:opacity-75'}`}
                      >
                        <CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />
                        <Text variant="body" numberOfLines={1} className="flex-1">
                          {cat.name}
                        </Text>
                        {isTaken ? (
                          <Badge label="Linked" variant="default" />
                        ) : isSelected ? (
                          <Check size={16} color={palette.primary} />
                        ) : null}
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </View>
            </View>
          ) : null}

          <TextField
            label="Default Monthly Allocation (₹)"
            infoTip="Optional default amount added each month. Leave blank to automatically pull from Budgets & Limits for linked categories or investments."
            value={defaultAllocInput}
            onChangeText={setDefaultAllocInput}
            placeholder="Auto from budget"
            keyboardType="decimal-pad"
            maxLength={16}
          />

          <View className="gap-2">
            <Text variant="caption" className="font-medium">
              Color
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {CATEGORY_COLOR_TOKENS.map((token) => {
                const swatch = getCategorySwatch(token, resolvedTheme);
                const selected = token === colorInput;
                return (
                  <Pressable
                    key={token}
                    onPress={() => setColorInput(token)}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: swatch.fg,
                      borderWidth: selected ? 3 : 0,
                      borderColor: palette.foreground,
                    }}
                  />
                );
              })}
            </View>
          </View>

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
