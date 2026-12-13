import { useRouter } from 'expo-router';
import { Pencil, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  FloatingActionButton,
  ListRow,
  ScreenHeader,
  Separator,
  TabBar,
  TabContent,
  Text,
  TextField,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { generateId } from '@/core/utils';

import {
  CATEGORY_COLOR_TOKENS,
  CATEGORY_ICON_KEYS,
  CATEGORY_KINDS,
  type CategoryColorToken,
  type CategoryIconKey,
  type CategoryKind,
  EXPENSE_SCHEMA_VERSION,
  type ExpenseCategory,
} from '../domain';
import { useExpenseCategories, useExpenseSpace, useUpsertCategory } from '../hooks';

import { CategoryBadge, getCategorySwatch } from './categoryVisuals';

export function ExpenseCategoriesScreen() {
  const router = useRouter();
  const { palette, resolvedTheme } = useTheme();
  const { userUid, canWrite } = useExpenseSpace();
  const readOnly = !canWrite;
  const { categories } = useExpenseCategories();
  const upsertMutation = useUpsertCategory();

  const [activeKind, setActiveKind] = useState<CategoryKind>('expense');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [iconInput, setIconInput] = useState<CategoryIconKey>('tag');
  const [colorInput, setColorInput] = useState<CategoryColorToken>('blue');
  const [subcategoriesInput, setSubcategoriesInput] = useState<string[]>([]);
  const [newSubcategoryInput, setNewSubcategoryInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.kind === activeKind),
    [activeKind, categories],
  );

  const openCreateModal = () => {
    setEditing(null);
    setNameInput('');
    setSubcategoriesInput([]);
    setNewSubcategoryInput('');
    setIconInput(
      activeKind === 'income'
        ? 'wallet'
        : activeKind === 'investment'
          ? 'trending-up'
          : activeKind === 'transfer' || activeKind === 'advance'
            ? 'arrow-left-right'
            : 'tag',
    );
    setColorInput(
      activeKind === 'transfer'
        ? 'slate'
        : activeKind === 'investment'
          ? 'emerald'
          : activeKind === 'advance'
            ? 'amber'
            : 'blue',
    );
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (cat: ExpenseCategory) => {
    setEditing(cat);
    setNameInput(cat.name);
    setSubcategoriesInput(cat.subcategories ? [...cat.subcategories] : []);
    setNewSubcategoryInput('');
    setIconInput(cat.icon);
    setColorInput(cat.colorToken);
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddSubcategory = () => {
    const trimmed = newSubcategoryInput.trim().slice(0, 40);
    if (!trimmed) {
      return;
    }
    if (subcategoriesInput.length >= 30) {
      setFormError('Maximum 30 subcategories allowed per category.');
      return;
    }
    if (subcategoriesInput.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setNewSubcategoryInput('');
      return;
    }
    setSubcategoriesInput((prev) => [...prev, trimmed]);
    setNewSubcategoryInput('');
  };

  const handleSave = async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length === 0) {
      setFormError('Enter a category name.');
      return;
    }
    const nowIso = new Date().toISOString();
    const targetKind = editing?.kind ?? activeKind;
    const pendingSub = newSubcategoryInput.trim().slice(0, 40);
    const mergedSubs =
      pendingSub.length > 0 &&
      subcategoriesInput.length < 30 &&
      !subcategoriesInput.some((s) => s.toLowerCase() === pendingSub.toLowerCase())
        ? [...subcategoriesInput, pendingSub]
        : subcategoriesInput;

    const payload: ExpenseCategory = {
      id: editing?.id ?? `cat_${generateId().slice(0, 8)}`,
      name: trimmed.slice(0, 40),
      kind: targetKind,
      icon: iconInput,
      colorToken: colorInput,
      isActive: editing?.isActive ?? true,
      ...(editing?.isDefault !== undefined ? { isDefault: editing.isDefault } : {}),
      ...(targetKind === 'expense' ? { subcategories: mergedSubs } : {}),
      createdByUid: editing?.createdByUid === 'system' ? userUid : (editing?.createdByUid ?? userUid),
      createdAt: editing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };

    try {
      await upsertMutation.mutateAsync(payload);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save category.');
    }
  };

  const handleToggleActive = async (cat: ExpenseCategory, nextActive: boolean) => {
    const nowIso = new Date().toISOString();
    await upsertMutation.mutateAsync({
      ...cat,
      isActive: nextActive,
      createdByUid: cat.createdByUid === 'system' ? userUid : cat.createdByUid,
      updatedAt: nowIso,
    });
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Categories"
        subtitle={readOnly ? 'Shared space categories (read-only)' : 'Enable, disable, or add custom categories'}
        onBack={() => router.back()}
        backLabel="Back"
        rightSlot={readOnly ? <Badge label="Read-only" variant="warning" /> : undefined}
      />

      <TabBar
        accessibilityLabel="Category kind tabs"
        value={activeKind}
        onChange={setActiveKind}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
          { value: 'investment', label: 'Invest' },
          { value: 'transfer', label: 'Transfer' },
          { value: 'advance', label: 'Advance' },
        ]}
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-24 pt-3">
        {upsertMutation.error ? (
          <ErrorBanner
            message={
              upsertMutation.error instanceof Error
                ? upsertMutation.error.message
                : 'Failed to update category.'
            }
          />
        ) : null}

        <TabContent activeIndex={CATEGORY_KINDS.indexOf(activeKind)}>
          <Card className="px-3 py-1">
            {visibleCategories.map((cat, idx) => {
              const subCount = cat.subcategories?.length ?? 0;
              const statusLabel = cat.isActive ? (cat.isDefault ? 'Default' : 'Custom') : 'Disabled';
              const subtitle =
                subCount > 0
                  ? `${statusLabel} · ${subCount} ${subCount === 1 ? 'subcategory' : 'subcategories'}`
                  : statusLabel;
              return (
                <React.Fragment key={cat.id}>
                  {idx > 0 ? <Separator /> : null}
                  <ListRow
                    icon={<CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />}
                    title={cat.name}
                    subtitle={subtitle}
                    rightSlot={
                      readOnly ? (
                        <Badge
                          label={cat.isActive ? 'Active' : 'Disabled'}
                          variant={cat.isActive ? 'success' : 'default'}
                        />
                      ) : (
                        <View className="flex-row items-center gap-2">
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${cat.name}`}
                            onPress={() => openEditModal(cat)}
                            className="h-9 w-9 items-center justify-center rounded-xl bg-muted active:opacity-75"
                          >
                            <Pencil size={15} color={palette.foreground} />
                          </Pressable>
                          <Toggle
                            accessibilityLabel={`Toggle ${cat.name}`}
                            value={cat.isActive}
                            disabled={upsertMutation.isPending}
                            onValueChange={(next) => void handleToggleActive(cat, next)}
                          />
                        </View>
                      )
                    }
                  />
                </React.Fragment>
              );
            })}
          </Card>
        </TabContent>
      </ScrollView>

      {!readOnly ? (
        <FloatingActionButton
          accessibilityLabel="Add category"
          onPress={openCreateModal}
          respectSafeArea
        />
      ) : null}

      <BottomSheet
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? 'Edit Category'
            : `New ${
                activeKind === 'income'
                  ? 'Income'
                  : activeKind === 'investment'
                    ? 'Investment'
                    : activeKind === 'transfer'
                      ? 'Transfer'
                      : activeKind === 'advance'
                        ? 'Advance'
                        : 'Expense'
              } Category`
        }
        footer={
          <Button
            label={upsertMutation.isPending ? 'Saving...' : 'Save Category'}
            loading={upsertMutation.isPending}
            onPress={() => void handleSave()}
          />
        }
      >
        {formError ? <ErrorBanner message={formError} /> : null}

        <TextField
          label="Category name"
          value={nameInput}
          onChangeText={setNameInput}
          placeholder="e.g., Pet Care, Fitness, Freelance"
          maxLength={40}
        />

        {(editing?.kind ?? activeKind) === 'expense' ? (
          <View className="gap-2">
            <View className="gap-0.5">
              <Text variant="caption" className="font-medium">
                Subcategories (optional)
              </Text>
              <Text variant="caption">
                Leave empty for a flat category. Adds a Subcategory dropdown in entry.
              </Text>
            </View>
            <View className="flex-row items-center gap-2">
              <TextInput
                value={newSubcategoryInput}
                onChangeText={setNewSubcategoryInput}
                placeholder="e.g., Trips, Gadgets, Appliances"
                placeholderTextColor={palette.mutedForeground}
                maxLength={40}
                onSubmitEditing={handleAddSubcategory}
                style={{ color: palette.foreground }}
                className="min-h-[48px] flex-1 rounded-lg border border-input bg-muted px-3 text-[15px]"
              />
              <Button
                label="Add"
                variant="secondary"
                disabled={newSubcategoryInput.trim().length === 0}
                onPress={handleAddSubcategory}
              />
            </View>
            {subcategoriesInput.length > 0 ? (
              <View className="flex-row flex-wrap gap-1.5">
                {subcategoriesInput.map((sub) => (
                  <Pressable
                    key={sub}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove subcategory ${sub}`}
                    onPress={() =>
                      setSubcategoriesInput((prev) => prev.filter((item) => item !== sub))
                    }
                    className="flex-row items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 active:opacity-75"
                  >
                    <Text variant="caption" className="font-medium text-foreground">
                      {sub}
                    </Text>
                    <X size={12} color={palette.mutedForeground} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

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
      </BottomSheet>
    </SafeAreaView>
  );
}
