import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { chartSlices } from '../../domain/chart';
import { today } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { periodContaining, shiftPeriod, type PeriodKind } from '../../domain/periods';
import { getBudgetSummary } from '../../db/budgets';
import { categoryTotals, noteTotals, type ScopeFilter } from '../../db/stats';
import { useLedgerQuery, usePeriodPrefs, useSettings } from '../../hooks/useLedger';
import { Amount, PeriodHeader, ScopeChip, SubTabs } from '../../components/mm/Common';
import { DonutChart, PercentBadge } from '../../components/mm/Charts';
import { ChoiceSheet } from '../../components/mm/Sheets';
import { Chevron, Chip, EmptyText } from '../../components/ui';
import { colors } from '../../components/ui/theme';

type Tab = 'stats' | 'budget' | 'note';
const KIND_LABEL: Record<PeriodKind, string> = { week: 'Weekly', month: 'Monthly', year: 'Annually' };

export default function Stats() {
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const [tab, setTab] = useState<Tab>('stats');
  const [kind, setKind] = useState<PeriodKind>('month');
  const [anchor, setAnchor] = useState(today());
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [kindSheet, setKindSheet] = useState(false);
  // Same All / Household / Personal filter as the Trans. tab; budgets keep their amounts and count only that spending.
  const [scope, setScope] = useState<ScopeFilter>('all');

  const period = periodContaining(tab === 'budget' ? 'month' : kind, anchor, prefs);
  const data = useLedgerQuery(
    (db) => ({
      expense: categoryTotals(db, 'expense', period.from, period.to, undefined, scope),
      income: categoryTotals(db, 'income', period.from, period.to, undefined, scope),
      notes: tab === 'note' ? noteTotals(db, type, period.from, period.to, scope) : [],
      budget: tab === 'budget' ? getBudgetSummary(db, period.from, period.to, format(parseISO(period.to), 'yyyy-MM'), scope) : null,
    }),
    [period.from, period.to, tab, type, scope]
  );
  const rows = data[type];
  const total = rows.reduce((s, r) => s + r.amount, 0);
  // The chart's slices, and the colour each row of the list under it shares with its slice.
  const chart = useMemo(() => chartSlices(rows.map((r) => ({ id: r.id, label: r.name, icon: r.icon, value: r.amount }))), [rows]);
  const sumOf = (list: { amount: number }[]) => list.reduce((s, r) => s + r.amount, 0);

  return (
    <View className="flex-1" style={{ backgroundColor: colors.canvas }}>
      {/* Weekly / Monthly / Annually sits in the header, as in Money Manager; the period row keeps the scope filter. */}
      <Stack.Screen
        options={{
          headerRight: () =>
            tab !== 'budget' ? (
              <View className="px-4">
                <Chip label={KIND_LABEL[kind]} menu onPress={() => setKindSheet(true)} accessibilityLabel={`Period: ${KIND_LABEL[kind]}`} />
              </View>
            ) : null,
        }}
      />
      <PeriodHeader
        period={period}
        onShift={(n) => setAnchor(shiftPeriod(period, n, prefs).from)}
        right={<ScopeChip value={scope} onChange={setScope} />}
      />
      <SubTabs
        tabs={[
          { value: 'stats', label: 'Stats' },
          { value: 'budget', label: 'Budget' },
          { value: 'note', label: 'Note' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab !== 'budget' ? (
        <View className="flex-row border-b border-line bg-surface">
          {(['income', 'expense'] as const).map((t) => {
            const on = type === t;
            const color = t === 'income' ? colors.income : colors.expense;
            return (
              <Pressable
                key={t}
                onPress={() => setType(t)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${t === 'income' ? 'Income' : 'Expenses'} ${formatMoney(sumOf(data[t]), baseCurrency, { parens: false })}`}
                className="flex-1 items-center py-2.5" style={{ borderBottomWidth: 2, borderColor: on ? color : 'transparent' }}>
                <Text className="text-sm" style={{ color: on ? color : colors.muted }}>
                  {`${t === 'income' ? 'Income' : 'Exp.'}  `}
                  <Text className="font-semibold">
                    <Amount value={sumOf(data[t])} currency={baseCurrency} tone={on ? t : 'neutral'} />
                  </Text>
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {tab === 'stats' ? (
          <>
            <View className="bg-surface py-4">
              <DonutChart
                slices={chart.slices}
                label={type === 'income' ? 'Income' : 'Expenses'}
                value={formatMoney(chart.total, baseCurrency, { code: false, parens: false })}
              />
            </View>
            {rows.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => router.push({ pathname: '/stats/[id]', params: { id: String(r.id), from: period.from, to: period.to, type, scope } })}
                accessibilityRole="button"
                accessibilityLabel={`${r.name}, ${Math.round((total ? r.amount / total : 0) * 100)} percent, ${formatMoney(r.amount, baseCurrency, { parens: false })}`}
                className="flex-row items-center border-b border-hairline bg-surface px-4 py-3 active:bg-surface-2"
              >
                <PercentBadge share={total ? r.amount / total : 0} color={chart.colorOf.get(r.id) ?? 0} />
                <Text className="flex-1 text-[15px] text-ink">{`${r.icon ?? ''} ${r.name}`}</Text>
                <Amount value={r.amount} currency={baseCurrency} tone="neutral" className="text-[15px]" />
              </Pressable>
            ))}
            {rows.length === 0 ? <EmptyText>No {type === 'income' ? 'income' : 'expenses'} in this period.</EmptyText> : null}
          </>
        ) : null}

        {tab === 'note' ? (
          <>
            {data.notes.map((n) => (
              <View key={n.note} className="flex-row items-center border-b border-hairline bg-surface px-4 py-3">
                <Text className="flex-1 text-[15px] text-ink" numberOfLines={1}>
                  {n.note}
                </Text>
                <Text className="mr-3 text-xs text-muted">{`×${n.count}`}</Text>
                <Amount value={n.amount} currency={baseCurrency} tone={type} className="text-[15px]" />
              </View>
            ))}
            {data.notes.length === 0 ? <EmptyText>Nothing in this period.</EmptyText> : null}
          </>
        ) : null}

        {tab === 'budget' && data.budget ? (
          <>
            <Pressable onPress={() => router.push('/settings/budgets')} className="flex-row items-center justify-between bg-surface px-4 py-3">
              <Text className="text-sm text-muted">Budget setting</Text>
              <Chevron />
            </Pressable>
            <BudgetBar
              label="Total"
              budget={data.budget.totalBudget}
              spent={data.budget.totalSpent}
              currency={baseCurrency}
              bold
            />
            {data.budget.lines.map((l) => (
              <BudgetBar key={l.accountId} label={`${l.icon ?? ''} ${l.name}`} budget={l.budget} spent={l.spent} currency={baseCurrency} />
            ))}
            {data.budget.totalBudget === 0 ? (
              <EmptyText className="px-6 py-6">No budgets yet. Tap Budget setting to add monthly budgets per category.</EmptyText>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <ChoiceSheet
        visible={kindSheet}
        title="Period"
        value={kind}
        options={(['week', 'month', 'year'] as PeriodKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        onClose={() => setKindSheet(false)}
        onPick={(k) => {
          setKind(k);
          setKindSheet(false);
        }}
      />
    </View>
  );
}

function BudgetBar({ label, budget, spent, currency, bold }: { label: string; budget: number; spent: number; currency: string; bold?: boolean }) {
  const ratio = budget > 0 ? spent / budget : 0;
  const over = budget > 0 && spent > budget;
  return (
    <View className="border-b border-hairline bg-surface px-4 py-3">
      <View className="flex-row items-center justify-between">
        <Text className={`text-[15px] text-ink ${bold ? 'font-semibold' : ''}`}>{label}</Text>
        <Amount value={budget} currency={currency} tone="neutral" className="text-sm" />
      </View>
      {budget > 0 ? (
        <>
          <View className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-3">
            <View className="h-2.5 rounded-full" style={{ width: `${Math.min(100, ratio * 100)}%`, backgroundColor: over ? colors.expense : colors.income }} />
          </View>
          <View className="mt-1 flex-row justify-between">
            <Text className="text-xs" style={{ color: over ? colors.expense : colors.muted }}>{`${Math.round(ratio * 100)}%`}</Text>
            <View className="flex-row gap-3">
              <Amount value={spent} currency={currency} tone="expense" className="text-xs" />
              <Amount value={budget - spent} currency={currency} tone={over ? 'expense' : 'neutral'} className="text-xs" />
            </View>
          </View>
        </>
      ) : (
        <View className="mt-1 flex-row justify-between">
          <Text className="text-xs text-muted">No budget</Text>
          <Amount value={spent} currency={currency} tone="expense" className="text-xs" />
        </View>
      )}
    </View>
  );
}
