import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { today } from '../../domain/dates';
import { periodContaining, shiftPeriod } from '../../domain/periods';
import { countPending } from '../../db/imports';
import { getSetting, setSetting } from '../../db/settings';
import { dailyTotals, sumTotals, type ScopeFilter } from '../../db/stats';
import { useLedgerQuery, useMutation, usePeriodPrefs, useSettings } from '../../hooks/useLedger';
import { useSyncIndicator, type SyncIndicator } from '../../hooks/useSync';
import { colors, Fab, HeaderAction, PeriodTotals, UnderlineTabs } from '../../components/ui';
import { DailyView } from '../../components/transactions/DailyView';
import { CalendarView } from '../../components/transactions/CalendarView';
import { WeeklyView, MonthlyView } from '../../components/transactions/PeriodViews';
import { SummaryView } from '../../components/transactions/SummaryView';
import { SearchView } from '../../components/transactions/SearchView';
import { PeriodHeader } from '../../components/period/PeriodHeader';
import { ScopeChip } from '../../components/period/ScopeChip';

type View_ = 'daily' | 'calendar' | 'weekly' | 'monthly' | 'summary';
const TABS: { value: View_; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'summary', label: 'Summary' },
];

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// The cloud icon in the header while the books are kept in Google Drive.
const SYNC_ICON: Record<Exclude<SyncIndicator, null | 'syncing' | 'uploading' | 'unsent-failed'>, { icon: IconName; label: string }> = {
  synced: { icon: 'cloud-done-outline', label: 'Synced with Google Drive' },
  pending: { icon: 'cloud-upload-outline', label: 'Changes waiting to sync' },
  failed: { icon: 'cloud-offline-outline', label: 'Last sync failed' },
};

const UNSENT_LABEL = {
  uploading: 'Not synced yet: sending to Google Drive',
  pending: 'Not synced yet: changes waiting to sync',
  'unsent-failed': 'Not synced yet: the last sync failed',
} as const;

export default function Trans() {
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const [view, setView] = useState<View_>('daily');
  const [anchor, setAnchor] = useState(today());
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const syncState = useSyncIndicator();

  const period = periodContaining(view === 'monthly' ? 'year' : 'month', anchor, prefs);
  const shift = (n: number) => setAnchor(shiftPeriod(period, n, prefs).from);

  const days = useLedgerQuery((db) => dailyTotals(db, period.from, period.to, scope), [period.from, period.to, scope]);
  const totals = sumTotals(days, period.from, period.to);
  const toReview = useLedgerQuery(countPending, []);
  // A one-time hint that bank messages can be imported here (the tray icon in the header stays).
  const importHint = useLedgerQuery((d) => getSetting(d, 'hint_import') == null, []);
  const mutate = useMutation();
  const hideImportHint = () => mutate((d) => setSetting(d, 'hint_import', 'seen'));
  const openImport = () => {
    if (importHint) hideImportHint();
    router.push('/import/setup');
  };

  return (
    <View className="flex-1 bg-canvas">
      <Stack.Screen
        options={{
          headerRight: () => (
            <View className="flex-row items-center">
              {searching || !syncState ? null : syncState === 'syncing' ? (
                <HeaderAction onPress={() => router.push('/settings/storage')} label="Syncing with Google Drive">
                  <ActivityIndicator size="small" color={colors.muted} />
                </HeaderAction>
              ) : syncState === 'uploading' || syncState === 'pending' || syncState === 'unsent-failed' ? (
                // In words, so it is clear the latest changes are not in Google Drive yet (wait before closing the app).
                <HeaderAction onPress={() => router.push('/settings/storage')} label={UNSENT_LABEL[syncState]}>
                  <View className="flex-row items-center">
                    {syncState === 'uploading' ? (
                      <ActivityIndicator size="small" color={colors.muted} />
                    ) : (
                      <Ionicons
                        name={syncState === 'pending' ? SYNC_ICON.pending.icon : SYNC_ICON.failed.icon}
                        size={20}
                        color={syncState === 'pending' ? colors.muted : colors.danger}
                      />
                    )}
                    <Text className={`ml-1 text-xs ${syncState === 'unsent-failed' ? 'text-danger' : 'text-muted'}`}>Not synced yet</Text>
                  </View>
                </HeaderAction>
              ) : (
                <HeaderAction
                  onPress={() => router.push('/settings/storage')}
                  label={SYNC_ICON[syncState].label}
                  icon={SYNC_ICON[syncState].icon}
                  size={22}
                  color={syncState === 'failed' ? colors.danger : colors.muted}
                />
              )}
              {searching ? null : <HeaderAction onPress={openImport} label="Import transactions" icon="file-tray-full-outline" size={22} />}
              <HeaderAction onPress={() => setSearching((s) => !s)} label={searching ? 'Close search' : 'Search'} icon={searching ? 'close' : 'search'} size={22} />
            </View>
          ),
        }}
      />
      {searching ? (
        <SearchView query={query} setQuery={setQuery} baseCurrency={baseCurrency} />
      ) : (
        <>
          {toReview ? (
            <Pressable onPress={() => router.push('/import')} accessibilityRole="button" className="min-h-[44px] flex-row items-center bg-brand-soft px-4 py-2">
              <Ionicons name="file-tray-full-outline" size={18} color={colors.brandText} />
              <Text className="ml-2 flex-1 text-sm font-medium text-brand-text">{`${toReview} transaction${toReview === 1 ? '' : 's'} to review`}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.brandText} />
            </Pressable>
          ) : importHint ? (
            <View className="flex-row items-center bg-brand-soft py-1 pl-4">
              <Ionicons name="file-tray-full-outline" size={18} color={colors.brandText} />
              <Pressable onPress={openImport} accessibilityRole="button" className="ml-2 flex-1 py-1">
                <Text className="text-sm text-brand-text">
                  <Text className="font-semibold">Save typing: </Text>
                  import transactions from your bank's messages. Tap here, or the tray icon above.
                </Text>
              </Pressable>
              <Pressable onPress={hideImportHint} className="h-11 w-11 items-center justify-center" accessibilityRole="button" accessibilityLabel="Hide this tip">
                <Ionicons name="close" size={18} color={colors.brandText} />
              </Pressable>
            </View>
          ) : null}
          <PeriodHeader period={period} onShift={shift} right={<ScopeChip value={scope} onChange={setScope} />} />
          <UnderlineTabs tabs={TABS} value={view} onChange={setView} />
          <PeriodTotals income={totals.income} expense={totals.expense} currency={baseCurrency} />
          {view === 'daily' ? <DailyView period={period} days={days} scope={scope} canSync={syncState != null} /> : null}
          {view === 'calendar' ? <CalendarView period={period} days={days} scope={scope} /> : null}
          {view === 'weekly' ? <WeeklyView period={period} days={days} /> : null}
          {view === 'monthly' ? (
            <MonthlyView
              year={period}
              days={days}
              onOpen={(m) => {
                setAnchor(m.from);
                setView('daily');
              }}
            />
          ) : null}
          {view === 'summary' ? <SummaryView period={period} income={totals.income} expense={totals.expense} scope={scope} /> : null}
        </>
      )}
      {!searching ? <Fab onPress={() => router.push('/transaction/new')} /> : null}
    </View>
  );
}
