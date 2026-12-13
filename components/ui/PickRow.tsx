import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Chevron } from './Chevron';
import { FormRow } from './FormRow';

/**
 * A form row that opens a sheet: label, the chosen value (or "Choose"), ›. `missing`: this is what the form needs
 * next, so its "Choose" stands out. `leading`: a logo before the value (bank, platform).
 */
export function PickRow({
  label,
  value,
  placeholder = 'Choose',
  onPress,
  disabled,
  missing,
  leading,
  labelClassName,
}: {
  label: string;
  value?: string | null;
  placeholder?: string;
  onPress: () => void;
  disabled?: boolean;
  missing?: boolean;
  leading?: React.ReactNode;
  labelClassName?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'not chosen'}`}
      accessibilityState={{ disabled: !!disabled }}
      className="active:bg-surface-2"
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <FormRow label={label} labelClassName={labelClassName}>
        {leading ? <View className="mr-2">{leading}</View> : null}
        <Text numberOfLines={1} className={`flex-shrink text-base ${value ? 'text-ink' : missing ? 'font-semibold text-brand-text' : 'text-muted'}`}>
          {value || placeholder}
        </Text>
        <Chevron style={{ marginLeft: 6 }} />
      </FormRow>
    </Pressable>
  );
}
