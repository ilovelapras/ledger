import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ExpenseScope } from '../../domain/types';
import { colors } from './theme';

/** A small grey label in a row ("Refund", "Split · bill 30.00"). */
export function Tag({ label }: { label: string }) {
  return (
    <View className="rounded bg-surface-3 px-1.5 py-0.5">
      <Text className="text-xs font-medium text-muted">{label}</Text>
    </View>
  );
}

/** Whose expense it is: amber "Household" or blue "Personal". */
export function ScopeTag({ scope }: { scope: ExpenseScope | null }) {
  const household = scope === 'household';
  const color = household ? colors.warning : colors.income;
  return (
    <View className="flex-row items-center rounded px-1.5 py-0.5" style={{ backgroundColor: household ? colors.warningSoft : colors.incomeSoft }}>
      <Ionicons name={household ? 'home-outline' : 'person-outline'} size={12} color={color} />
      <Text className="ml-1 text-xs font-medium" style={{ color }}>
        {household ? 'Household' : 'Personal'}
      </Text>
    </View>
  );
}
