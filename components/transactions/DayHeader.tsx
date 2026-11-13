// The Trans. tab's day header (date, weekday badge, day totals) and the rows of a period, grouped by day.
import { Text, View } from 'react-native';
import { format, parseISO } from 'date-fns';
import { displayMonth } from '../../domain/dates';
import { type Period } from '../../domain/periods';
import { listTxRows, type DayTotals, type ScopeFilter, type TxRow } from '../../db/stats';
import { useLedgerQuery } from '../../hooks/useLedger';
import { Amount } from '../mm/Common';
import { colors } from '../ui';

export function useRows(period: Period, scope: ScopeFilter) {
  return useLedgerQuery((db) => listTxRows(db, { from: period.from, to: period.to, scope }), [period.from, period.to, scope]);
}

export function DayHeader({ date, totals, currency }: { date: string; totals?: DayTotals; currency: string }) {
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

export function groupByDay(rows: TxRow[]) {
  const map = new Map<string, TxRow[]>();
  for (const r of rows) {
    const list = map.get(r.date) ?? [];
    list.push(r);
    map.set(r.date, list);
  }
  return [...map.entries()].map(([title, data]) => ({ title, data }));
}
