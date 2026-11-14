import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { IncomeKind } from '../../domain/split';
import type { FormMode } from '../../domain/txForm';
import { Segmented } from '../ui';
import { colors } from '../ui/theme';

export const MODES: { mode: FormMode; label: string; color: string }[] = [
  { mode: 'receipt', label: 'Income', color: colors.income },
  { mode: 'payment', label: 'Expense', color: colors.expense },
  { mode: 'transfer', label: 'Transfer', color: colors.transfer },
];

export const modeColor = (mode: FormMode | undefined) => MODES.find((m) => m.mode === mode)?.color ?? colors.transfer;
export const modeLabel = (mode: FormMode | undefined) => MODES.find((m) => m.mode === mode)?.label;

/**
 * Income | Expense | Transfer at the top of the entry form: Money Manager's outlined tabs in each mode's colour.
 * `locked` (a saved entry): only its own mode is active.
 */
export function ModeTabs({ mode, onChange, locked }: { mode: FormMode; onChange: (m: FormMode) => void; locked?: boolean }) {
  return (
    <View className="flex-row gap-2 px-4 pb-2 pt-3">
      {MODES.map((m) => {
        const on = mode === m.mode;
        return (
          <Pressable
            key={m.mode}
            disabled={!!locked && !on}
            onPress={() => onChange(m.mode)}
            className="min-h-[44px] flex-1 items-center justify-center rounded-lg border"
            style={{ borderColor: on ? m.color : colors.line, backgroundColor: on ? `${m.color}12` : colors.surface, opacity: locked && !on ? 0.4 : 1 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: !!locked && !on }}
          >
            <Text className="text-sm font-semibold" style={{ color: on ? m.color : colors.muted }}>
              {m.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const INCOME_KINDS: { value: IncomeKind; label: string }[] = [
  { value: 'income', label: 'Income' },
  { value: 'refund', label: 'Refund' },
  { value: 'payback', label: 'Paid back' },
];

/**
 * Income / Refund / Paid back under the Income tab, with a line saying what the chosen one means. `locked` (a saved
 * entry): a payback is a transfer, so an income or refund can't become one (and back) in place.
 */
export function IncomeKindTabs({ value, onChange, locked }: { value: IncomeKind; onChange: (k: IncomeKind) => void; locked?: boolean }) {
  const payback = value === 'payback';
  return (
    <View className="px-4 pb-1 pt-1">
      <Segmented
        accent={colors.income}
        value={value}
        onChange={onChange}
        options={INCOME_KINDS.map((k) => ({ ...k, disabled: !!locked && (k.value === 'payback') !== payback }))}
      />
      <Text className="mt-1 text-xs text-muted">
        {value === 'refund'
          ? 'Money back for something you bought: it lowers that spending instead of counting as income.'
          : payback
            ? 'A friend paying back what they owe you: not income.'
            : 'Money you earned or were given (salary, gifts).'}
      </Text>
    </View>
  );
}
