// Trans. tab → Summary: totals, accounts, budget and export for the period.
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { type Period } from '../../domain/periods';
import { getBudgetSummary } from '../../db/budgets';
import { spendingByAccount, transactionsCsv, type ScopeFilter } from '../../db/stats';
import { useDb, useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { shareTextFile } from '../../services/share';
import { Amount, Card, CardRow, colors } from '../ui';

export function SummaryView({ period, income, expense, scope }: { period: Period; income: number; expense: number; scope: ScopeFilter }) {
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
        <Line label="Expenses" value={expense} currency={baseCurrency} tone="expense" out />
        {data.byAccount.map((a) => (
          <Line key={a.id} label={`  Exp. (${a.name})`} value={a.amount} currency={baseCurrency} out />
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
                style={{ width: `${Math.min(100, b.ratio * 100)}%`, backgroundColor: b.ratio > 1 ? colors.expense : colors.brand }}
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
          <Ionicons name="document-text-outline" size={20} color={colors.brandText} />
          <Text className="text-[15px] text-brand-text">Export this period to CSV (opens in Excel)</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}


function Line({ label, value, currency, tone, out }: { label: string; value: number; currency: string; tone?: 'income' | 'expense'; out?: boolean }) {
  return (
    <CardRow label={label}>
      <Amount value={value} currency={currency} tone={tone ?? 'neutral'} out={out} className="text-sm" />
    </CardRow>
  );
}
