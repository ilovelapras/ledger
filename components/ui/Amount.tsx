import React from 'react';
import { Text } from 'react-native';
import { formatMoney } from '../../domain/money';
import { colors } from './theme';

export type AmountTone = 'income' | 'expense' | 'neutral' | 'auto';

/**
 * Money that went out (an expense, a day's or a month's spending) shows a minus as well as red, so it doesn't rely on
 * colour alone (user's choice, 2026-11-15). Breakdowns where everything is spending (Stats categories, budgets,
 * charts) stay unsigned. 0 stays "0.00".
 */
export function outText(value: number, currency: string, opts: { code?: boolean } = {}): string {
  return formatMoney(value > 0 ? -value : value, currency, { code: opts.code ?? false, parens: false });
}

/** An amount in tabular figures: blue income, red expense, ink otherwise; `auto` colours it by its sign. */
export function Amount({
  value,
  currency,
  tone,
  out,
  className,
}: {
  value: number;
  currency: string;
  tone?: AmountTone;
  /** Money out: shown with a minus (see `outText`). */
  out?: boolean;
  className?: string;
}) {
  const color =
    tone === 'income' ? colors.income : tone === 'expense' ? colors.expense : tone === 'auto' ? (value < 0 ? colors.expense : colors.income) : colors.ink;
  return (
    <Text className={className} style={{ color, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
      {out ? outText(value, currency) : formatMoney(value, currency, { code: false, parens: false })}
    </Text>
  );
}
