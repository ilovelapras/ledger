import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, SectionList, Text, TextInput, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { displayDay, displayMonth, displayRange, presetRange, today } from '../../domain/dates';
import { formatMoney, formatShort } from '../../domain/money';
import {
  calendarGrid,
  monthsIn,
  periodContaining,
  shiftPeriod,
  weekdayLabels,
  weeksIn,
  type Period,
} from '../../domain/periods';
import { getBudgetSummary } from '../../db/budgets';
import { countPending } from '../../db/imports';
import { getSetting, setSetting } from '../../db/settings';
import { dailyTotals, listTxRows, spendingByAccount, sumTotals, transactionsCsv, txRowTotals, type DateRange, type DayTotals, type ScopeFilter, type TxRow } from '../../db/stats';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { useSync, useSyncIndicator, type SyncIndicator } from '../../hooks/useSync';
import { Amount, Fab, PeriodHeader, ScopeChip, SubTabs, TotalsBar, TxListItem, usePeriodPrefs } from '../../components/mm/Common';
import { DateRangePicker, rangeLabel, type RangeChoice } from '../../components/mm/DateRangePicker';
import { BottomSheet } from '../../components/mm/Sheets';
import { shareTextFile } from '../../utils/share';
import { Chevron, Chip, colors, EmptyState, EmptyText, PrimaryButton } from '../../components/ui';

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

function useRows(period: Period, scope: ScopeFilter) {
  return useLedgerQuery((db) => listTxRows(db, { from: period.from, to: period.to, scope }), [period.from, period.to, scope]);
}

function DayHeader({ date, totals, currency }: { date: string; totals?: DayTotals; currency: string }) {
  const d = parseISO(date);
  // Sunday red, Saturday blue, like Money Manager (the darker red keeps the white letters readable).
  const badge = d.getDay() === 0 ? colors.danger : d.getDay() === 6 ? colors.income : colors.muted;
  return (
    <View className="mt-2 flex-row items-center border-b border-line bg-surface px-4 py-2" accessible accessibilityRole="header">
      <Text className="w-9 text-xl font-bold text-ink">{format(d, 'd')}</Text>
      <View className="mr-2 rounded px-1.5 py-0.5" style={{ backgroundColor: badge }}>
        <Text className="text-xs font-semibold text-on-brand">{format(d, 'EEE')}</Text>
      </View>
      <Text className="flex-1 text-xs text-muted">{displayMonth(date)}</Text>
      {totals ? (
        <>
          <Amount value={totals.income} currency={currency} tone="income" className="w-24 text-right text-sm" />
          <Amount value={totals.expense} currency={currency} tone="expense" className="w-24 text-right text-sm" />
        </>
      ) : null}
    </View>
  );
}

function groupByDay(rows: TxRow[]) {
  const map = new Map<string, TxRow[]>();
  for (const r of rows) {
    const list = map.get(r.date) ?? [];
    list.push(r);
    map.set(r.date, list);
  }
  return [...map.entries()].map(([title, data]) => ({ title, data }));
}

function DailyView({ period, days, scope, canSync }: { period: Period; days: DayTotals[]; scope: ScopeFilter; canSync: boolean }) {
  const { baseCurrency } = useSettings();
  const rows = useRows(period, scope);
  const byDay = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const sections = useMemo(() => groupByDay(rows), [rows]);
  // Pull down to sync now (only while the books are in Google Drive). The spinner shows for a pull, not for the
  // quiet sync that follows every change.
  const sync = useSync();
  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    setPulling(true);
    await sync();
    setPulling(false);
  };
  return (
    <SectionList
      sections={sections}
      keyExtractor={(r) => String(r.id)}
      stickySectionHeadersEnabled={false}
      refreshing={canSync ? pulling : undefined}
      onRefresh={canSync ? pull : undefined}
      renderSectionHeader={({ section }) => <DayHeader date={section.title} totals={byDay.get(section.title)} currency={baseCurrency} />}
      renderItem={({ item }) => (
        <TxListItem row={item} baseCurrency={baseCurrency} showScope={scope === 'all'} onPress={() => router.push(`/transaction/${item.id}`)} />
      )}
      ListEmptyComponent={
        scope === 'all' ? (
          <EmptyState
            icon="receipt-outline"
            title="No transactions this month"
            text="Add what you spend and earn, or import it from your bank's messages with the tray icon above."
            action="Add a transaction"
            onAction={() => router.push('/transaction/new')}
          />
        ) : (
          <EmptyText className="px-6 py-12">{`No ${scope} expenses this month.`}</EmptyText>
        )
      }
      contentContainerStyle={{ paddingBottom: 96 }}
    />
  );
}

