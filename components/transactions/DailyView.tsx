// Trans. tab → Daily: the period's transactions under a header per day; pull down to sync.
import { useMemo, useState } from 'react';
import { SectionList } from 'react-native';
import { router } from 'expo-router';
import { type Period } from '../../domain/periods';
import { type DayTotals, type ScopeFilter } from '../../db/stats';
import { useSettings } from '../../hooks/useLedger';
import { useSync } from '../../hooks/useSync';
import { EmptyState, EmptyText } from '../ui';
import { useRows, DayHeader, groupByDay } from './DayHeader';
import { TxListItem } from './TxListItem';

export function DailyView({ period, days, scope, canSync }: { period: Period; days: DayTotals[]; scope: ScopeFilter; canSync: boolean }) {
  const { baseCurrency } = useSettings();
  const rows = useRows(period, scope);
  const byDay = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const sections = useMemo(() => groupByDay(rows), [rows]);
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
      renderSectionHeader={({ section }) => <DayHeader date={section.title} totals={byDay.get(section.title)} currency={baseCurrency} />}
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
