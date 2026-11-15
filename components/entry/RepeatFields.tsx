import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { displayDate, fromISO, toISO } from '../../domain/dates';
import { FREQ_LABELS, type Freq } from '../../domain/recurrence';
import { FormRow, PickerField, PickRow } from '../ui';
import { colors } from '../ui/theme';

/**
 * Repeat (Off / every…), Until (no end date, or a date with × to clear it) and, for a credit card expense,
 * Instalments. Repeat and instalments rule each other out (and repeat is off for splits and paybacks).
 */
export function RepeatFields({
  repeat,
  repeatEnd,
  date,
  installments,
  repeatDisabled,
  showInstallments,
  installmentsDisabled,
  onRepeat,
  onInstallments,
  onRepeatEnd,
}: {
  repeat: Freq | 'off';
  repeatEnd: string;
  /** The entry's date: where "Until" starts when it is first set. */
  date: string;
  installments: number;
  repeatDisabled: boolean;
  showInstallments: boolean;
  installmentsDisabled: boolean;
  onRepeat: () => void;
  onInstallments: () => void;
  onRepeatEnd: (iso: string) => void;
}) {
  return (
    <>
      <PickRow label="Repeat" value={repeat === 'off' ? 'Off' : FREQ_LABELS[repeat]} onPress={onRepeat} disabled={repeatDisabled} />
      {repeat !== 'off' ? (
        <FormRow label="Until">
          {repeatEnd ? (
            <View className="flex-row items-center gap-3">
              <PickerField mode="date" value={fromISO(repeatEnd)} label={displayDate(repeatEnd)} onChange={(d) => onRepeatEnd(toISO(d))} />
              <Pressable onPress={() => onRepeatEnd('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove end date">
                <Ionicons name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => onRepeatEnd(date)} accessibilityRole="button" accessibilityLabel="No end date. Set end date">
              <Text className="text-base text-muted">No end date</Text>
            </Pressable>
          )}
        </FormRow>
      ) : null}
      {showInstallments ? (
        <PickRow
          label="Instalments"
          value={installments > 1 ? `${installments} months` : 'One-time'}
          onPress={onInstallments}
          disabled={installmentsDisabled}
        />
      ) : null}
    </>
  );
}