function CalendarView({ period, days, scope }: { period: Period; days: DayTotals[]; scope: ScopeFilter }) {
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const [selected, setSelected] = useState<string | null>(null);
  const byDay = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const grid = calendarGrid(period, prefs);
  const t = today();
  const dayRows = useLedgerQuery(
    (db) => (selected ? listTxRows(db, { from: selected, to: selected, scope }) : []),
    [selected, scope]
  );
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 96 }}>
      <View className="flex-row bg-surface">
        {weekdayLabels(prefs).map((w) => (
          <Text key={w} className="flex-1 py-1 text-center text-xs" style={{ color: w === 'Sun' ? colors.danger : w === 'Sat' ? colors.income : colors.muted }}>
            {w}
          </Text>
        ))}
      </View>
      {grid.map((week) => (
        <View key={week[0].date} className="flex-row bg-surface">
          {week.map((d) => {
            const tot = byDay.get(d.date);
            const sel = d.date === selected;
            const spoken = [
              displayDay(d.date),
              tot?.income ? `income ${formatMoney(tot.income, baseCurrency, { parens: false })}` : null,
              tot?.expense ? `expenses ${formatMoney(tot.expense, baseCurrency, { parens: false })}` : null,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <Pressable
                key={d.date}
                onPress={() => setSelected(sel ? null : d.date)}
                onLongPress={() => router.push({ pathname: '/transaction/new', params: { date: d.date } })}
                accessibilityRole="button"
                accessibilityLabel={spoken}
                accessibilityState={{ selected: sel }}
                // min-h, not h: the cell grows when the phone's text size is turned up.
                className={`min-h-[64px] flex-1 border-r border-t border-hairline px-0.5 pt-0.5 ${sel ? 'bg-brand-soft' : d.inPeriod ? 'bg-surface' : 'bg-surface-2'}`}
              >
                <Text className={`text-xs ${d.date === t ? 'font-bold text-brand' : d.inPeriod ? 'text-ink-2' : 'text-faint'}`}>{format(parseISO(d.date), 'd')}</Text>
                {tot?.income ? <Small value={tot.income} color={colors.income} currency={baseCurrency} /> : null}
                {tot?.expense ? <Small value={tot.expense} color={colors.expense} currency={baseCurrency} /> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
      {selected ? (
        <View className="mt-2">
          <DayHeader date={selected} totals={byDay.get(selected)} currency={baseCurrency} />
          {dayRows.map((r) => (
            <TxListItem key={r.id} row={r} baseCurrency={baseCurrency} showScope={scope === 'all'} onPress={() => router.push(`/transaction/${r.id}`)} />
          ))}
          <Pressable
            onPress={() => router.push({ pathname: '/transaction/new', params: { date: selected } })}
            accessibilityRole="button"
            className="min-h-[48px] flex-row items-center justify-center gap-1 bg-surface"
          >
            <Ionicons name="add" size={18} color={colors.brand} />
            <Text className="text-sm font-medium text-brand">Add on this day</Text>
          </Pressable>
        </View>
      ) : (
        <Text className="px-4 py-3 text-center text-xs text-muted">Tap a day to see its transactions and add one on it.</Text>
      )}
    </ScrollView>
  );
}

/** A day's income or expense in a calendar cell: exact below 1,000, whole units above, so it fits at a readable size. */
function Small({ value, color, currency }: { value: number; color: string; currency: string }) {
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className="text-right text-xs" style={{ color, fontVariant: ['tabular-nums'] }}>
      {formatShort(value, currency)}
    </Text>
  );
}

function PeriodRow({
  title,
  sub,
  income,
  expense,
  currency,
  onPress,
}: {
  title: string;
  sub?: string;
  income: number;
  expense: number;
  currency: string;
  onPress?: () => void;
}) {
  const money = (n: number) => formatMoney(n, currency, { parens: false });
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${title}: income ${money(income)}, expenses ${money(expense)}, total ${money(income - expense)}`}
      className="min-h-[52px] flex-row items-center border-b border-hairline bg-surface px-4 py-3 active:bg-surface-2"
    >
      <View className="flex-1">
        <Text className="text-[15px] text-ink">{title}</Text>
        {sub ? <Text className="text-xs text-muted">{sub}</Text> : null}
      </View>
      <View className="items-end">
        <View className="flex-row gap-3">
          <Amount value={income} currency={currency} tone="income" className="text-sm" />
          <Amount value={expense} currency={currency} tone="expense" className="text-sm" />
        </View>
        <Amount value={income - expense} currency={currency} tone="neutral" className="text-xs" />
      </View>
    </Pressable>
  );
}

function WeeklyView({ period, days }: { period: Period; days: DayTotals[] }) {
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const weeks = weeksIn(period, prefs).reverse();
  return (
    <FlatList
      data={weeks}
      keyExtractor={(w) => w.from}
      contentContainerStyle={{ paddingBottom: 96 }}
      renderItem={({ item: w }) => {
        const t = sumTotals(days, w.from, w.to);
        return <PeriodRow title={displayRange(w.from, w.to)} income={t.income} expense={t.expense} currency={baseCurrency} />;
      }}
    />
  );
}

function MonthlyView({ year, days, onOpen }: { year: Period; days: DayTotals[]; onOpen: (m: Period) => void }) {
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const months = monthsIn(year, prefs).reverse();
  return (
    <FlatList
      data={months}
      keyExtractor={(m) => m.from}
      contentContainerStyle={{ paddingBottom: 96 }}
      renderItem={({ item: m }) => {
        const t = sumTotals(days, m.from, m.to);
        return (
          <PeriodRow
            title={format(parseISO(prefs.monthStartDay > 15 ? m.to : m.from), 'MMMM')}
            sub={displayRange(m.from, m.to)}
            income={t.income}
            expense={t.expense}
            currency={baseCurrency}
            onPress={() => onOpen(m)}
          />
        );
      }}
    />
  );
}

function SummaryView({ period, income, expense, scope }: { period: Period; income: number; expense: number; scope: ScopeFilter }) {
  const db = useDb();
  const { baseCurrency } = useSettings();
  const month = format(parseISO(period.to), 'yyyy-MM');
  const data = useLedgerQuery(
    (d) => ({
      byAccount: spendingByAccount(d, period.from, period.to, scope),
      budget: getBudgetSummary(d, period.from, period.to, month),
    }),
    [period.from, period.to, month, scope]
  );
  const b = data.budget;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 96 }}>
      <Card title="Accounts">
        <Line label="Income" value={income} currency={baseCurrency} tone="income" />
        <Line label="Expenses" value={expense} currency={baseCurrency} tone="expense" />
        {data.byAccount.map((a) => (
          <Line key={a.id} label={`  Exp. (${a.name})`} value={a.amount} currency={baseCurrency} />
        ))}
      </Card>
      <Card title="Budget" onPress={() => router.push('/settings/budgets')}>
        {b.totalBudget > 0 ? (
          <>
            <Line label="Total budget" value={b.totalBudget} currency={baseCurrency} />
            <Line label="Spent" value={b.totalSpent} currency={baseCurrency} tone="expense" />
            <View className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
              <View
                className="h-2 rounded-full"
                style={{ width: `${Math.min(100, b.ratio * 100)}%`, backgroundColor: b.ratio > 1 ? colors.expense : colors.income }}
              />
            </View>
            <Text className="mt-1 text-right text-xs text-muted">{`${Math.round(b.ratio * 100)}% used`}</Text>
          </>
        ) : (
          <Text className="text-sm text-muted">No budget set. Tap to set monthly budgets.</Text>
        )}
      </Card>
      <Card title="Export">
        <Pressable
          onPress={() => shareTextFile(`ledger-${period.from}-to-${period.to}.csv`, transactionsCsv(db, { from: period.from, to: period.to }), 'csv')}
          accessibilityRole="button"
          className="min-h-[44px] flex-row items-center gap-2"
        >
          <Ionicons name="document-text-outline" size={20} color={colors.income} />
          <Text className="text-[15px] text-income">Export this period to CSV (opens in Excel)</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

function Card({ title, children, onPress }: { title: string; children: React.ReactNode; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} className="mx-3 mt-3 rounded-xl bg-surface p-4">
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="text-base font-semibold text-ink">{title}</Text>
        {onPress ? <Chevron /> : null}
      </View>
      {children}
    </Pressable>
  );
}

function Line({ label, value, currency, tone }: { label: string; value: number; currency: string; tone?: 'income' | 'expense' }) {
  return (
    <View className="flex-row justify-between py-1" accessible>
      <Text className="text-sm text-ink-2">{label}</Text>
      <Amount value={value} currency={currency} tone={tone ?? 'neutral'} className="text-sm" />
    </View>
  );
}

const SEARCH_LIMIT = 300;

function SearchView({ query, setQuery, baseCurrency }: { query: string; setQuery: (q: string) => void; baseCurrency: string }) {
  // Preset filters: Household or Personal (one at a time), and Favourites; they combine with each other and the text.
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [starred, setStarred] = useState(false);
  const [repeating, setRepeating] = useState(false);
  const [split, setSplit] = useState(false);
  // Date range (null = any date), picked in a sheet like Export's.
  const [dates, setDates] = useState<{ preset: RangeChoice; range: DateRange } | null>(null);
  const [datesOpen, setDatesOpen] = useState(false);
  const from = dates?.range.from ?? '1900-01-01';
  const to = dates?.range.to ?? '2999-12-31';
  const filtered = scope !== 'all' || starred || repeating || split || dates != null;
  const active = query.trim().length >= 2 || filtered;
  // The list shows the latest SEARCH_LIMIT matches; the totals and count cover all of them.
  const { rows, total } = useLedgerQuery((db) => {
    if (!active) return { rows: [] as TxRow[], total: { count: 0, income: 0, expense: 0 } };
    const filter = { from, to, search: query, scope, starred, repeating, split };
    return { rows: listTxRows(db, { ...filter, limit: SEARCH_LIMIT }), total: txRowTotals(db, filter) };
  }, [query, scope, starred, repeating, split, from, to, active]);
  const sections = useMemo(() => groupByDay(rows), [rows]);
  return (
    <View className="flex-1">
      <View className="bg-surface px-4 py-2">
        <TextInput
          value={query}
          onChangeText={setQuery}
          autoFocus
          placeholder="Search note, description, category or account"
          placeholderTextColor={colors.faint}
          clearButtonMode="while-editing"
          accessibilityLabel="Search"
          className="min-h-[44px] rounded-lg bg-surface-3 px-3 py-2 text-base text-ink"
        />
        <View className="flex-row flex-wrap gap-2 pt-2">
          <Chip label="Household" on={scope === 'household'} onPress={() => setScope(scope === 'household' ? 'all' : 'household')} />
          <Chip label="Personal" on={scope === 'personal'} onPress={() => setScope(scope === 'personal' ? 'all' : 'personal')} />
          <Chip label="Favourites" icon={starred ? 'star' : 'star-outline'} iconColor={colors.star} on={starred} onPress={() => setStarred(!starred)} />
          <Chip label="Repeat" icon="repeat" on={repeating} onPress={() => setRepeating(!repeating)} />
          <Chip label="Split" icon="people-outline" on={split} onPress={() => setSplit(!split)} />
          <Chip label={dates ? rangeLabel(dates.preset, dates.range) : 'Any date'} icon="calendar-outline" on={dates != null} menu onPress={() => setDatesOpen(true)} />
        </View>
      </View>
      <BottomSheet
        visible={datesOpen}
        title="Date"
        onClose={() => setDatesOpen(false)}
        right={
          dates ? (
            <Pressable onPress={() => setDates(null)} className="h-11 justify-center px-2" accessibilityRole="button">
              <Text className="text-[15px] text-brand">Clear</Text>
            </Pressable>
          ) : null
        }
      >
        <DateRangePicker
          preset={dates?.preset ?? 'all'}
          range={dates?.range ?? presetRange('all')}
          onChange={(preset, range) => setDates(preset === 'all' ? null : { preset, range })}
        />
        <PrimaryButton label="Done" onPress={() => setDatesOpen(false)} className="mx-4 mt-4" />
      </BottomSheet>
      {rows.length ? <TotalsBar income={total.income} expense={total.expense} currency={baseCurrency} /> : null}
      {total.count > rows.length ? (
        <Text className="bg-surface px-4 py-1.5 text-xs text-muted">{`Showing the latest ${rows.length} of ${total.count} · totals include all of them`}</Text>
      ) : null}
      <SectionList
        sections={sections}
        keyExtractor={(r) => String(r.id)}
        keyboardShouldPersistTaps="handled"
        renderSectionHeader={({ section }) => <DayHeader date={section.title} currency={baseCurrency} />}
        renderItem={({ item }) => <TxListItem row={item} baseCurrency={baseCurrency} showScope onPress={() => router.push(`/transaction/${item.id}`)} />}
        ListEmptyComponent={<EmptyText className="px-6 py-12">{active ? 'Nothing found.' : 'Type at least 2 letters, or pick a filter.'}</EmptyText>}
        contentContainerStyle={{ paddingBottom: 48 }}
      />
    </View>
  );
}
