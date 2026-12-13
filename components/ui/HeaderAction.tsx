import React from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * A button at the right of a screen's header: an icon (+, ☆, bin…) or a short word ("Edit"), on a 44 pt touch
 * target. Put several in a row next to each other; the header's own right margin is set once in the navigators.
 */
export function HeaderAction({
  icon,
  text,
  label,
  onPress,
  color,
  size = 24,
  children,
}: {
  icon?: IconName;
  text?: string;
  /** What a screen reader says; defaults to `text`. */
  label?: string;
  onPress: () => void;
  color?: string;
  size?: number;
  /** Anything else to show instead of an icon or word (e.g. a spinner). */
  children?: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      className="min-h-[44px] min-w-[40px] items-center justify-center px-2 active:opacity-60"
      accessibilityRole="button"
      accessibilityLabel={label ?? text}
    >
      {children ??
        (icon ? (
          <Ionicons name={icon} size={size} color={color ?? colors.ink} />
        ) : (
          <Text className="text-base font-medium" style={{ color: color ?? colors.brandText }}>
            {text}
          </Text>
        ))}
    </Pressable>
  );
}
