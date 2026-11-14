import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Controller, type Control } from 'react-hook-form';
import type { EntryValues } from '../../domain/entryValues';
import { FormRow } from '../ui';
import { colors } from '../ui/theme';

/** The amount as typed on the keypad, large, in the mode's colour; underlined while the keypad is on it. */
export function AmountRow({
  label,
  text,
  currency,
  color,
  active,
  onPress,
}: {
  label: string;
  text: string;
  currency: string;
  color: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${text || '0'} ${currency}`}>
      <View className="min-h-[56px] flex-row items-center border-b px-4" style={{ borderColor: active ? color : colors.hairline, borderBottomWidth: active ? 2 : 1 }}>
        <Text className="w-24 text-sm text-muted">{label}</Text>
        <Text className="flex-1 text-right text-2xl font-semibold" style={{ color: text ? color : colors.lineStrong, fontVariant: ['tabular-nums'] }}>
          {text || '0'}
        </Text>
        <Text className="ml-2 text-sm text-muted">{currency}</Text>
      </View>
    </Pressable>
  );
}

/** "1 USD = ? SGD": the rate for an amount in another currency. */
export function RateRow({ control, name, label }: { control: Control<EntryValues>; name: 'rate' | 'fromRate' | 'toRate'; label: string }) {
  return (
    <FormRow label="Rate">
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <View className="flex-1 flex-row items-center justify-end gap-2">
            <Text className="text-xs text-muted">{label}</Text>
            <TextInput
              value={field.value}
              onChangeText={field.onChange}
              keyboardType="decimal-pad"
              placeholder="1.00"
              placeholderTextColor={colors.faint}
              className="w-24 text-right text-base text-ink"
            />
          </View>
        )}
      />
    </FormRow>
  );
}
