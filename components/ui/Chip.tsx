import React from 'react';
import type { ComponentProps } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * A rounded pill, 36 pt tall (slop makes the touch target 44 pt). One of:
 * - a switch: filled while `on`;
 * - a menu (`menu`): opens a list of choices, with a ▾ at its right; `missing` while nothing is chosen yet
 *   (brand outline and tint, as the import inbox's "Account?");
 * - an action (`action`): does one thing, e.g. "+ Bank" on the Accounts tab.
 */
export function Chip({
  label,
  on = false,
  onPress,
  icon,
  iconColor = colors.ink2,
  menu,
  action,
  missing,
  className = '',
  accessibilityLabel,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  icon?: IconName;
  /** Icon colour while off (white while on). */
  iconColor?: string;
  menu?: boolean;
  action?: boolean;
  missing?: boolean;
  /** Extra classes, e.g. a max width. */
  className?: string;
  accessibilityLabel?: string;
}) {
  const fg = on ? colors.onBrand : missing ? colors.brandText : colors.ink2;
  const look = on ? 'border-brand bg-brand' : missing ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface';
  const button = menu || action;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      className={`min-h-[36px] flex-row items-center rounded-full border px-3 py-1 ${look} ${className}`}
      accessibilityRole={button ? 'button' : 'checkbox'}
      accessibilityState={button ? undefined : { checked: on }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {icon ? <Ionicons name={icon} size={14} color={on ? colors.onBrand : iconColor} style={{ marginRight: 5 }} /> : null}
      <Text numberOfLines={1} className="flex-shrink text-sm" style={{ color: fg }}>
        {label}
      </Text>
      {menu ? <Ionicons name="chevron-down" size={14} color={fg} style={{ marginLeft: 3 }} /> : null}
    </Pressable>
  );
}
