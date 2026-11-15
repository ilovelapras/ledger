import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatMoney } from '../../domain/money';
import { Amount, outText, type AmountTone } from './Amount';
import { colors } from './theme';

export interface TotalCell {
  label: string;
  value: number;
  tone?: AmountTone;
  /** Money out: shown with a minus. */
  out?: boolean;
  /** Makes the cell a button (a › after its label), e.g. Net worth → its chart. */
  onPress?: () => void;
  hint?: string;
}

/** A row of labelled totals under a header: Income | Exp. | Total, or Assets | Liabilities | Net worth. */
export function TotalsBar({ cells, currency }: { cells: TotalCell[]; currency: string }) {
  return (
    <View className="flex-row border-b border-line bg-surface py-2.5">
      {cells.map((c) => {
        const spoken = `${c.label} ${c.out ? outText(c.value, currency) : formatMoney(c.value, currency, { code: false, parens: false })}`;
        const body = (
          <>
            <View className="flex-row items-center">
              <Text className="text-xs text-muted">{c.label}</Text>
              {c.onPress ? <Ionicons name="chevron-forward" size={12} color={colors.muted} style={{ marginLeft: 2 }} /> : null}
            </View>
            <Amount value={c.value} currency={currency} tone={c.tone ?? 'neutral'} out={c.out} className="text-base font-semibold" />
          </>
        );
        // Only a cell that does something is a button; a plain total is read as text (a disabled Pressable would be
        // announced as "disabled" / "dimmed").
        return c.onPress ? (
          <Pressable
            key={c.label}
            onPress={c.onPress}
            className="flex-1 items-center active:opacity-60"
            accessibilityRole="button"
            accessibilityLabel={spoken}
            accessibilityHint={c.hint}
          >
            {body}
          </Pressable>
        ) : (
          <View key={c.label} className="flex-1 items-center" accessible accessibilityLabel={spoken}>
            {body}
          </View>
        );
      })}
    </View>
  );
}

/** Income | Exp. | Total for a period (Trans. tab, search). */
export function PeriodTotals({ income, expense, currency }: { income: number; expense: number; currency: string }) {
  return (
    <TotalsBar
      currency={currency}
      cells={[
        { label: 'Income', value: income, tone: 'income' },
        { label: 'Exp.', value: expense, tone: 'expense', out: true },
        { label: 'Total', value: income - expense, tone: 'neutral' },
      ]}
    />
  );
}
