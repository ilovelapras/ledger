import React from 'react';
import type { ComponentProps } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * A rounded pill that is either a switch (filled while `on`) or opens a list of choices (`menu`: a ▾ at its right).
 * 36 pt tall, with slop that makes the touch target 44 pt.
 */
export function Chip({
  label,
  on = false,
  onPress,
  icon,
  iconColor = colors.ink2,
  menu,
  accessibilityLabel,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  icon?: IconName;
  /** Icon colour while off (white while on). */
  iconColor?: string;
  menu?: boolean;
  accessibilityLabel?: string;
}) {
  const fg = on ? colors.onBrand : colors.ink2;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      className={`h-9 flex-row items-center rounded-full border px-3 ${on ? 'border-brand bg-brand' : 'border-line-strong bg-surface'}`}
      accessibilityRole={menu ? 'button' : 'checkbox'}
      accessibilityState={menu ? undefined : { checked: on }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon ? <Ionicons name={icon} size={14} color={on ? colors.onBrand : iconColor} style={{ marginRight: 5 }} /> : null}
      <Text numberOfLines={1} className="text-sm" style={{ color: fg }}>
        {label}
      </Text>
      {menu ? <Ionicons name="chevron-down" size={14} color={fg} style={{ marginLeft: 3 }} /> : null}
    </Pressable>
  );
}
