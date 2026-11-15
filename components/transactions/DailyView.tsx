// Trans. tab → Daily: the period's transactions under a header per day; pull down to sync.
import { useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';
import { router } from 'expo-router';
import { type Period } from '../../domain/periods';
import { type DayTotals, type ScopeFilter } from '../../db/stats';
import { investmentTotalsByDay } from '../../db/investments';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { useSync } from '../../hooks/useSync';
import { EmptyState, EmptyText } from '../ui';
import { useRows, DayHeader, groupByDay, InvestmentsLine } from './DayHeader';
import { TxListItem } from './TxListItem';

export function DailyView({ period, days, scope, canSync }: { period: Period; days: DayTotals[]; scope: ScopeFilter; canSync: boolean }) {
  const { baseCurrency, includeInvestments } = useSettings();
  const rows = useRows(period, scope);
  const byDay = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  // With investments on, each day the markets moved them gets one line with the total (not in that day's totals).
  const showInvestments = includeInvestments && scope === 'all';
  const market = useLedgerQuery(
    (db) => (showInvestments ? investmentTotalsByDay(db, period.from, period.to) : new Map<string, number>()),
    [showInvestments, period.from, period.to]
  );
  const sections = useMemo(() => {
    const list = groupByDay(rows);
    const have = new Set(list.map((s) => s.title));
    for (const date of market.keys()) if (!have.has(date)) list.push({ title: date, data: [] });
    return list.sort((a, b) => (a.title < b.title ? 1 : a.title > b.title ? -1 : 0));
  }, [rows, market]);
  // Pull down to sync now (only while the books are in Google Drive). The spinner shows for a pull, not for the
  // quiet sync that follows every change.
  const sync = useSync();
  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    setPulling(true);
    await sync();
    setPulling(false);
  };
  return (
    <SectionList
      sections={sections}
      keyExtractor={(r) => String(r.id)}
      stickySectionHeadersEnabled={false}
      refreshing={canSync ? pulling : undefined}
      onRefresh={canSync ? pull : undefined}
      renderSectionHeader={({ section }) => {
        const moved = market.get(section.title);
        return (
          <View>
            <DayHeader date={section.title} totals={byDay.get(section.title)} currency={baseCurrency} />
            {moved ? <InvestmentsLine amount={moved} currency={baseCurrency} onPress={() => router.push('/investments')} /> : null}
          </View>
        );
      }}
      renderItem={({ item }) => (
        <TxListItem row={item} baseCurrency={baseCurrency} showScope={scope === 'all'} onPress={() => router.push(`/transaction/${item.id}`)} />
      )}
      ListEmptyComponent={
        scope === 'all' ? (
          <EmptyState
            icon="receipt-outline"
            title="No transactions this month"
            text="Add what you spend and earn, or import it from your bank's messages with the tray icon above."
            action="Add a transaction"
            onAction={() => router.push('/transaction/new')}
          />
        ) : (
          <EmptyText className="px-6 py-12">{`No ${scope} expenses this month.`}</EmptyText>
        )
      }
      contentContainerStyle={{ paddingBottom: 96 }}
    />
  );
}
