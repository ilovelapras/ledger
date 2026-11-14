import React from 'react';
import { Platform, Switch } from 'react-native';
import { colors } from './theme';

// The web's Switch has its own teal thumb when on unless told otherwise (a web-only prop).
const webThumb = Platform.OS === 'web' ? ({ activeThumbColor: colors.surface } as object) : {};

/** An on/off switch in the brand colour. */
export function Toggle({ value, onValueChange, label }: { value: boolean; onValueChange: (on: boolean) => void; label?: string }) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      trackColor={{ true: colors.brand, false: colors.lineStrong }}
      thumbColor={colors.surface}
      accessibilityLabel={label}
      {...webThumb}
    />
  );
}
