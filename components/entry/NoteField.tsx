import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Controller, type Control } from 'react-hook-form';
import type { EntryValues } from '../../domain/entryValues';
import { FormRow } from '../ui';
import { colors } from '../ui/theme';

export interface NoteSuggestion {
  note: string;
  category_id: number | null;
}

/**
 * The Note row, and under it the notes typed before that match what is being typed (with their category's icon);
 * tapping one fills the note (and the category it was last saved under).
 */
export function NoteField({
  control,
  suggestions,
  iconOf,
  onFocus,
  onType,
  onSubmit,
  onPick,
}: {
  control: Control<EntryValues>;
  suggestions: NoteSuggestion[];
  iconOf: (categoryId: number | null) => string | null | undefined;
  onFocus: () => void;
  onType: () => void;
  /** Enter on a real keyboard (web). */
  onSubmit?: () => void;
  onPick: (s: NoteSuggestion) => void;
}) {
  return (
    <>
      <FormRow label="Note">
        <Controller
          control={control}
          name="description"
          render={({ field }) => (
            <TextInput
              value={field.value}
              onChangeText={(t) => {
                field.onChange(t);
                onType();
              }}
              onFocus={onFocus}
              onSubmitEditing={onSubmit}
              maxLength={200}
              placeholder="e.g. Lunch with team"
              placeholderTextColor={colors.faint}
              className="flex-1 text-right text-base text-ink"
            />
          )}
        />
      </FormRow>
      {suggestions.length ? (
        <View className="flex-row flex-wrap justify-end gap-2 border-b border-hairline px-4 py-2">
          {suggestions.map((s) => {
            const icon = iconOf(s.category_id);
            return (
              <Pressable
                key={s.note}
                onPress={() => onPick(s)}
                hitSlop={{ top: 4, bottom: 4 }}
                className="min-h-[36px] max-w-full flex-row items-center rounded-full bg-surface-3 px-3 py-1 active:bg-line"
                accessibilityRole="button"
                accessibilityLabel={`Use note ${s.note}`}
              >
                <Text numberOfLines={1} className="flex-shrink text-sm text-ink-2">
                  {icon ? `${icon} ` : ''}
                  {s.note}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </>
  );
}
