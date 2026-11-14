import React from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { chartSlices } from '../../domain/chart';
import { displayDate } from '../../domain/dates';
import { currencyDecimals } from '../../domain/money';
import { periodContaining, shiftPeriod } from '../../domain/periods';
import { getAccount } from '../../db/accounts';
import { categoryTotals, listTxRows, type ScopeFilter } from '../../db/stats';
import { useLedgerQuery, usePeriodPrefs, useSettings } from '../../hooks/useLedger';
import { Amount, EmptyText, SectionLabel } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { TxListItem } from '../../components/transactions/TxListItem';
import { BarChart, compact, PercentBadge } from '../../components/charts/Charts';

/** Category drill-down: subcategories, 6-month trend, transactions. */
export default function CategoryStats() {
  const p = useLocalSearchParams<{ id: string; from: string; to: string; type: string; scope?: string }>();
  const id = Number(p.id);
  const type = p.type === 'income' ? 'income' : 'expense';
  // The Stats tab's All / Household / Personal filter carries through to the drill-down.
  const scope: ScopeFilter = p.scope === 'household' || p.scope === 'personal' ? p.scope : 'all';
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const { width } = useWindowDimensions();

  const data = useLedgerQuery(
    (db) => {
      const cat = getAccount(db, id);
      const subs = categoryTotals(db, type, p.from, p.to, id, scope);
      // Six months ending with the selected period's month.
      let m = periodContaining('month', p.to, prefs);
      const months = [];
      for (let i = 0; i < 6; i++) {
        months.unshift(m);
        m = shiftPeriod(m, -1, prefs);
      }
      const trend = months.map((mm) => ({
        label: format(parseISO(prefs.monthStartDay > 15 ? mm.to : mm.from), 'MMM'),
        // Only this category's rows, not every category's totals.
        value: categoryTotals(db, type, mm.from, mm.to, id, scope).reduce((sum, c) => sum + c.amount, 0),
      }));
      const rows = listTxRows(db, { from: p.from, to: p.to, categoryId: id, scope });
      return { cat, subs, trend, rows };
    },
    [id, p.from, p.to, type, scope]
  );
  const total = data.subs.reduce((s, r) => s + r.amount, 0);
  const { colorOf } = chartSlices(data.subs.map((s) => ({ id: s.id, label: s.name, value: s.amount })));
  const color = type === 'income' ? colors.income : colors.expense;

  return (
    // The rows are a FlatList (a long period can have hundreds); the totals, breakdown and chart are its header.
    <FlatList
      className="flex-1"
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingBottom: 32 }}
      data={data.rows}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item: r }) => (
        <TxListItem row={r} baseCurrency={baseCurrency} showScope={scope === 'all'} onPress={() => router.push(`/transaction/${r.id}`)} />
      )}
      ListEmptyComponent={
        <Pressable onPress={() => router.back()}>
          <EmptyText className="py-8">No transactions.</EmptyText>
        </Pressable>
      }
      ListHeaderComponent={
    <>
      <Stack.Screen options={{ title: `${data.cat ? `${data.cat.icon ?? ''} ${data.cat.name}` : 'Category'}${scope === 'all' ? '' : scope === 'household' ? ' · Household' : ' · Personal'}` }} />
      <View className="bg-surface px-4 py-3">
        <Text className="text-xs text-muted">{`${displayDate(p.from)} – ${displayDate(p.to)}`}</Text>
        <Amount value={total} currency={baseCurrency} tone={type} out={type === 'expense'} className="mt-1 text-2xl font-bold" />
      </View>

      {data.subs.length > 1 || (data.subs.length === 1 && data.subs[0].id !== id) ? (
        <View className="mt-2">
          {data.subs.map((s) => (
            <View key={s.id} className="flex-row items-center border-b border-hairline bg-surface px-4 py-3">
              <PercentBadge share={total ? s.amount / total : 0} color={colorOf.get(s.id) ?? 0} />
              <Text className="flex-1 text-[15px] text-ink">{s.id === id ? `${s.name} (general)` : `${s.icon ?? ''} ${s.name}`}</Text>
              <Amount value={s.amount} currency={baseCurrency} tone="neutral" className="text-[15px]" />
            </View>
          ))}
        </View>
      ) : null}

      <View className="mt-2 bg-surface py-3">
        <Text className="px-4 pb-2 text-sm font-semibold text-ink">Last 6 months</Text>
        <BarChart
          data={data.trend}
          color={color}
          width={Math.min(width - 16, 420)}
          format={(v) => compact(v, currencyDecimals(baseCurrency))}
        />
      </View>

      <SectionLabel>Transactions</SectionLabel>
    </>
      }
    />
  );
}
