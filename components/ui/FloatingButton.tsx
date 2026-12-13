import React from 'react';
import type { ComponentProps } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, onFill } from './theme';

/**
 * A round button floating over a list, 56 pt: an icon (+), or a short word ("Pay", "Settle up", growing into a pill).
 * `bottom` is its distance from the screen's bottom edge (add the safe-area inset where the screen has no tab bar).
 */
export function FloatingButton({
  onPress,
  label,
  icon,
  text,
  color = colors.brand,
  side = 'right',
  bottom = 24,
}: {
  onPress: () => void;
  /** What a screen reader says. */
  label: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  text?: string;
  color?: string;
  side?: 'left' | 'right';
  bottom?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`absolute min-h-[56px] min-w-[56px] items-center justify-center rounded-full shadow-lg ${side === 'left' ? 'left-5' : 'right-5'} ${text && text.length > 3 ? 'px-5' : ''}`}
      style={{ bottom, backgroundColor: color, elevation: 6 }}
    >
      {icon ? <Ionicons name={icon} size={30} color={onFill(color)} /> : <Text className="text-base font-bold" style={{ color: onFill(color) }}>{text}</Text>}
    </Pressable>
  );
}

/** The round "+" at the bottom right that adds a transaction. */
export function Fab({ onPress, bottom }: { onPress: () => void; bottom?: number }) {
  return <FloatingButton onPress={onPress} label="Add transaction" icon="add" bottom={bottom} />;
}
