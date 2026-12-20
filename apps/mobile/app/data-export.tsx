import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Download, FileJson, FileSpreadsheet } from 'lucide-react-native';
import React, { useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardSkeleton, EmptyState, ErrorBanner } from '@/components/feedback';
import { Button, ListRow, ScreenHeader, SectionCard, Separator, Text } from '@/components/ui';
import { useAccess } from '@/core/access';
import {
  formatExpensesBundleAsCsv,
  formatExpensesBundleAsJson,
  loadExpensesExportBundle,
} from '@/core/di';
import { useTheme } from '@/core/theme';

export default function DataExportScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { getModuleAccess } = useAccess();
  const expenseAccess = getModuleAccess('expenses');
  const canReadExpenses =
    expenseAccess.permission !== 'none' && Boolean(expenseAccess.spaceOwnerUid);

  const [shareError, setShareError] = useState<string | null>(null);
  const [busyFormat, setBusyFormat] = useState<'json' | 'csv' | null>(null);

  const bundleQuery = useQuery({
    queryKey: ['export', 'expenses', expenseAccess.spaceOwnerUid],
    queryFn: () => loadExpensesExportBundle(expenseAccess.spaceOwnerUid),
    enabled: canReadExpenses,
  });

  const handleShare = async (format: 'json' | 'csv') => {
    if (!bundleQuery.data) {
      return;
    }
    setShareError(null);
    setBusyFormat(format);
    try {
      const content =
        format === 'json'
          ? formatExpensesBundleAsJson(bundleQuery.data)
          : formatExpensesBundleAsCsv(bundleQuery.data);
      const dateTag = new Date().toISOString().slice(0, 10);
      await Share.share({
        title: `personal-tracker-expenses-${dateTag}.${format}`,
        message: content,
      });
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Unable to open share sheet.');
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="flex-1 bg-background">
      <ScreenHeader
        title="Data Export"
        subtitle="Backup your records as JSON or CSV"
        onBack={() => router.back()}
        backLabel="Back to settings"
        bordered
      />

      <ScrollView contentContainerClassName="gap-3 px-4 pb-8 pt-3">
        {shareError ? (
          <ErrorBanner message={shareError} onRetry={() => setShareError(null)} retryLabel="Dismiss" />
        ) : null}

        {bundleQuery.error ? (
          <ErrorBanner
            message={
              bundleQuery.error instanceof Error
                ? bundleQuery.error.message
                : 'Unable to prepare export.'
            }
            onRetry={() => void bundleQuery.refetch()}
          />
        ) : null}

        {bundleQuery.isLoading ? (
          <CardSkeleton />
        ) : !canReadExpenses || !bundleQuery.data ? (
          <EmptyState
            icon={<Download size={22} color={palette.primary} />}
            title="Nothing to export"
            description="No accessible module data is available for your account."
          />
        ) : (
          <SectionCard
            title="Expense Tracker Backup"
            infoTip="JSON includes transactions, custom categories, payment sources (last 4 digits only), merchant aliases, budgets, allocation buckets, and monthly snapshots. CSV exports your full transaction ledger for spreadsheets."
            icon={<Download size={16} color={palette.primary} />}
          >
            <ListRow
              title="Transactions"
              subtitle="All active expenses, income, transfers & refunds"
              rightSlot={
                <Text variant="body" tabular className="font-semibold">
                  {String(bundleQuery.data.expenses.length)}
                </Text>
              }
            />
            <Separator />
            <ListRow
              title="Custom Config Records"
              subtitle="Categories, cards/accounts & learned merchant aliases"
              rightSlot={
                <Text variant="body" tabular className="font-semibold">
                  {String(
                    bundleQuery.data.categories.length +
                      bundleQuery.data.paymentSources.length +
                      bundleQuery.data.merchantAliases.length,
                  )}
                </Text>
              }
            />
            <Separator />
            <ListRow
              title="Allocations & Snapshots"
              subtitle="Virtual buckets & monthly opening snapshots"
              rightSlot={
                <Text variant="body" tabular className="font-semibold">
                  {String(
                    bundleQuery.data.allocationBuckets.length +
                      bundleQuery.data.monthlySnapshots.length,
                  )}
                </Text>
              }
            />

            <View className="gap-2 pt-2">
              <Button
                label={busyFormat === 'json' ? 'Preparing JSON...' : 'Export Full Backup (JSON)'}
                disabled={busyFormat !== null}
                leftIcon={<FileJson size={17} color={palette.primaryForeground} />}
                onPress={() => void handleShare('json')}
              />
              <Button
                label={busyFormat === 'csv' ? 'Preparing CSV...' : 'Export Transactions (CSV)'}
                variant="secondary"
                disabled={busyFormat !== null || bundleQuery.data.expenses.length === 0}
                leftIcon={<FileSpreadsheet size={17} color={palette.secondaryForeground} />}
                onPress={() => void handleShare('csv')}
              />
            </View>
          </SectionCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
