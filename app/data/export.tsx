import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { presetRange, today } from '../../domain/dates';
import { countTransactions, transactionsCsv, type DateRange } from '../../db/stats';
import { useDb, useLedgerQuery } from '../../hooks/useLedger';
import { shareTextFile } from '../../services/share';
import { colors } from '../../components/ui/theme';
import { DateRangePicker, type RangeChoice } from '../../components/period/DateRangePicker';

/** Export to spreadsheet: pick a date range (like Money Manager), then share a CSV with one row per transaction. */
export default function ExportSettings() {
  const db = useDb();
  const [preset, setPreset] = useState<RangeChoice>('all');
  const [range, setRange] = useState<DateRange>(presetRange('all'));
  const [busy, setBusy] = useState(false);
  const count = useLedgerQuery((d) => countTransactions(d, range), [range.from, range.to]);

  const exportCsv = async () => {
    setBusy(true);
    try {
      const name = preset === 'all' ? `ledger-transactions-all-${today()}.csv` : `ledger-transactions-${range.from}_to_${range.to}.csv`;
      await shareTextFile(name, transactionsCsv(db, preset === 'all' ? undefined : range), 'csv');
    } finally {
      setBusy(false);
    }
  };

  const canExport = !busy && count > 0;

  return (
    <ScrollView className="flex-1" style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <DateRangePicker
        preset={preset}
        range={range}
        onChange={(p, r) => {
          setPreset(p);
          setRange(r);
        }}
      />

      <Text className="px-4 pt-3 text-sm text-muted">
        {count === 0 ? 'No transactions in this period.' : `${count} transaction${count === 1 ? '' : 's'} will be exported.`}
      </Text>

      <Pressable
        onPress={canExport ? exportCsv : undefined}
        className="mx-4 mt-4 flex-row items-center justify-center rounded-xl py-3.5"
        style={{ backgroundColor: canExport ? colors.brand : colors.lineStrong }}
      >
        {busy ? <ActivityIndicator color={colors.onBrand} /> : <Ionicons name="share-outline" size={20} color={colors.onBrand} />}
        <Text className="ml-2 text-base font-semibold text-on-brand">Export</Text>
      </Pressable>

      <Text className="px-4 pt-3 text-xs text-muted">
        A CSV file with one row per transaction, oldest first, that opens in Excel or Google Sheets. Initial balances and deleted
        transactions are left out.
      </Text>
    </ScrollView>
  );
}

