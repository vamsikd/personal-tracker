import { useRouter } from 'expo-router';
import { CreditCard, Landmark, Pencil, Wallet } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState, ErrorBanner } from '@/components/feedback';
import {
  Badge,
  BottomSheet,
  Button,
  FloatingActionButton,
  ListRow,
  ScreenHeader,
  SectionCard,
  SegmentedControl,
  Separator,
  TextField,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { generateId } from '@/core/utils';

import {
  EXPENSE_SCHEMA_VERSION,
  LAST_FOUR_REGEX,
  type PaymentSource,
  type PaymentSourceType,
} from '../domain';
import { useExpenseSpace, usePaymentSources, useUpsertPaymentSource } from '../hooks';

type CustomSourceType = 'credit_card' | 'debit_card' | 'bank_account';

export function PaymentSourcesScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { userUid, canWrite } = useExpenseSpace();
  const readOnly = !canWrite;
  const { paymentSources } = usePaymentSources();
  const upsertMutation = useUpsertPaymentSource();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentSource | null>(null);
  const [friendlyName, setFriendlyName] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [sourceType, setSourceType] = useState<CustomSourceType>('credit_card');
  const [lastFour, setLastFour] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const customSources = useMemo(
    () => paymentSources.filter((s) => !s.isBuiltIn),
    [paymentSources],
  );
  const builtInSources = useMemo(
    () => paymentSources.filter((s) => s.isBuiltIn),
    [paymentSources],
  );

  const openCreate = () => {
    setEditing(null);
    setFriendlyName('');
    setInstitutionName('');
    setSourceType('credit_card');
    setLastFour('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (source: PaymentSource) => {
    setEditing(source);
    setFriendlyName(source.friendlyName);
    setInstitutionName(source.institutionName ?? '');
    setSourceType(
      source.sourceType === 'debit_card' || source.sourceType === 'bank_account'
        ? source.sourceType
        : 'credit_card',
    );
    setLastFour(source.lastFourDigits ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    setFormError(null);
    const trimmedName = friendlyName.trim();
    if (!trimmedName) {
      setFormError('Enter a friendly name (e.g., HDFC Regalia).');
      return;
    }
    const trimmedLastFour = lastFour.trim();
    if (trimmedLastFour.length > 0 && !LAST_FOUR_REGEX.test(trimmedLastFour)) {
      setFormError('Last 4 digits must be exactly 4 numbers (never enter full card numbers).');
      return;
    }

    const nowIso = new Date().toISOString();
    const payload: PaymentSource = {
      id: editing?.id ?? `src_${generateId().slice(0, 8)}`,
      friendlyName: trimmedName.slice(0, 50),
      institutionName: institutionName.trim() ? institutionName.trim().slice(0, 50) : null,
      sourceType: sourceType as PaymentSourceType,
      lastFourDigits: trimmedLastFour.length === 4 ? trimmedLastFour : null,
      isActive: editing?.isActive ?? true,
      createdByUid: editing?.createdByUid ?? userUid,
      createdAt: editing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      schemaVersion: EXPENSE_SCHEMA_VERSION,
    };

    try {
      await upsertMutation.mutateAsync(payload);
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save payment source.');
    }
  };

  const handleToggle = async (source: PaymentSource, nextActive: boolean) => {
    await upsertMutation.mutateAsync({
      ...source,
      isActive: nextActive,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Payment Sources"
        subtitle={readOnly ? 'Shared space payment sources (read-only)' : 'Cards & accounts for SMS matching'}
        onBack={() => router.back()}
        backLabel="Back"
        bordered
        rightSlot={readOnly ? <Badge label="Read-only" variant="warning" /> : undefined}
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-24 pt-3">
        <SectionCard
          title="Cards & Bank Accounts"
          infoTip="Add only the last 4 digits so bank SMS messages automatically match the right card or account. Never store full card numbers, CVV, or PINs."
          icon={<CreditCard size={16} color={palette.primary} />}
          count={customSources.length}
          compact
        >
          {customSources.length === 0 ? (
            <EmptyState
              icon={<CreditCard size={22} color={palette.primary} />}
              title="No custom cards or accounts yet"
              description="Tap + below to add your HDFC, SBI, or ICICI cards (last 4 digits only) for automatic SMS matching."
            />
          ) : (
            <View className="pt-1">
              {customSources.map((src, idx) => (
                <React.Fragment key={src.id}>
                  {idx > 0 ? <Separator /> : null}
                  <ListRow
                    icon={
                      src.sourceType === 'bank_account' ? (
                        <Landmark size={16} color={palette.primary} />
                      ) : (
                        <CreditCard size={16} color={palette.primary} />
                      )
                    }
                    iconContainer
                    title={
                      src.lastFourDigits
                        ? `${src.friendlyName} ••${src.lastFourDigits}`
                        : src.friendlyName
                    }
                    subtitle={[
                      src.institutionName,
                      src.sourceType.replace('_', ' '),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    rightSlot={
                      readOnly ? (
                        <Badge
                          label={src.isActive ? 'Active' : 'Disabled'}
                          variant={src.isActive ? 'success' : 'default'}
                        />
                      ) : (
                        <View className="flex-row items-center gap-2">
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => openEdit(src)}
                            className="h-9 w-9 items-center justify-center rounded-xl bg-muted active:opacity-75"
                          >
                            <Pencil size={15} color={palette.foreground} />
                          </Pressable>
                          <Toggle
                            accessibilityLabel={`Toggle ${src.friendlyName}`}
                            value={src.isActive}
                            onValueChange={(next) => void handleToggle(src, next)}
                          />
                        </View>
                      )
                    }
                  />
                </React.Fragment>
              ))}
            </View>
          )}
        </SectionCard>

        <SectionCard
          title="Built-in Methods"
          icon={<Wallet size={16} color={palette.primary} />}
          compact
        >
          {builtInSources.map((src, idx) => (
            <React.Fragment key={src.id}>
              {idx > 0 ? <Separator /> : null}
              <ListRow
                title={src.friendlyName}
                subtitle={
                  src.sourceType === 'planned'
                    ? 'Set aside for future expenses · Stays in account'
                    : 'Always available · No card number needed'
                }
              />
            </React.Fragment>
          ))}
        </SectionCard>
      </ScrollView>

      {!readOnly ? (
        <FloatingActionButton
          accessibilityLabel="Add payment source"
          onPress={openCreate}
          respectSafeArea
        />
      ) : null}

      <BottomSheet
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Payment Source' : 'Add Payment Source'}
        footer={
          <Button
            label={upsertMutation.isPending ? 'Saving...' : 'Save Payment Source'}
            loading={upsertMutation.isPending}
            onPress={() => void handleSave()}
          />
        }
      >
        {formError ? <ErrorBanner message={formError} /> : null}

        <SegmentedControl<CustomSourceType>
          accessibilityLabel="Payment source type"
          value={sourceType}
          onChange={setSourceType}
          options={[
            {
              value: 'credit_card',
              label: 'Credit',
              renderIcon: (selected) => (
                <CreditCard
                  size={14}
                  color={selected ? palette.primary : palette.mutedForeground}
                />
              ),
            },
            {
              value: 'debit_card',
              label: 'Debit',
              renderIcon: (selected) => (
                <Wallet
                  size={14}
                  color={selected ? palette.primary : palette.mutedForeground}
                />
              ),
            },
            {
              value: 'bank_account',
              label: 'Bank A/c',
              renderIcon: (selected) => (
                <Landmark
                  size={14}
                  color={selected ? palette.primary : palette.mutedForeground}
                />
              ),
            },
          ]}
        />

        <TextField
          label="Friendly name *"
          value={friendlyName}
          onChangeText={setFriendlyName}
          placeholder="e.g., HDFC Regalia, SBI Salary"
          maxLength={50}
        />

        <TextField
          label="Bank / Institution (optional)"
          value={institutionName}
          onChangeText={setInstitutionName}
          placeholder="e.g., HDFC Bank, ICICI Bank"
          maxLength={50}
        />

        <TextField
          label="Last 4 digits (optional — for SMS matching)"
          value={lastFour}
          onChangeText={(text) => setLastFour(text.replace(/[^0-9]/g, '').slice(0, 4))}
          placeholder="4521"
          keyboardType="number-pad"
          maxLength={4}
        />
      </BottomSheet>
    </SafeAreaView>
  );
}
