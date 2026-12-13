import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../ui/theme';
import { BottomSheet } from './BottomSheet';

/** Generic single-choice list in a bottom sheet. */
export function ChoiceSheet<V extends string | number>({
  visible,
  title,
  options,
  value,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  options: { value: V; label: string; sub?: string }[];
  value: V | null;
  onClose: () => void;
  onPick: (v: V) => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        {options.map((o) => (
          <Pressable
            key={String(o.value)}
            onPress={() => onPick(o.value)}
            accessibilityRole="button"
            accessibilityLabel={[o.label, o.sub].filter(Boolean).join(', ')}
            accessibilityState={{ selected: o.value === value }}
            className="min-h-[48px] flex-row items-center justify-between border-b border-hairline px-4 py-3 active:bg-surface-2"
          >
            <View className="flex-1 pr-3">
              <Text className="text-base text-ink">{o.label}</Text>
              {o.sub ? <Text className="text-xs text-muted">{o.sub}</Text> : null}
            </View>
            {o.value === value ? <Ionicons name="checkmark" size={20} color={colors.brandText} /> : null}
          </Pressable>
        ))}
      </ScrollView>
    </BottomSheet>
  );
}
