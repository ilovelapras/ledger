// Trans. tab → Calendar: a month grid with each day's income and expense; tap a day for its transactions.
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { displayDay, today } from '../../domain/dates';
import { formatMoney, formatShort } from '../../domain/money';
import { calendarGrid, weekdayLabels, type Period } from '../../domain/periods';
import { listTxRows, type DayTotals, type ScopeFilter } from '../../db/stats';
import { useLedgerQuery, usePeriodPrefs, useSettings } from '../../hooks/useLedger';
import { colors } from '../ui';
import { DayHeader } from './DayHeader';
import { TxListItem } from './TxListItem';

export function CalendarView({ period, days, scope }: { period: Period; days: DayTotals[]; scope: ScopeFilter }) {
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
          <Text key={w} className="flex-1 py-1 text-center text-xs" style={{ color: w === 'Sun' ? colors.expense : w === 'Sat' ? colors.income : colors.muted }}>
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
                <Text className={`text-xs ${d.date === t ? 'font-bold text-brand-text' : d.inPeriod ? 'text-ink-2' : 'text-faint'}`}>{format(parseISO(d.date), 'd')}</Text>
                {tot?.income ? <Small value={tot.income} color={colors.income} currency={baseCurrency} /> : null}
                {/* Negated as in formatOut: spending shows a minus, a net refund doesn't. */}
                {tot?.expense ? <Small value={-tot.expense} color={colors.expense} currency={baseCurrency} /> : null}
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
            <Ionicons name="add" size={18} color={colors.brandText} />
            <Text className="text-sm font-medium text-brand-text">Add on this day</Text>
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
