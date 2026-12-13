import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { evaluate, hasOperator, isOp, pressKey, toAmountText } from '../../domain/calc';
import { currencyDecimals } from '../../domain/money';
import { colors, onFill } from '../ui/theme';

const KEYS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '−'],
  ['.', '0', '⌫', '+'],
];

/**
 * The amount keypad (with + − × ÷). Its top row: the currency, a running result, Clear, Done (closes the keypad;
 * "=" while a sum is unfinished) and, once the entry is complete, Save: so a new entry is saved straight from
 * here. Until then `hint` says what the entry still needs.
 */
export function Keypad({
  value,
  currency,
  onChange,
  onDone,
  onSave,
  saveColor = colors.brand,
  hint,
}: {
  value: string;
  currency: string;
  onChange: (v: string) => void;
  onDone: () => void;
  /** Present when the entry can be saved as it stands. */
  onSave?: () => void;
  saveColor?: string;
  hint?: string;
}) {
  // Keep the bottom row (. 0 ⌫ +) above the Android navigation bar / iPhone home indicator.
  const { bottom } = useSafeAreaInsets();
  const pending = hasOperator(value);
  const preview = pending ? evaluate(value) : null;
  return (
    <View className="border-t border-line bg-surface-2" style={{ paddingBottom: bottom }}>
      <View className="min-h-[48px] flex-row items-center pl-4 pr-2">
        <Text className="text-xs text-muted">{currency}</Text>
        <Text numberOfLines={2} className="mx-3 flex-1 text-xs text-muted">
          {preview != null ? `= ${toAmountText(preview, currencyDecimals(currency))}` : onSave ? '' : hint ?? ''}
        </Text>
        <Pressable onPress={() => onChange('')} className="min-h-[44px] justify-center px-2" accessibilityRole="button">
          <Text className="text-sm font-medium text-muted">Clear</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (pending) onChange(pressKey(value, '=', currency));
            else onDone();
          }}
          className="min-h-[44px] justify-center px-2"
          accessibilityRole="button"
          accessibilityLabel={pending ? 'Equals' : 'Done'}
        >
          <Text className="text-sm font-semibold text-brand-text">{pending ? '=' : 'Done'}</Text>
        </Pressable>
        {onSave && !pending ? (
          <Pressable onPress={onSave} className="ml-1 min-h-[36px] justify-center rounded-full px-4 py-1" style={{ backgroundColor: saveColor }} hitSlop={{ top: 4, bottom: 4 }} accessibilityRole="button">
            <Text className="text-sm font-semibold" style={{ color: onFill(saveColor) }}>Save</Text>
          </Pressable>
        ) : null}
      </View>
      {KEYS.map((row) => (
        <View key={row.join('')} className="flex-row">
          {row.map((k) => (
            <Pressable
              key={k}
              onPress={() => onChange(pressKey(value, k, currency))}
              className={`min-h-[48px] flex-1 items-center justify-center border-r border-t border-line active:bg-line ${isOp(k) ? 'bg-surface-3' : 'bg-surface'}`}
              accessibilityRole="button"
              accessibilityLabel={k === '⌫' ? 'Delete' : k}
            >
              {k === '⌫' ? <Ionicons name="backspace-outline" size={22} color={colors.ink} /> : <Text className="text-xl text-ink">{k}</Text>}
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}
