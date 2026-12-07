import { useRouter } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Pencil, Sparkles, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  BottomSheet,
  Button,
  FloatingActionButton,
  ListRow,
  ScreenHeader,
  SectionCard,
  Separator,
  Text,
  TextField,
} from '@/components/ui';
import { useTheme } from '@/core/theme';

import {
  EXPENSE_SCHEMA_VERSION,
  type MerchantAlias,
  normalizeAliasKey,
} from '../domain';
import {
  useExpenseCategories,
  useExpenseSpace,
  useMerchantAliases,
  useRemoveMerchantAlias,
  useUpsertMerchantAlias,
} from '../hooks';

import { CategoryBadge } from './categoryVisuals';

export function MerchantAliasesScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid, canWrite } = useExpenseSpace();
  const readOnly = !canWrite;
  const { categories } = useExpenseCategories();
  const { data: aliases = [] } = useMerchantAliases();
  const upsertAliasMutation = useUpsertMerchantAlias();
  const removeAliasMutation = useRemoveMerchantAlias();

  const [aliasToDelete, setAliasToDelete] = useState<MerchantAlias | null>(null);
  const [editingAlias, setEditingAlias] = useState<MerchantAlias | null>(null);
  const [aliasModalOpen, setAliasModalOpen] = useState(false);
  const [aliasInput, setAliasInput] = useState('');
  const [merchantInput, setMerchantInput] = useState('');
  const [selectedCatId, setSelectedCatId] = useState('cat_groceries');
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [aliasError, setAliasError] = useState<string | null>(null);

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const activeCategories = categories.filter((c) => c.isActive);
  const selectedCategory =
    activeCategories.find((c) => c.id === selectedCatId) ?? activeCategories[0];

  const openCreateModal = () => {
    setEditingAlias(null);
    setAliasInput('');
    setMerchantInput('');
    setSelectedCatId(activeCategories[0]?.id ?? 'cat_groceries');
    setAliasError(null);
    setCategoryDropdownOpen(false);
    setAliasModalOpen(true);
  };

  const openEditModal = (item: MerchantAlias) => {
    setEditingAlias(item);
    setAliasInput(item.alias);
    setMerchantInput(item.merchantName);
    setSelectedCatId(item.categoryId);
    setAliasError(null);
    setCategoryDropdownOpen(false);
    setAliasModalOpen(true);
  };

  const handleSaveAlias = async () => {
    setAliasError(null);
    const key = normalizeAliasKey(aliasInput);
    if (key.length < 2) {
      setAliasError('Enter at least 2 characters for the shorthand alias.');
      return;
    }
    const merchantName = merchantInput.trim() || aliasInput.trim();
    const nowIso = new Date().toISOString();
    const sameKey = editingAlias?.normalizedAlias === key;

    try {
      await upsertAliasMutation.mutateAsync({
        id: key,
        alias: aliasInput.trim().slice(0, 50),
        normalizedAlias: key,
        merchantName: merchantName.slice(0, 60),
        categoryId: selectedCatId,
        usageCount: sameKey ? (editingAlias?.usageCount ?? 1) : 1,
        createdByUid: sameKey ? (editingAlias?.createdByUid ?? userUid) : userUid,
        createdAt: sameKey ? (editingAlias?.createdAt ?? nowIso) : nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      });

      // If the user renamed the shorthand key, remove the old alias doc so no duplicate remains.
      if (editingAlias && !sameKey) {
        await removeAliasMutation.mutateAsync(editingAlias.normalizedAlias).catch(() => undefined);
      }

      setEditingAlias(null);
      setAliasInput('');
      setMerchantInput('');
      setCategoryDropdownOpen(false);
      setAliasModalOpen(false);
    } catch (err) {
      setAliasError(err instanceof Error ? err.message : 'Unable to save alias.');
    }
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Merchant Aliases"
        subtitle={readOnly ? 'Shared merchant mappings (read-only)' : 'Shorthand notes to merchant & category'}
        onBack={() => router.back()}
        backLabel="Back"
        bordered
        rightSlot={readOnly ? <Badge label="Read-only" variant="warning" /> : undefined}
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-24 pt-3">
        <SectionCard
          title="Learned Merchant Aliases"
          infoTip="Shorthand notes (e.g., BB → BigBasket under Groceries) are matched automatically before built-in rules when typing manually or parsing SMS."
          icon={<Sparkles size={16} color={palette.primary} />}
          count={aliases.length}
          compact
        >
          {aliases.length === 0 ? (
            <EmptyState
              icon={<Sparkles size={20} color={palette.primary} />}
              title="No learned aliases yet"
              description='Toggle "Remember" while logging an expense, or tap + below to map shorthands like BB → BigBasket.'
            />
          ) : (
            <View className="pt-1">
              {aliases.map((item, idx) => {
                const cat = categoryById.get(item.categoryId);
                return (
                  <React.Fragment key={item.normalizedAlias}>
                    {idx > 0 ? <Separator /> : null}
                    <ListRow
                      icon={
                        cat ? (
                          <CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />
                        ) : undefined
                      }
                      title={`${item.alias} → ${item.merchantName}`}
                      subtitle={cat?.name ?? item.categoryId}
                      onPress={!readOnly ? () => openEditModal(item) : undefined}
                      rightSlot={
                        !readOnly ? (
                          <View className="flex-row items-center gap-2">
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Edit alias ${item.alias}`}
                              onPress={() => openEditModal(item)}
                              className="h-9 w-9 items-center justify-center rounded-xl bg-muted active:opacity-75"
                            >
                              <Pencil size={15} color={palette.foreground} />
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Delete alias ${item.alias}`}
                              onPress={() => setAliasToDelete(item)}
                              className="h-9 w-9 items-center justify-center rounded-xl bg-muted active:opacity-75"
                            >
                              <Trash2 size={15} color={palette.destructive} />
                            </Pressable>
                          </View>
                        ) : undefined
                      }
                    />
                  </React.Fragment>
                );
              })}
            </View>
          )}
        </SectionCard>
      </ScrollView>

      {!readOnly ? (
        <FloatingActionButton
          accessibilityLabel="Add merchant alias"
          respectSafeArea
          onPress={openCreateModal}
        />
      ) : null}

      <BottomSheet
        visible={aliasModalOpen}
        onClose={() => {
          setCategoryDropdownOpen(false);
          setAliasModalOpen(false);
          setEditingAlias(null);
        }}
        title={editingAlias ? 'Edit Merchant Alias' : 'Add Merchant Alias'}
        footer={
          <Button
            label={
              upsertAliasMutation.isPending
                ? 'Saving...'
                : editingAlias
                  ? 'Update Alias'
                  : 'Save Alias'
            }
            loading={upsertAliasMutation.isPending}
            onPress={() => void handleSaveAlias()}
          />
        }
      >
        {aliasError ? <ErrorBanner message={aliasError} /> : null}

        <TextField
          label="Shorthand / Alias *"
          value={aliasInput}
          onChangeText={setAliasInput}
          placeholder="e.g., BB"
          maxLength={50}
        />

        <TextField
          label="Canonical Merchant Name"
          value={merchantInput}
          onChangeText={setMerchantInput}
          placeholder="e.g., BigBasket"
          maxLength={60}
        />

        <View className="gap-1.5">
          <Text variant="caption" className="font-medium">
            Category *
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select category"
            onPress={() => setCategoryDropdownOpen((prev) => !prev)}
            className="min-h-[48px] flex-row items-center justify-between gap-2.5 rounded-xl border border-input bg-muted px-3 py-2 active:opacity-80"
          >
            <View className="flex-1 flex-row items-center gap-2.5">
              {selectedCategory ? (
                <CategoryBadge
                  icon={selectedCategory.icon}
                  colorToken={selectedCategory.colorToken}
                  size="sm"
                />
              ) : null}
              <Text variant="body" numberOfLines={1} className="flex-1 font-medium">
                {selectedCategory?.name ?? 'Select a category'}
              </Text>
            </View>
            {categoryDropdownOpen ? (
              <ChevronUp size={18} color={palette.mutedForeground} />
            ) : (
              <ChevronDown size={18} color={palette.mutedForeground} />
            )}
          </Pressable>

          {categoryDropdownOpen ? (
            <View className="max-h-56 overflow-hidden rounded-xl border border-border bg-background">
              <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {activeCategories.map((cat, idx) => (
                  <React.Fragment key={cat.id}>
                    {idx > 0 ? <Separator /> : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setSelectedCatId(cat.id);
                        setCategoryDropdownOpen(false);
                      }}
                      className="min-h-[44px] flex-row items-center gap-2.5 px-3 py-2 active:opacity-75"
                    >
                      <CategoryBadge icon={cat.icon} colorToken={cat.colorToken} size="sm" />
                      <Text variant="body" numberOfLines={1} className="flex-1">
                        {cat.name}
                      </Text>
                      {cat.id === selectedCatId ? (
                        <Check size={16} color={palette.primary} />
                      ) : null}
                    </Pressable>
                  </React.Fragment>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={aliasToDelete !== null}
        title="Remove merchant alias?"
        description={`Stop auto-matching "${aliasToDelete?.alias ?? ''}" to ${aliasToDelete?.merchantName ?? ''}? Existing transactions won't change.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setAliasToDelete(null)}
        onConfirm={() => {
          if (aliasToDelete) {
            void removeAliasMutation
              .mutateAsync(aliasToDelete.normalizedAlias)
              .then(() => setAliasToDelete(null));
          }
        }}
      />
    </SafeAreaView>
  );
}
