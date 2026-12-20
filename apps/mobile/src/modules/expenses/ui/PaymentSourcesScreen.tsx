import { useRouter } from 'expo-router';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Landmark,
  Pencil,
  Wallet,
} from 'lucide-react-native';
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
  Text,
  TextField,
  Toggle,
} from '@/components/ui';
import { useTheme } from '@/core/theme';
import { formatPaise, generateId, rupeesToPaise } from '@/core/utils';

import {
  EXPENSE_SCHEMA_VERSION,
  LAST_FOUR_REGEX,
  parseSmsMatchPatternsInput,
  type PaymentSource,
  type PaymentSourceType,
} from '../domain';
import { useExpenseSpace, usePaymentSources, useUpsertPaymentSource } from '../hooks';

import { BankBadge, SUPPORTED_BANKS } from './BankBadge';

type CustomSourceType = 'credit_card' | 'bank_account';

function formatSourceTypeLabel(sourceType: PaymentSourceType): string {
  return sourceType === 'credit_card' ? 'Credit Card' : 'Bank Account';
}

function normalizeSupportedBank(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return '';
  }
  const lower = trimmed.toLowerCase();
  const matched = SUPPORTED_BANKS.find(
    (b) => lower.includes(b.label.toLowerCase()) || lower === b.value.toLowerCase(),
  );
  return matched ? matched.value : '';
}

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
  const [bankDropdownOpen, setBankDropdownOpen] = useState(false);
  const [sourceType, setSourceType] = useState<CustomSourceType>('credit_card');
  const [lastFour, setLastFour] = useState('');
  const [smsPatternsInput, setSmsPatternsInput] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('');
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
    setBankDropdownOpen(false);
    setSourceType('credit_card');
    setLastFour('');
    setSmsPatternsInput('');
    setCreditLimitInput('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (source: PaymentSource) => {
    setEditing(source);
    setFriendlyName(source.friendlyName);
    setInstitutionName(normalizeSupportedBank(source.institutionName));
    setBankDropdownOpen(false);
    setSourceType(source.sourceType === 'credit_card' ? 'credit_card' : 'bank_account');
    setLastFour(source.lastFourDigits ?? '');
    setSmsPatternsInput((source.smsMatchPatterns ?? []).join(', '));
    setCreditLimitInput(source.creditLimitPaise ? String(source.creditLimitPaise / 100) : '');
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

    let creditLimitPaise: number | null = null;
    if (sourceType === 'credit_card') {
      const cleanedLimit = creditLimitInput.replace(/,/g, '').trim();
      if (cleanedLimit.length > 0) {
        const parsedLimit = Number(cleanedLimit);
        if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
          setFormError('Credit limit must be a positive rupee amount.');
          return;
        }
        creditLimitPaise = rupeesToPaise(parsedLimit);
      }
    }

    const parsedPatterns = parseSmsMatchPatternsInput(smsPatternsInput);
    const nowIso = new Date().toISOString();
    const payload: PaymentSource = {
      id: editing?.id ?? `src_${generateId().slice(0, 8)}`,
      friendlyName: trimmedName.slice(0, 50),
      institutionName: institutionName.trim() ? institutionName.trim().slice(0, 50) : null,
      sourceType: sourceType as PaymentSourceType,
      lastFourDigits: trimmedLastFour.length === 4 ? trimmedLastFour : null,
      ...(parsedPatterns.length > 0 ? { smsMatchPatterns: parsedPatterns } : {}),
      creditLimitPaise,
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
                      <BankBadge
                        name={src.friendlyName}
                        institutionName={src.institutionName}
                        sourceType={src.sourceType}
                      />
                    }
                    title={src.friendlyName}
                    subtitle={[
                      src.institutionName,
                      formatSourceTypeLabel(src.sourceType),
                      src.sourceType === 'credit_card' && src.creditLimitPaise
                        ? `Limit ${formatPaise(src.creditLimitPaise, { round: true, spaced: true })}`
                        : null,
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
                icon={
                  <BankBadge
                    name={src.friendlyName}
                    institutionName={src.institutionName}
                    sourceType={src.sourceType}
                    size="sm"
                  />
                }
                title={src.friendlyName}
                subtitle="Always available · No card number needed"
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
        onClose={() => {
          setBankDropdownOpen(false);
          setModalOpen(false);
        }}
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
              label: 'Credit Card',
              renderIcon: (selected) => (
                <CreditCard
                  size={14}
                  color={selected ? palette.primary : palette.mutedForeground}
                />
              ),
            },
            {
              value: 'bank_account',
              label: 'Bank Account',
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
          label="Name *"
          value={friendlyName}
          onChangeText={setFriendlyName}
          placeholder={sourceType === 'credit_card' ? 'e.g., HDFC Regalia' : 'e.g., ICICI Savings'}
          maxLength={50}
        />

        <View className="gap-1.5">
          <Text variant="caption" className="font-medium">
            Bank
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Select bank"
            onPress={() => setBankDropdownOpen((prev) => !prev)}
            className="min-h-[48px] flex-row items-center justify-between gap-2 rounded-xl border border-input bg-muted px-3 py-2 active:opacity-80"
          >
            <Text
              variant="body"
              numberOfLines={1}
              className={institutionName ? 'flex-1 font-medium' : 'flex-1 text-muted-foreground'}
            >
              {institutionName || 'Other'}
            </Text>
            {bankDropdownOpen ? (
              <ChevronUp size={18} color={palette.mutedForeground} />
            ) : (
              <ChevronDown size={18} color={palette.mutedForeground} />
            )}
          </Pressable>

          {bankDropdownOpen ? (
            <View className="overflow-hidden rounded-xl border border-border bg-background">
              {[
                ...SUPPORTED_BANKS.map((b) => ({ value: b.value as string, label: b.value })),
                { value: '', label: 'Other' },
              ].map((opt, idx) => (
                <React.Fragment key={opt.label}>
                  {idx > 0 ? <Separator /> : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setInstitutionName(opt.value);
                      setBankDropdownOpen(false);
                    }}
                    className="min-h-[44px] flex-row items-center justify-between px-3 py-2 active:opacity-75"
                  >
                    <Text variant="body" numberOfLines={1} className="flex-1">
                      {opt.label}
                    </Text>
                    {institutionName === opt.value ? (
                      <Check size={16} color={palette.primary} />
                    ) : null}
                  </Pressable>
                </React.Fragment>
              ))}
            </View>
          ) : null}
        </View>

        <TextField
          label={sourceType === 'credit_card' ? 'Card Last 4' : 'Debit Card Last 4'}
          infoTip={
            sourceType === 'credit_card'
              ? 'Last 4 digits of your credit card for automatic SMS matching. Never enter full card numbers, CVV, or PIN.'
              : 'Last 4 digits of the debit card linked to this bank account to match POS and online debit card SMS.'
          }
          value={lastFour}
          onChangeText={(text) => setLastFour(text.replace(/[^0-9]/g, '').slice(0, 4))}
          placeholder="4521"
          keyboardType="number-pad"
          maxLength={4}
        />

        <TextField
          label={sourceType === 'credit_card' ? 'SMS Patterns' : 'UPI / Account Patterns'}
          infoTip={
            sourceType === 'credit_card'
              ? 'Optional comma-separated masks (e.g., XX4521) if your bank uses an alternate identifier in SMS alerts.'
              : 'Optional comma-separated account masks (e.g., XX130, 5130) so UPI, NEFT, and IMPS SMS match this same bank account.'
          }
          value={smsPatternsInput}
          onChangeText={setSmsPatternsInput}
          placeholder={sourceType === 'credit_card' ? 'e.g., XX4521' : 'e.g., XX130, 5130'}
          maxLength={120}
        />

        {sourceType === 'credit_card' ? (
          <TextField
            label="Credit Limit (₹)"
            infoTip="Optional credit limit used to calculate Available to Swipe in Insights → Accounts."
            value={creditLimitInput}
            onChangeText={setCreditLimitInput}
            placeholder="e.g., 200000"
            keyboardType="decimal-pad"
            maxLength={16}
          />
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}
