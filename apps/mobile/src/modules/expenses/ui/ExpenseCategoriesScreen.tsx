import { useRouter } from 'expo-router';
import { Pencil, Plus, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorBanner } from '@/components/feedback';
import {
  Button,
  Card,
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
  const { userUid } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const upsertMutation = useUpsertCategory();

  const [activeKind, setActiveKind] = useState<CategoryKind>('expense');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [iconInput, setIconInput] = useState<CategoryIconKey>('tag');
  const [colorInput, setColorInput] = useState<CategoryColorToken>('blue');
  const [formError, setFormError] = useState<string | null>(null);

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.kind === activeKind),
    [activeKind, categories],
  );

  const openCreateModal = () => {
    setEditing(null);
    setNameInput('');
    setIconInput(activeKind === 'income' ? 'wallet' : 'tag');
    setColorInput('blue');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (cat: ExpenseCategory) => {
    setEditing(cat);
    setNameInput(cat.name);
    setIconInput(cat.icon);
    setColorInput(cat.colorToken);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length === 0) {
      setFormError('Enter a category name.');
      return;
    }
    const nowIso = new Date().toISOString();
    const payload: ExpenseCategory = {
      id: editing?.id ?? `cat_${generateId().slice(0, 8)}`,
      name: trimmed.slice(0, 40),
      kind: editing?.kind ?? activeKind,
      icon: iconInput,
      colorToken: colorInput,
      isActive: editing?.isActive ?? true,
      isDefault: editing?.isDefault,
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
        subtitle="Enable, disable, or add custom categories"
        onBack={() => router.back()}
        backLabel="Back"
        rightSlot={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add category"
            onPress={openCreateModal}
            className="h-10 w-10 items-center justify-center rounded-xl active:opacity-75"
          >
            <Plus size={20} color={palette.primary} />
          </Pressable>
        }
      />

      <TabBar
        accessibilityLabel="Category kind tabs"
        value={activeKind}
        onChange={setActiveKind}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
        ]}
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        {upsertMutation.error ? (
          <ErrorBanner
            message={
              upsertMutation.error instanceof Error
                ? upsertMutation.error.message
                : 'Failed to update category.'
            }
          />
        ) : null}

        <TabContent activeIndex={activeKind === 'expense' ? 0 : 1}>
          <Card className="px-3 py-1">
            {visibleCategories.map((cat, idx) => (
              <React.Fragment key={cat.id}>
                {idx > 0 ? <Separator /> : null}
                <ListRow
                  icon={<CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />}
                  title={cat.name}
                  subtitle={cat.isActive ? (cat.isDefault ? 'Default' : 'Custom') : 'Disabled'}
                  rightSlot={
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
                  }
                />
              </React.Fragment>
            ))}
          </Card>
        </TabContent>
      </ScrollView>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[85%] gap-3 rounded-t-3xl border-t border-border bg-card px-4 pb-6 pt-4">
            <View className="flex-row items-center justify-between">
              <Text variant="heading">
                {editing ? 'Edit Category' : `New ${activeKind === 'income' ? 'Income' : 'Expense'} Category`}
              </Text>
              <Pressable onPress={() => setModalOpen(false)} className="p-2">
                <X size={20} color={palette.mutedForeground} />
              </Pressable>
            </View>

            <ScrollView contentContainerClassName="gap-4 pb-2">
              {formError ? <ErrorBanner message={formError} /> : null}

              <TextField
                label="Category name"
                value={nameInput}
                onChangeText={setNameInput}
                placeholder="e.g., Pet Care, Fitness, Freelance"
                maxLength={40}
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
            </ScrollView>

            <Button
              label={upsertMutation.isPending ? 'Saving...' : 'Save Category'}
              disabled={upsertMutation.isPending}
              onPress={() => void handleSave()}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
