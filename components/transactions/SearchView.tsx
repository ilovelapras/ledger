// Trans. tab → search: matching transactions across all dates, with filter chips.
import { useMemo, useState } from 'react';
import { Pressable, SectionList, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { presetRange } from '../../domain/dates';
import { listTxRows, txRowTotals, type DateRange, type ScopeFilter, type TxRow } from '../../db/stats';
import { useLedgerQuery } from '../../hooks/useLedger';
import { Chip, colors, EmptyText, PeriodTotals, PrimaryButton } from '../ui';
import { DayHeader, groupByDay } from './DayHeader';
import { TxListItem } from './TxListItem';
import { DateRangePicker, type RangeChoice, rangeLabel } from '../period/DateRangePicker';
import { BottomSheet } from '../sheets/BottomSheet';

const SEARCH_LIMIT = 300;

export function SearchView({ query, setQuery, baseCurrency }: { query: string; setQuery: (q: string) => void; baseCurrency: string }) {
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
            <Pressable onPress={() => setDates(null)} className="min-h-[44px] justify-center px-2" accessibilityRole="button">
              <Text className="text-[15px] text-brand-text">Clear</Text>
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
      {rows.length ? <PeriodTotals income={total.income} expense={total.expense} currency={baseCurrency} /> : null}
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
