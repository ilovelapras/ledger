import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { periodLabel, rangeSubtitle, type Period } from '../../domain/periods';
import { usePeriodPrefs } from '../../hooks/useLedger';
import { colors } from '../ui/theme';

/** ‹ Oct 2026 ›, with room at the right for the screen's filter chips. */
export function PeriodHeader({
  period,
  onShift,
  right,
}: {
  period: Period;
  onShift: (n: number) => void;
  right?: React.ReactNode;
}) {
  const prefs = usePeriodPrefs();
  const showRange = period.kind === 'week' || prefs.monthStartDay !== 1;
  return (
    <View className="flex-row items-center justify-between bg-surface py-1.5 pl-1 pr-3">
      <View className="flex-row items-center">
        <Pressable onPress={() => onShift(-1)} hitSlop={6} className="h-11 w-10 items-center justify-center" accessibilityRole="button" accessibilityLabel="Previous period">
          <Ionicons name="chevron-back" size={20} color={colors.ink} />
        </Pressable>
        <View className="items-center">
          <Text className="text-lg font-semibold text-ink">{periodLabel(period, prefs)}</Text>
          {showRange && period.kind !== 'week' ? <Text className="text-xs text-muted">{rangeSubtitle(period)}</Text> : null}
        </View>
        <Pressable onPress={() => onShift(1)} hitSlop={6} className="h-11 w-10 items-center justify-center" accessibilityRole="button" accessibilityLabel="Next period">
          <Ionicons name="chevron-forward" size={20} color={colors.ink} />
        </Pressable>
      </View>
      {right ? <View className="flex-shrink flex-row items-center gap-2">{right}</View> : null}
    </View>
  );
}
