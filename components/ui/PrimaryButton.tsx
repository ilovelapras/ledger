import React from 'react';
import { Pressable, Text, type StyleProp, type ViewStyle } from 'react-native';
import { MM } from '../mm/theme';

/** The filled button that finishes a screen (Save, Next, Start). `className` adds layout only, e.g. "flex-[2]". */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  color = MM.accent,
  className = '',
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} className={`h-12 items-center justify-center rounded-lg ${className}`} style={[{ backgroundColor: color }, style]}>
      <Text className="text-base font-semibold text-white">{label}</Text>
    </Pressable>
  );
}
