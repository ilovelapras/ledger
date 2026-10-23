import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RANGE_PRESETS, displayDate, fromISO, presetRange, toISO, today, type RangePreset } from '../../domain/dates';
import { countTransactions, transactionsCsv, type DateRange } from '../../db/stats';
import { useDb, useLedgerQuery } from '../../hooks/useLedger';
import { PickerField } from '../../components/mm/PickerField';
import { MM } from '../../components/mm/theme';
import { shareTextFile } from '../../utils/share';

/** Export to spreadsheet: pick a date range (like Money Manager), then share a CSV with one row per transaction. */
export default function ExportSettings() {
  const db = useDb();
  const [preset, setPreset] = useState<RangePreset | 'custom'>('all');
  const [range, setRange] = useState<DateRange>(presetRange('all'));
  const [busy, setBusy] = useState(false);
  const count = useLedgerQuery((d) => countTransactions(d, range), [range.from, range.to]);

  const choose = (p: RangePreset) => {
    setPreset(p);
    setRange(presetRange(p));
  };

  const setDate = (side: 'from' | 'to', d: Date) => {
    const next = { ...range, [side]: toISO(d) };
    setPreset('custom');
    setRange(next.from > next.to ? { from: next.to, to: next.from } : next);
  };

  const exportCsv = async () => {
    setBusy(true);
    try {
      const name = preset === 'all' ? `ledger-transactions-all-${today()}.csv` : `ledger-transactions-${range.from}_to_${range.to}.csv`;
      await shareTextFile(name, transactionsCsv(db, preset === 'all' ? undefined : range), 'csv');
    } finally {
      setBusy(false);
    }
  };

  // "All time" has open-ended bounds: the rows say so instead of showing placeholder years; tapping one starts from this year.
  const shown = preset === 'all' ? null : range;
  const canExport = !busy && count > 0;

  return (
    <ScrollView className="flex-1" style={{ backgroundColor: MM.bg }} contentContainerStyle={{ paddingBottom: 32 }}>
      <View className="flex-row flex-wrap gap-2 px-4 pt-4">
        {RANGE_PRESETS.map((p) => (
          <Pressable
            key={p.key}
            onPress={() => choose(p.key)}
            className={`rounded-full border px-3 py-1.5 ${preset === p.key ? 'border-[#e5484d] bg-[#e5484d]' : 'border-gray-300 bg-white'}`}
          >
            <Text className={preset === p.key ? 'text-sm font-medium text-white' : 'text-sm text-gray-800'}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View className="mt-4 bg-white">
        <DateRow label="From" value={shown?.from ?? null} onOpen={() => choose('this_year')} onChange={(d) => setDate('from', d)} />
        <DateRow label="To" value={shown?.to ?? null} onOpen={() => choose('this_year')} onChange={(d) => setDate('to', d)} />
      </View>

      <Text className="px-4 pt-3 text-sm text-gray-600">
        {count === 0 ? 'No transactions in this period.' : `${count} transaction${count === 1 ? '' : 's'} will be exported.`}
      </Text>

      <Pressable
        onPress={canExport ? exportCsv : undefined}
        className="mx-4 mt-4 flex-row items-center justify-center rounded-xl py-3.5"
        style={{ backgroundColor: canExport ? MM.accent : '#d1d5db' }}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="share-outline" size={20} color="#fff" />}
        <Text className="ml-2 text-base font-semibold text-white">Export</Text>
      </Pressable>

      <Text className="px-4 pt-3 text-xs text-gray-500">
        A CSV file with one row per transaction, oldest first, that opens in Excel or Google Sheets. Initial balances and deleted
        transactions are left out.
      </Text>
    </ScrollView>
  );
}

function DateRow({ label, value, onOpen, onChange }: { label: string; value: string | null; onOpen: () => void; onChange: (d: Date) => void }) {
  return (
    <View className="flex-row items-center justify-between border-b border-gray-100 px-4 py-3">
      <Text className="text-[15px] text-gray-900">{label}</Text>
      {value == null ? (
        <Pressable onPress={onOpen} hitSlop={6}>
          <Text className="text-base text-gray-400">All time</Text>
        </Pressable>
      ) : (
        <PickerField mode="date" value={fromISO(value)} label={displayDate(value)} onChange={onChange} />
      )}
    </View>
  );
}
