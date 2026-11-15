// The Trans. tab's day header (date, weekday badge, day totals) and the rows of a period, grouped by day.
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { displayMonth } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { type Period } from '../../domain/periods';
import { listTxRows, type DayTotals, type ScopeFilter, type TxRow } from '../../db/stats';
import { useLedgerQuery } from '../../hooks/useLedger';
import { Amount, colors } from '../ui';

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
          <Amount value={totals.expense} currency={currency} tone="expense" out className="w-24 text-right text-sm" />
        </>
      ) : null}
    </View>
  );
}

/** Under a day's header: how much investments gained or lost that day (all platforms). Not part of the day's totals. */
export function InvestmentsLine({ amount, currency, onPress }: { amount: number; currency: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center border-b border-hairline bg-surface px-4 py-2 active:bg-surface-2"
      accessibilityRole="button"
      accessibilityLabel={`Investments ${amount >= 0 ? 'gained' : 'lost'} ${formatMoney(Math.abs(amount), currency, { parens: false })}`}
      accessibilityHint="Opens investments. Not counted in the day's income or spending."
    >
      <Ionicons name="trending-up-outline" size={18} color={colors.muted} style={{ width: 36 }} />
      <Text className="flex-1 text-[15px] text-ink">Investments</Text>
      <Text className="text-sm" style={{ color: amount < 0 ? colors.expense : colors.income, fontVariant: ['tabular-nums'] }}>
        {`${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatMoney(Math.abs(amount), currency, { code: false, parens: false })}`}
      </Text>
    </Pressable>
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
