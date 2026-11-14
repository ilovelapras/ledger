import React, { useState } from 'react';
import { Platform, Pressable, Text } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { format, parse } from 'date-fns';
import { colors } from '../ui/theme';

/**
 * iOS: inline compact picker. Android: the picker is a dialog that opens whenever it renders,
 * so show a text button and render the dialog only after a tap. Web: the browser's own date/time input
 * (the native picker library has no web version).
 */
export function PickerField({ mode, value, label, onChange }: { mode: 'date' | 'time'; value: Date; label: string; onChange: (d: Date) => void }) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'web') {
    const fmt = mode === 'date' ? 'yyyy-MM-dd' : 'HH:mm';
    return React.createElement('input', {
      type: mode,
      value: format(value, fmt),
      onChange: (e: { target: { value: string } }) => e.target.value && onChange(parse(e.target.value, fmt, value)),
      style: { border: 'none', fontSize: 16, background: 'transparent', color: colors.ink, textAlign: 'right' },
    });
  }
  if (Platform.OS === 'ios') {
    return <DateTimePicker value={value} mode={mode} display="compact" onChange={(_, d) => d && onChange(d)} />;
  }
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={6}>
        <Text className="text-base text-ink">{label}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={value}
          mode={mode}
          onChange={(_, d) => {
            setOpen(false);
            if (d) onChange(d);
          }}
        />
      ) : null}
    </>
  );
}
