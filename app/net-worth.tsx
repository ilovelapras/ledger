import React from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { today } from '../domain/dates';
import { currencyDecimals, formatMoney } from '../domain/money';
import { lastMonths, periodLabel, shortMonthLabel } from '../domain/periods';
import { netWorthOn } from '../db/netWorth';
import { hasInvestmentAccounts } from '../db/investments';
import { useLedgerQuery, usePeriodPrefs, useSettings } from '../hooks/useLedger';
import { Amount, SectionLabel } from '../components/ui';
import { colors } from '../components/ui/theme';
import { BarChart, compact } from '../components/charts/Charts';
import { InvestmentsSwitch } from '../components/accounts/InvestmentsSwitch';

const MONTHS = 12;

/** Net worth (Accounts tab: assets − liabilities) at the end of each of the last 12 months, this month to date. */
export default function NetWorth() {
  const prefs = usePeriodPrefs();
  const { baseCurrency, includeInvestments } = useSettings();
  const { width } = useWindowDimensions();
  const t = today();

  const data = useLedgerQuery(
    (db) => {
      const periods = lastMonths(MONTHS, t, prefs);
      // A month's last day, or today for the month still running.
      const points = netWorthOn(db, periods.map((p) => (p.to > t ? t : p.to)), t, { investments: includeInvestments });
      return { hasInvestments: hasInvestmentAccounts(db), months: periods.map((p, i) => ({ period: p, ...points[i] })) };
    },
    [t, prefs.monthStartDay, prefs.weekStart, includeInvestments]
  );
  const { months, hasInvestments } = data;
  const now = months[months.length - 1];
  const money = (v: number) => formatMoney(v, baseCurrency, { code: false, parens: false });

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      {hasInvestments ? <InvestmentsSwitch /> : null}
      <View className="bg-surface px-4 py-3" accessible>
        <Text className="text-xs text-muted">{`Today · Assets ${money(now.assets)} · Liabilities ${money(now.liabilities)}`}</Text>
        <Amount value={now.net} currency={baseCurrency} tone="auto" className="mt-1 text-2xl font-bold" />
      </View>

      <View className="mt-2 bg-surface px-2 py-3">
        <SectionLabel className="px-2 pb-2">{`Last ${MONTHS} months`}</SectionLabel>
        <BarChart
          data={months.map((m) => ({ label: shortMonthLabel(m.period, prefs), value: m.net }))}
          color={colors.income}
          negativeColor={colors.expense}
          width={Math.min(width - 16, 560)}
          height={170}
          format={(v) => compact(v, currencyDecimals(baseCurrency))}
        />
      </View>

      <SectionLabel className="px-4 pb-1 pt-4">At the end of each month</SectionLabel>
      {[...months].reverse().map((m, i, list) => {
        const before = list[i + 1];
        const change = before ? m.net - before.net : null;
        return (
          <View
            key={m.period.from}
            className="min-h-[52px] flex-row items-center border-b border-hairline bg-surface px-4 py-2.5"
            accessible
            accessibilityLabel={`${periodLabel(m.period, prefs)}: net worth ${money(m.net)}${
              change != null ? `, ${change >= 0 ? 'up' : 'down'} ${money(Math.abs(change))} on the month before` : ''
            }`}
          >
            <Text className="flex-1 text-[15px] text-ink">{periodLabel(m.period, prefs)}</Text>
            <View className="items-end">
              <Amount value={m.net} currency={baseCurrency} tone={m.net === 0 ? 'neutral' : 'auto'} className="text-[15px]" />
              {change != null ? (
                <Text className="text-xs" style={{ color: change < 0 ? colors.expense : colors.muted, fontVariant: ['tabular-nums'] }}>
                  {`${change > 0 ? '+' : ''}${money(change)}`}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
      <Text className="px-4 pt-3 text-xs text-muted">
        {`Counted as on the Accounts tab: accounts included in totals${includeInvestments ? '' : ', without investments'}, in ${baseCurrency} at the rate each amount was booked.`}
      </Text>
    </ScrollView>
  );
}
