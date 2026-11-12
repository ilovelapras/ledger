import React from 'react';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Chevron } from './Chevron';
import { colors } from './theme';

/**
 * A settings-style row: icon, label (+ optional line under it), optional value at the right, then a chevron.
 * `busy` swaps the chevron for a spinner and ignores taps; `danger` colours it red. A screen reader hears the
 * row as one button: "label, value, sub".
 */
export function ListItem({
  icon,
  iconSize = 20,
  label,
  sub,
  value,
  danger,
  busy,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  iconSize?: number;
  label: string;
  sub?: string;
  value?: string;
  danger?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={[label, value, sub].filter(Boolean).join(', ')}
      accessibilityState={{ busy: !!busy }}
      className="min-h-[48px] flex-row items-center border-b border-hairline px-4 py-3.5 active:bg-surface-2"
    >
      <Ionicons name={icon} size={iconSize} color={danger ? colors.danger : colors.ink2} />
      <View className="ml-3 flex-1">
        <Text className={`text-[15px] ${danger ? 'text-danger' : 'text-ink'}`}>{label}</Text>
        {sub ? <Text className="text-xs text-muted">{sub}</Text> : null}
      </View>
      {value ? <Text className="mr-1 text-sm text-muted">{value}</Text> : null}
      {busy ? <ActivityIndicator /> : <Chevron />}
    </Pressable>
  );
}
