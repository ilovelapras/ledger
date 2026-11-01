import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { RANGE_PRESETS, displayDate, fromISO, presetRange, toISO, type RangePreset } from '../../domain/dates';
import type { DateRange } from '../../db/stats';
import { PickerField } from './PickerField';

export type RangeChoice = RangePreset | 'custom';

/** "This month", or the dates of a custom range. */
export function rangeLabel(preset: RangeChoice, range: DateRange): string {
  return RANGE_PRESETS.find((p) => p.key === preset)?.label ?? `${displayDate(range.from)} – ${displayDate(range.to)}`;
}

/** Money Manager date range: preset chips, then From / To rows (editing a date makes it a custom range). */
export function DateRangePicker({
  preset,
  range,
  onChange,
}: {
  preset: RangeChoice;
  range: DateRange;
  onChange: (preset: RangeChoice, range: DateRange) => void;
}) {
  const choose = (p: RangePreset) => onChange(p, presetRange(p));
  const setDate = (side: 'from' | 'to', d: Date) => {
    const next = { ...range, [side]: toISO(d) };
    onChange('custom', next.from > next.to ? { from: next.to, to: next.from } : next);
  };
  // "All time" has open-ended bounds: the rows say so instead of showing placeholder years; tapping one starts from this year.
  const shown = preset === 'all' ? null : range;

  return (
    <View>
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
    </View>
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
