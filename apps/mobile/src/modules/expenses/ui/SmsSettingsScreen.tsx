import { useRouter } from 'expo-router';
import {
  MessageSquareText,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  Button,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  Text,
  TextField,
} from '@/components/ui';
import {
  getSmsPermissionStatus,
  isSmsIngestionSupported,
  requestSmsReadPermission,
  type SmsPermissionStatus,
} from '@/core/sms';
import { useTheme } from '@/core/theme';

import {
  EXPENSE_SCHEMA_VERSION,
  type MerchantAlias,
  normalizeAliasKey,
  type SmsScanMode,
} from '../domain';
import {
  useExpenseCategories,
  useExpenseSpace,
  useMerchantAliases,
  useRemoveMerchantAlias,
  useSmsReviewQueue,
  useUpsertMerchantAlias,
} from '../hooks';

export function SmsSettingsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid, permission } = useExpenseSpace();
  const { categories } = useExpenseCategories();
  const { data: aliases = [] } = useMerchantAliases();
  const upsertAliasMutation = useUpsertMerchantAlias();
  const removeAliasMutation = useRemoveMerchantAlias();
  const smsQueue = useSmsReviewQueue();

  const [permStatus, setPermStatus] = useState<SmsPermissionStatus>(() =>
    getSmsPermissionStatus(),
  );
  const [aliasToDelete, setAliasToDelete] = useState<MerchantAlias | null>(null);
  const [aliasModalOpen, setAliasModalOpen] = useState(false);
  const [aliasInput, setAliasInput] = useState('');
  const [merchantInput, setMerchantInput] = useState('');
  const [selectedCatId, setSelectedCatId] = useState('cat_groceries');
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const categoryById = new Map(categories.map((c) => [c.id, c]));

  const handleRequestPermission = async () => {
    setStatusMessage(null);
    const next = await requestSmsReadPermission(permission);
    setPermStatus(next);
    if (next === 'granted') {
      setStatusMessage('SMS read permission granted. You can now scan bank messages on-device.');
    }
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

    try {
      await upsertAliasMutation.mutateAsync({
        id: key,
        alias: aliasInput.trim().slice(0, 50),
        normalizedAlias: key,
        merchantName: merchantName.slice(0, 60),
        categoryId: selectedCatId,
        usageCount: 1,
        createdByUid: userUid,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        schemaVersion: EXPENSE_SCHEMA_VERSION,
      });
      setAliasInput('');
      setMerchantInput('');
      setAliasModalOpen(false);
    } catch (err) {
      setAliasError(err instanceof Error ? err.message : 'Unable to save alias.');
    }
  };

  const activeExpenseCategories = categories.filter((c) => c.isActive);

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="SMS & Merchant Aliases"
        subtitle="On-device parsing and learned shortcuts"
        onBack={() => router.back()}
        backLabel="Back"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        {smsQueue.scanError ? <ErrorBanner message={smsQueue.scanError} /> : null}
        {statusMessage ? (
          <Text variant="caption" className="px-1 font-medium text-primary">
            {statusMessage}
          </Text>
        ) : null}

        <SectionCard
          title="On-Device SMS Detection"
          infoTip="All SMS parsing happens strictly on your phone. Raw SMS messages and OTPs are never sent to Firebase. Choose when Personal Tracker checks your inbox."
          icon={<ShieldCheck size={16} color={palette.primary} />}
          compact
        >
          <ListRow
            title="Android SMS Permission"
            subtitle={
              !isSmsIngestionSupported()
                ? 'Available on Android native builds only'
                : permStatus === 'granted'
                  ? 'Allowed — bank SMS read on-device only'
                  : 'Not granted — Paste SMS still works anytime'
            }
            rightSlot={
              <Badge
                label={permStatus === 'granted' ? 'Granted' : 'Off'}
                variant={permStatus === 'granted' ? 'success' : 'default'}
              />
            }
          />

          {isSmsIngestionSupported() && permStatus !== 'granted' ? (
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Allow SMS Read"
                  onPress={() => void handleRequestPermission()}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open Android Settings"
                onPress={() => void Linking.openSettings()}
                className="h-12 items-center justify-center rounded-xl border border-border bg-muted px-3.5 active:opacity-80"
              >
                <Settings size={17} color={palette.foreground} />
              </Pressable>
            </View>
          ) : null}

          <Separator />

          <View className="gap-2">
            <Text variant="caption" className="font-medium">
              Scan Mode
            </Text>
            <SegmentedControl<SmsScanMode>
              accessibilityLabel="SMS scan mode"
              value={smsQueue.scanMode}
              onChange={(mode) => void smsQueue.setScanMode(mode)}
              options={[
                { value: 'off', label: 'Off' },
                { value: 'manual', label: 'Manual Only' },
                { value: 'on_open', label: 'On App Open' },
              ]}
            />
            <Text variant="caption">
              {smsQueue.scanMode === 'off'
                ? 'Inbox scanning is disabled. Paste SMS remains available.'
                : smsQueue.scanMode === 'manual'
                  ? 'Only scans when you tap Scan Inbox Now.'
                  : 'Checks recent bank SMS locally when you open Expense Tracker.'}
            </Text>
          </View>

          {permStatus === 'granted' ? (
            <View className="flex-row gap-2 pt-1">
              <View className="flex-1">
                <Button
                  label={smsQueue.isScanning ? 'Scanning...' : 'Scan Inbox Now'}
                  variant="secondary"
                  disabled={smsQueue.isScanning}
                  leftIcon={<RefreshCw size={15} color={palette.secondaryForeground} />}
                  onPress={() =>
                    void smsQueue.scanNow().then((res) => {
                      setStatusMessage(
                        res.addedCount > 0
                          ? `Added ${res.addedCount} draft(s) to Review Queue.`
                          : 'No new bank transactions found.',
                      );
                    })
                  }
                />
              </View>
              {smsQueue.pendingCount > 0 ? (
                <View className="flex-1">
                  <Button
                    label={`Review (${smsQueue.pendingCount})`}
                    leftIcon={<MessageSquareText size={15} color={palette.primaryForeground} />}
                    onPress={() =>
                      router.push({ pathname: '/expenses/entry', params: { mode: 'sms' } })
                    }
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </SectionCard>

        <SectionCard
          title="Learned Merchant Aliases"
          infoTip="Shorthand notes (e.g., BB → BigBasket under Groceries) are matched automatically before built-in rules."
          icon={<Sparkles size={16} color={palette.primary} />}
          compact
          rightSlot={
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setAliasError(null);
                setAliasModalOpen(true);
              }}
              className="flex-row items-center gap-1 py-1 active:opacity-75"
            >
              <Plus size={14} color={palette.primary} />
              <Text variant="caption" className="font-medium text-primary">
                Add
              </Text>
            </Pressable>
          }
        >
          {aliases.length === 0 ? (
            <EmptyState
              icon={<Sparkles size={20} color={palette.primary} />}
              title="No learned aliases yet"
              description='Toggle "Remember" while logging an expense, or tap Add above to map shorthands like BB → BigBasket.'
            />
          ) : (
            <View className="pt-1">
              {aliases.map((item, idx) => (
                <React.Fragment key={item.normalizedAlias}>
                  {idx > 0 ? <Separator /> : null}
                  <ListRow
                    title={`${item.alias} → ${item.merchantName}`}
                    subtitle={categoryById.get(item.categoryId)?.name ?? item.categoryId}
                    rightSlot={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete alias ${item.alias}`}
                        onPress={() => setAliasToDelete(item)}
                        className="h-9 w-9 items-center justify-center rounded-xl bg-muted active:opacity-75"
                      >
                        <Trash2 size={15} color={palette.destructive} />
                      </Pressable>
                    }
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </SectionCard>
      </ScrollView>

      <Modal
        visible={aliasModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAliasModalOpen(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <View className="max-h-[80%] gap-3 rounded-t-3xl border-t border-border bg-card px-4 pb-6 pt-4">
            <View className="flex-row items-center justify-between">
              <Text variant="heading">Add Merchant Alias</Text>
              <Pressable onPress={() => setAliasModalOpen(false)} className="p-2">
                <X size={20} color={palette.mutedForeground} />
              </Pressable>
            </View>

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

            <View className="gap-2">
              <Text variant="caption" className="font-medium">
                Category
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2">
                  {activeExpenseCategories.map((cat) => (
                    <Pressable key={cat.id} onPress={() => setSelectedCatId(cat.id)}>
                      <Badge
                        label={cat.name}
                        variant={selectedCatId === cat.id ? 'primary' : 'default'}
                      />
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>

            <Button
              label={upsertAliasMutation.isPending ? 'Saving...' : 'Save Alias'}
              disabled={upsertAliasMutation.isPending}
              onPress={() => void handleSaveAlias()}
            />
          </View>
        </View>
      </Modal>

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
