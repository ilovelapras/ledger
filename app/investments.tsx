import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { eachDayOfInterval, format, parseISO } from 'date-fns';
import { displayDate, today } from '../domain/dates';
import { investmentBrand } from '../domain/banks';
import { currencyDecimals, formatMoney } from '../domain/money';
import { periodContaining, shiftPeriod } from '../domain/periods';
import { investmentDays, latestValue } from '../db/investments';
import { moneyAccountBalances } from '../db/moneyAccounts';
import { useLedgerQuery, usePeriodPrefs, useSettings } from '../hooks/useLedger';
import { Amount, EmptyState, SectionLabel } from '../components/ui';
import { colors } from '../components/ui/theme';
import { AccountIcon } from '../components/accounts/AccountIcon';
import { BarChart, compact } from '../components/charts/Charts';
import { PeriodHeader } from '../components/period/PeriodHeader';

/**
 * Investments: what they are worth, and their market gains and losses day by day across every platform.
 * Gains and losses come from each value the user updates on an investment's page (or a connected platform
 * reports); they are kept out of income and spending (db/investments.ts).
 */
export default function Investments() {
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const { width } = useWindowDimensions();
  const [anchor, setAnchor] = useState(today());
  const period = periodContaining('month', anchor, prefs);
  const t = today();

  const data = useLedgerQuery(
    (db) => {
      const accounts = moneyAccountBalances(db, t).filter((b) => b.account.grp === 'investments');
      const days = investmentDays(db, period.from, period.to);
      return { accounts: accounts.map((b) => ({ ...b, latest: latestValue(db, b.account.id) })), days };
    },
    [t, period.from, period.to]
  );
  const money = (v: number) => formatMoney(v, baseCurrency, { code: false, parens: false });
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${money(Math.abs(v))}`;

  if (!data.accounts.length) {
    return (
      <View className="flex-1" style={{ backgroundColor: colors.canvas }}>
        <EmptyState
          icon="trending-up-outline"
          title="No investments yet"
          text="Add an investment account (a broker, robo-advisor or fixed deposit). Then update its value from its page and its gains and losses show here."
          action="Add an investment"
          onAction={() => router.push({ pathname: '/account/edit', params: { grp: 'investments' } })}
        />
      </View>
    );
  }

  const total = data.accounts.reduce((s, b) => s + b.base, 0);
  const byDay = new Map<string, number>();
  const byAccount = new Map<number, number>();
  for (const d of data.days) {
    byDay.set(d.date, (byDay.get(d.date) ?? 0) + d.base);
    byAccount.set(d.account_id, (byAccount.get(d.account_id) ?? 0) + d.base);
  }
  const periodTotal = [...byDay.values()].reduce((s, v) => s + v, 0);
  const lastDay = period.to > t ? t : period.to;
  const bars =
    period.from <= lastDay
      ? eachDayOfInterval({ start: parseISO(period.from), end: parseISO(lastDay) }).map((d) => {
          const date = format(d, 'yyyy-MM-dd');
          return { label: format(d, 'd'), value: byDay.get(date) ?? 0 };
        })
      : [];
  const moves = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <View className="bg-surface px-4 py-3" accessible>
        <Text className="text-xs text-muted">Worth today</Text>
        <Amount value={total} currency={baseCurrency} tone="auto" className="mt-1 text-2xl font-bold" />
      </View>

      <View className="mt-2 bg-surface">
        <PeriodHeader period={period} onShift={(n) => setAnchor(shiftPeriod(period, n, prefs).from)} />
        <View className="flex-row items-center px-4 pb-2" accessible>
          <Text className="flex-1 text-sm text-muted">Gain / loss</Text>
          <Text className="text-base font-semibold" style={{ color: periodTotal < 0 ? colors.expense : colors.income, fontVariant: ['tabular-nums'] }}>
            {signed(periodTotal)}
          </Text>
        </View>
        {bars.length && byDay.size ? (
          <View className="px-2 pb-3">
            <BarChart
              data={bars}
              color={colors.income}
              negativeColor={colors.expense}
              width={Math.min(width - 16, 560)}
              height={150}
              format={(v) => compact(v, currencyDecimals(baseCurrency))}
            />
          </View>
        ) : (
          <Text className="px-4 pb-3 text-sm text-muted">No gains or losses recorded this month.</Text>
        )}
      </View>

      <SectionLabel>Platforms</SectionLabel>
      {data.accounts.map((b) => {
        const change = byAccount.get(b.account.id) ?? 0;
        // The platform, unless the account is already named after it ("moomoo · moomoo").
        const platform = investmentBrand(b.account.brand)?.name;
        const brand = platform && platform.toLowerCase() !== b.account.name.trim().toLowerCase() ? platform : undefined;
        const updated = b.latest ? `Updated ${displayDate(b.latest.date)}` : 'Value not updated yet';
        const foreign = b.account.currency !== baseCurrency;
        return (
          <Pressable
            key={b.account.id}
            onPress={() => router.push(`/account/${b.account.id}`)}
            accessibilityRole="button"
            accessibilityLabel={[b.account.name, brand, formatMoney(b.native, b.account.currency, { parens: false }), change ? `this month ${signed(change)}` : null, updated]
              .filter(Boolean)
              .join(', ')}
            accessibilityHint="Opens the account, where you can update its value."
            className="flex-row items-center border-b border-hairline bg-surface px-4 py-3 active:bg-surface-2"
          >
            <View className="mr-3">
              <AccountIcon account={b.account} size={26} />
            </View>
            <View className="flex-1">
              <Text className="text-[15px] text-ink">{b.account.name}</Text>
              <Text className="text-xs text-muted">{[brand, updated].filter(Boolean).join(' · ')}</Text>
            </View>
            <View className="items-end">
              <Amount value={b.native} currency={b.account.currency} tone={b.native < 0 ? 'expense' : 'income'} className="text-[15px]" />
              {change ? (
                <Text className="text-xs" style={{ color: change < 0 ? colors.expense : colors.income, fontVariant: ['tabular-nums'] }}>
                  {signed(change)}
                </Text>
              ) : foreign ? (
                <Text className="text-xs text-muted">{`${b.account.currency} · ${money(b.base)}`}</Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}

      {moves.length ? (
        <>
          <SectionLabel>Day by day</SectionLabel>
          {moves.map(([date, v]) => (
            <View
              key={date}
              className="min-h-[44px] flex-row items-center border-b border-hairline bg-surface px-4 py-2.5"
              accessible
              accessibilityLabel={`${displayDate(date)}: ${v >= 0 ? 'gained' : 'lost'} ${money(Math.abs(v))}`}
            >
              <Text className="flex-1 text-[15px] text-ink">{format(parseISO(date), 'EEE d MMM')}</Text>
              <Text className="text-[15px]" style={{ color: v < 0 ? colors.expense : colors.income, fontVariant: ['tabular-nums'] }}>
                {signed(v)}
              </Text>
            </View>
          ))}
        </>
      ) : null}

      <Text className="px-4 pt-3 text-xs text-muted">
        {`Open an investment and tap Update value to type what the platform shows; the difference from your records is that day's gain or loss. Money you move in or out is recorded as a transfer. Gains and losses are kept out of income, spending and Stats, in ${baseCurrency} at each investment's book rate.`}
      </Text>
    </ScrollView>
  );
}
