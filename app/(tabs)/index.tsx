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
import { Fab, PeriodHeader, ScopeChip, SubTabs, TotalsBar } from '../../components/mm/Common';
import { colors } from '../../components/ui';
import { DailyView } from '../../components/transactions/DailyView';
import { CalendarView } from '../../components/transactions/CalendarView';
import { WeeklyView, MonthlyView } from '../../components/transactions/PeriodViews';
import { SummaryView } from '../../components/transactions/SummaryView';
import { SearchView } from '../../components/transactions/SearchView';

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
const SYNC_ICON: Record<Exclude<SyncIndicator, null | 'syncing'>, { icon: IconName; label: string }> = {
  synced: { icon: 'cloud-done-outline', label: 'Synced with Google Drive' },
  pending: { icon: 'cloud-upload-outline', label: 'Changes waiting to sync' },
  failed: { icon: 'cloud-offline-outline', label: 'Last sync failed' },
};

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
            <View className="flex-row items-center px-2">
              {searching || !syncState ? null : (
                <HeaderButton
                  onPress={() => router.push('/settings/storage')}
                  label={syncState === 'syncing' ? 'Syncing with Google Drive' : SYNC_ICON[syncState].label}
                >
                  {syncState === 'syncing' ? (
                    <ActivityIndicator size="small" color={colors.muted} />
                  ) : (
                    <Ionicons name={SYNC_ICON[syncState].icon} size={22} color={syncState === 'failed' ? colors.danger : colors.muted} />
                  )}
                </HeaderButton>
              )}
              {searching ? null : (
                <HeaderButton onPress={openImport} label="Import transactions">
                  <Ionicons name="file-tray-full-outline" size={22} color={colors.ink} />
                </HeaderButton>
              )}
              <HeaderButton onPress={() => setSearching((s) => !s)} label={searching ? 'Close search' : 'Search'}>
                <Ionicons name={searching ? 'close' : 'search'} size={22} color={colors.ink} />
              </HeaderButton>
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
              <Ionicons name="file-tray-full-outline" size={18} color={colors.brand} />
              <Text className="ml-2 flex-1 text-sm font-medium text-brand">{`${toReview} transaction${toReview === 1 ? '' : 's'} to review`}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.brand} />
            </Pressable>
          ) : importHint ? (
            <View className="flex-row items-center bg-brand-soft py-1 pl-4">
              <Ionicons name="file-tray-full-outline" size={18} color={colors.brand} />
              <Pressable onPress={openImport} accessibilityRole="button" className="ml-2 flex-1 py-1">
                <Text className="text-sm text-brand">
                  <Text className="font-semibold">Save typing: </Text>
                  import transactions from your bank's messages. Tap here, or the tray icon above.
                </Text>
              </Pressable>
              <Pressable onPress={hideImportHint} className="h-11 w-11 items-center justify-center" accessibilityRole="button" accessibilityLabel="Hide this tip">
                <Ionicons name="close" size={18} color={colors.brand} />
              </Pressable>
            </View>
          ) : null}
          <PeriodHeader period={period} onShift={shift} right={<ScopeChip value={scope} onChange={setScope} />} />
          <SubTabs tabs={TABS} value={view} onChange={setView} />
          <TotalsBar income={totals.income} expense={totals.expense} currency={baseCurrency} />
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

/** An icon in the navigation header, with a 44 pt touch target. */
function HeaderButton({ onPress, label, children }: { onPress: () => void; label: string; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} className="h-11 w-10 items-center justify-center" accessibilityRole="button" accessibilityLabel={label}>
      {children}
    </Pressable>
  );
}
