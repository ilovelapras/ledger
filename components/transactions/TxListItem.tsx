import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatMoney } from '../../domain/money';
import { categoryLabel, type TxRow } from '../../db/stats';
import { outText, ScopeTag, Tag } from '../ui';
import { colors, kindColor } from '../ui/theme';

/** "Expense", "Income", "Refund", "Transfer": the word a screen reader hears where the eye sees red, blue or grey. */
function kindWord(row: Pick<TxRow, 'kind' | 'category_type'>): string {
  if (row.kind === 'receipt') return row.category_type === 'expense' ? 'Refund' : 'Income';
  if (row.kind === 'payment') return 'Expense';
  if (row.kind === 'transfer') return 'Transfer';
  return 'Adjustment';
}

/**
 * One transaction in a list: category | note + account | amount.
 * `showScope` tags expenses Household / Personal (off when the list is already filtered to one of them).
 * Read aloud as one button: "Expense, Food, Lunch, DBS, SGD 12.50, Household".
 */
export function TxListItem({ row, baseCurrency, onPress, showScope }: { row: TxRow; baseCurrency: string; onPress: () => void; showScope?: boolean }) {
  const isTransfer = row.kind === 'transfer';
  const sub = row.parent_category_name ? row.category_name : null;
  const foreign = row.account_currency !== baseCurrency;
  const refund = row.kind === 'receipt' && row.category_type === 'expense';
  // A bill split with friends: your share is the spending; the whole bill left the account.
  const split = row.kind === 'payment' && row.line_count > 2 && row.category_amount != null && row.category_amount !== row.amount;
  const scoped = showScope && (row.kind === 'payment' || refund);
  const route = `${row.account_name} → ${row.category_name ?? ''}`;
  const title = row.description || (isTransfer ? route : row.category_name ?? '');
  const shown = split ? row.category_amount! : foreign ? row.native_amount : row.amount;
  const shownCurrency = !split && foreign ? row.account_currency : baseCurrency;
  // An expense shows a minus (refunds, income and transfers don't); the spoken label says "Expense" instead.
  const out = row.kind === 'payment';
  const money = (value: number, currency: string, code: boolean) =>
    out ? outText(value, currency, { code }) : formatMoney(value, currency, { code, parens: false });
  const spoken = [
    kindWord(row),
    isTransfer ? null : categoryLabel(row),
    sub,
    title,
    isTransfer ? (row.description ? route : null) : row.account_name,
    formatMoney(shown, shownCurrency, { parens: false }),
    scoped ? (row.scope === 'household' ? 'Household' : 'Personal') : null,
    split ? `split, whole bill ${formatMoney(row.amount, baseCurrency, { parens: false })}` : null,
    row.installment ? `instalment ${row.installment}` : null,
    row.recurrence_id ? 'repeats' : null,
    row.starred ? 'favourite' : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      className="min-h-[52px] flex-row items-center border-b border-hairline bg-surface px-4 py-2.5 active:bg-surface-2"
    >
      <View className="w-24 pr-2">
        <Text numberOfLines={1} className="text-sm text-ink-2">
          {row.category_icon && !isTransfer ? `${row.category_icon} ` : ''}
          {categoryLabel(row)}
        </Text>
        {sub ? (
          <Text numberOfLines={1} className="text-xs text-muted">
            {sub}
          </Text>
        ) : null}
      </View>
      <View className="flex-1 pr-2">
        <Text numberOfLines={1} className="text-[15px] text-ink">
          {title}
        </Text>
        <View className="flex-row items-center gap-1">
          <Text numberOfLines={1} className="flex-shrink text-xs text-muted">
            {isTransfer ? route : row.account_name}
          </Text>
          {scoped ? <ScopeTag scope={row.scope} /> : null}
          {refund ? <Tag label="Refund" /> : null}
          {split ? <Tag label={`Split · bill ${formatMoney(row.amount, baseCurrency, { parens: false })}`} /> : null}
          {row.installment ? <Text className="text-xs text-muted">{` · ${row.installment}`}</Text> : null}
          {row.recurrence_id ? <Ionicons name="repeat" size={12} color={colors.muted} /> : null}
          {row.photo_count ? <Ionicons name="image-outline" size={12} color={colors.muted} /> : null}
          {row.starred ? <Ionicons name="star" size={12} color={colors.star} /> : null}
        </View>
      </View>
      <View className="items-end">
        <Text style={{ color: kindColor(row.kind), fontVariant: ['tabular-nums'] }} className="text-[15px]">
          {money(shown, shownCurrency, !split && foreign)}
        </Text>
        {foreign ? (
          <Text className="text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
            {money(row.amount, baseCurrency, true)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
