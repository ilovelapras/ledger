import React from 'react';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MM } from '../mm/theme';
import { Chevron } from './Chevron';

/**
 * A settings-style row: icon, label (+ optional line under it), optional value at the right, then a chevron.
 * `busy` swaps the chevron for a spinner and ignores taps; `danger` colours it red.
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
    <Pressable onPress={busy ? undefined : onPress} className="flex-row items-center border-b border-gray-100 px-4 py-3.5 active:bg-gray-50">
      <Ionicons name={icon} size={iconSize} color={danger ? MM.expense : '#374151'} />
      <View className="ml-3 flex-1">
        <Text className="text-[15px]" style={{ color: danger ? MM.expense : '#111827' }}>
          {label}
        </Text>
        {sub ? <Text className="text-xs text-gray-500">{sub}</Text> : null}
      </View>
      {value ? <Text className="mr-1 text-sm text-gray-500">{value}</Text> : null}
      {busy ? <ActivityIndicator /> : <Chevron />}
    </Pressable>
  );
}
