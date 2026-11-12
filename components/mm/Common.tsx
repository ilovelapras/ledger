import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatMoney } from '../../domain/money';
import { periodLabel, rangeSubtitle, type Period, type PeriodPrefs } from '../../domain/periods';
import type { ScopeFilter, TxRow } from '../../db/stats';
import type { ExpenseScope } from '../../domain/types';
import { useSettings } from '../../hooks/useLedger';
import { Chip } from '../ui';
import { colors, kindColor } from '../ui/theme';
import { ChoiceSheet } from './Sheets';

export function usePeriodPrefs(): PeriodPrefs {
  const s = useSettings();
  return { monthStartDay: s.monthStartDay, weekStart: s.weekStart };
}

/** ‹ Oct 2026 ›, with room at the right for the screen's filter chips. */
export function PeriodHeader({
  period,
  onShift,
  right,
}: {
  period: Period;
  onShift: (n: number) => void;
  right?: React.ReactNode;
}) {
  const prefs = usePeriodPrefs();
  const showRange = period.kind === 'week' || prefs.monthStartDay !== 1;
  return (
    <View className="flex-row items-center justify-between bg-surface py-1.5 pl-1 pr-3">
      <View className="flex-row items-center">
        <Pressable onPress={() => onShift(-1)} hitSlop={6} className="h-11 w-10 items-center justify-center" accessibilityRole="button" accessibilityLabel="Previous period">
          <Ionicons name="chevron-back" size={20} color={colors.ink} />
        </Pressable>
        <View className="items-center">
          <Text className="text-lg font-semibold text-ink">{periodLabel(period, prefs)}</Text>
          {showRange && period.kind !== 'week' ? <Text className="text-xs text-muted">{rangeSubtitle(period)}</Text> : null}
        </View>
        <Pressable onPress={() => onShift(1)} hitSlop={6} className="h-11 w-10 items-center justify-center" accessibilityRole="button" accessibilityLabel="Next period">
          <Ionicons name="chevron-forward" size={20} color={colors.ink} />
        </Pressable>
      </View>
      {right ? <View className="flex-shrink flex-row items-center gap-2">{right}</View> : null}
    </View>
  );
}

export function Amount({
  value,
  currency,
  tone,
  className,
}: {
  value: number;
  currency: string;
  tone?: 'income' | 'expense' | 'neutral' | 'auto';
  className?: string;
}) {
  const color =
    tone === 'income' ? colors.income : tone === 'expense' ? colors.expense : tone === 'auto' ? (value < 0 ? colors.expense : colors.income) : colors.ink;
  return (
    <Text className={className} style={{ color, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
      {formatMoney(value, currency, { code: false, parens: false })}
    </Text>
  );
}

/** Income | Exp. | Total */
export function TotalsBar({ income, expense, currency }: { income: number; expense: number; currency: string }) {
  return (
    <View className="flex-row border-b border-line bg-surface py-2">
      <Cell label="Income">
        <Amount value={income} currency={currency} tone="income" className="text-base font-semibold" />
      </Cell>
      <Cell label="Exp.">
        <Amount value={expense} currency={currency} tone="expense" className="text-base font-semibold" />
      </Cell>
      <Cell label="Total">
        <Amount value={income - expense} currency={currency} tone="neutral" className="text-base font-semibold" />
      </Cell>
    </View>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="flex-1 items-center" accessible>
      <Text className="text-xs text-muted">{label}</Text>
      {children}
    </View>
  );
}

export function categoryLabel(r: Pick<TxRow, 'kind' | 'category_name' | 'parent_category_name'>): string {
  if (r.kind === 'transfer') return 'Transfer';
  if (r.kind === 'reversal' || r.kind === 'journal') return 'Adjustment';
  return r.parent_category_name ?? r.category_name ?? '—';
}

/** Whose expense it is: amber "Household" or blue "Personal". */
export function ScopeTag({ scope }: { scope: ExpenseScope | null }) {
  const household = scope === 'household';
  const color = household ? colors.warning : colors.income;
  return (
    <View className="flex-row items-center rounded px-1.5 py-0.5" style={{ backgroundColor: household ? colors.warningSoft : colors.incomeSoft }}>
      <Ionicons name={household ? 'home-outline' : 'person-outline'} size={12} color={color} />
      <Text className="ml-1 text-xs font-medium" style={{ color }}>
        {household ? 'Household' : 'Personal'}
      </Text>
    </View>
  );
}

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
          {formatMoney(shown, shownCurrency, { code: !split && foreign, parens: false })}
        </Text>
        {foreign ? (
          <Text className="text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
            {formatMoney(row.amount, baseCurrency, { parens: false })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function Tag({ label }: { label: string }) {
  return (
    <View className="rounded bg-surface-3 px-1.5 py-0.5">
      <Text className="text-xs font-medium text-muted">{label}</Text>
    </View>
  );
}

/** Round floating "+" button. */
export function Fab({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Add transaction"
      className="absolute bottom-6 right-5 h-14 w-14 items-center justify-center rounded-full bg-brand shadow-lg"
      style={{ elevation: 6 }}
    >
      <Ionicons name="add" size={30} color={colors.onBrand} />
    </Pressable>
  );
}

export function SubTabs<V extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <View className="flex-row border-b border-line bg-surface" accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <Pressable key={t.value} onPress={() => onChange(t.value)} className="min-h-[44px] flex-1 items-center justify-center pt-1" accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text className={`text-sm ${on ? 'font-semibold text-ink' : 'text-muted'}`}>{t.label}</Text>
            <View className={`mt-1.5 h-0.5 w-10 rounded-full ${on ? 'bg-brand' : ''}`} />
          </Pressable>
        );
      })}
    </View>
  );
}

const SCOPE_FILTERS: { value: ScopeFilter; label: string; sub: string; icon: 'people-outline' | 'home-outline' | 'person-outline' }[] = [
  { value: 'all', label: 'All', sub: 'Everything', icon: 'people-outline' },
  { value: 'household', label: 'Household', sub: 'Only expenses marked Household', icon: 'home-outline' },
  { value: 'personal', label: 'Personal', sub: 'Only expenses marked Personal', icon: 'person-outline' },
];

/**
 * All / Household / Personal, as one chip on the period row (filled while a filter is on) that opens the three
 * choices. Household and Personal show only those expenses.
 */
export function ScopeChip({ value, onChange }: { value: ScopeFilter; onChange: (s: ScopeFilter) => void }) {
  const [open, setOpen] = useState(false);
  const current = SCOPE_FILTERS.find((f) => f.value === value) ?? SCOPE_FILTERS[0];
  return (
    <>
      <Chip
        label={current.label}
        icon={current.icon}
        on={value !== 'all'}
        menu
        onPress={() => setOpen(true)}
        accessibilityLabel={`Show: ${current.label}`}
      />
      <ChoiceSheet
        visible={open}
        title="Show"
        value={value}
        options={SCOPE_FILTERS.map((f) => ({ value: f.value, label: f.label, sub: f.sub }))}
        onClose={() => setOpen(false)}
        onPick={(s) => {
          onChange(s);
          setOpen(false);
        }}
      />
    </>
  );
}
