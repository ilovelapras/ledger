import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

/**
 * One cell of a three-column grid: an emoji (or a logo) over its name; tinted while chosen. The category grid, the
 * bank and platform pickers. `more`: it opens a further level (subcategories); `sub`: a grey line under the name.
 */
export function GridTile({
  icon,
  label,
  sub,
  more,
  on,
  onPress,
}: {
  /** An emoji, or a node such as a bank logo (34 pt). */
  icon: string | React.ReactNode;
  label: string;
  sub?: string;
  more?: boolean;
  on?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[sub, label, more ? 'has subcategories' : null].filter(Boolean).join(', ')}
      accessibilityState={on != null ? { selected: on } : undefined}
      className={`w-1/3 items-center border-b border-r border-hairline px-1 py-3 active:bg-surface-2 ${on ? 'bg-brand-soft' : ''}`}
    >
      {typeof icon === 'string' ? <Text style={{ fontSize: 24, lineHeight: 34 }}>{icon}</Text> : icon}
      <View className="mt-1 flex-row items-center">
        <Text numberOfLines={1} className={`flex-shrink text-[13px] ${on ? 'font-semibold text-brand-text' : 'text-ink'}`}>
          {label}
        </Text>
        {more ? <Ionicons name="chevron-forward" size={12} color={colors.muted} /> : null}
      </View>
      {sub ? (
        <Text numberOfLines={1} className="text-xs text-muted">
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}
