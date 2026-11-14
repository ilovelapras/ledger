import React from 'react';
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

export interface SegmentOption<V extends string> {
  value: V;
  label: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  disabled?: boolean;
}

/**
 * Two or three choices side by side on a grey track; the chosen one is a white segment in the `accent` colour.
 * Every month / One month only, Income / Refund / Paid back, Personal / Household. `fill`: the segments share the
 * full width (off for a small one at the right of a form row).
 */
export function Segmented<V extends string>({
  options,
  value,
  onChange,
  accent = colors.brand,
  fill = true,
}: {
  options: SegmentOption<V>[];
  value: V;
  onChange: (v: V) => void;
  accent?: string;
  fill?: boolean;
}) {
  return (
    <View className="flex-row rounded-lg bg-surface-3 p-0.5" accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => !on && onChange(o.value)}
            disabled={o.disabled}
            hitSlop={{ top: 4, bottom: 4 }}
            className={`min-h-[36px] flex-row items-center justify-center rounded-md px-3 ${fill ? 'flex-1' : ''} ${on ? 'bg-surface shadow-sm' : ''}`}
            style={{ opacity: o.disabled ? 0.4 : 1 }}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on, disabled: !!o.disabled }}
          >
            {o.icon ? <Ionicons name={o.icon} size={14} color={on ? accent : colors.muted} style={{ marginRight: 4 }} /> : null}
            <Text className={`text-[13px] ${on ? 'font-semibold' : 'font-medium'}`} style={{ color: on ? accent : colors.muted }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
