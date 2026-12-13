import React from 'react';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, onFill } from './theme';

/**
 * The filled button that finishes a screen (Save, Next, Start). `className` adds layout only, e.g. "flex-[2]".
 * `disabled` dims it and ignores taps; `dimmed` only dims it (the tap still runs, e.g. to show what is missing);
 * `busy` shows a spinner in place of the icon and ignores taps.
 */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  dimmed,
  busy,
  icon,
  color = colors.brand,
  className = '',
  style,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  dimmed?: boolean;
  busy?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
  color?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      className={`min-h-[48px] flex-row items-center justify-center rounded-lg px-4 ${className}`}
      style={[{ backgroundColor: color, opacity: disabled || dimmed ? 0.4 : 1 }, style]}
    >
      {busy ? <ActivityIndicator color={onFill(color)} /> : icon ? <Ionicons name={icon} size={20} color={onFill(color)} /> : null}
      <Text className={`text-base font-semibold ${busy || icon ? 'ml-2' : ''}`} style={{ color: onFill(color) }}>{label}</Text>
    </Pressable>
  );
}

/** The outlined red button for removing the thing a form edits (Delete account, Delete bank). */
export function DangerButton({
  label,
  onPress,
  icon,
  className = '',
}: {
  label: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Ionicons>['name'];
  className?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`min-h-[48px] flex-row items-center justify-center rounded-lg border border-danger px-4 ${className}`}
    >
      {icon ? <Ionicons name={icon} size={18} color={colors.danger} /> : null}
      <Text className={`text-base font-medium text-danger ${icon ? 'ml-2' : ''}`}>{label}</Text>
    </Pressable>
  );
}
