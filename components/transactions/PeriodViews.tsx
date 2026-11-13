// Trans. tab → Weekly and Monthly: one row per week or month with its totals.
import { FlatList, Pressable, Text, View } from 'react-native';
import { format, parseISO } from 'date-fns';
import { displayRange } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { monthsIn, weeksIn, type Period } from '../../domain/periods';
import { sumTotals, type DayTotals } from '../../db/stats';
import { usePeriodPrefs, useSettings } from '../../hooks/useLedger';
import { Amount } from '../mm/Common';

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

export function WeeklyView({ period, days }: { period: Period; days: DayTotals[] }) {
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

export function MonthlyView({ year, days, onOpen }: { year: Period; days: DayTotals[]; onOpen: (m: Period) => void }) {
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
