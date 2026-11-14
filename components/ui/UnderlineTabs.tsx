import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors } from './theme';

export interface UnderlineTab<V extends string> {
  value: V;
  /** Text, or a node for a tab that carries more (Stats: "Exp. -81.00"). */
  label: string | React.ReactNode;
  /** The chosen tab's text and line colour (default: ink text on a brand line). */
  color?: string;
  accessibilityLabel?: string;
}

/**
 * Money Manager's tabs under a header (Daily · Calendar · Weekly…, Stats · Budget · Note, Income · Exp.): the chosen
 * one is underlined across its width.
 */
export function UnderlineTabs<V extends string>({ tabs, value, onChange }: { tabs: UnderlineTab<V>[]; value: V; onChange: (v: V) => void }) {
  return (
    <View className="flex-row border-b border-line bg-surface" accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <Pressable
            key={t.value}
            onPress={() => onChange(t.value)}
            className="min-h-[44px] flex-1 items-center justify-center px-1"
            style={{ borderBottomWidth: 2, borderColor: on ? t.color ?? colors.brand : 'transparent' }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.accessibilityLabel ?? (typeof t.label === 'string' ? t.label : undefined)}
          >
            {typeof t.label === 'string' ? (
              <Text numberOfLines={1} className={`text-sm ${on ? 'font-semibold' : ''}`} style={{ color: on ? t.color ?? colors.ink : colors.muted }}>
                {t.label}
              </Text>
            ) : (
              t.label
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
