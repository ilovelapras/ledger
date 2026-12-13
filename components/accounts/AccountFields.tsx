// The Add / Edit account form's values and its groups of fields (app/account/edit.tsx holds the form and saves it).

import React from 'react';
import type { ComponentProps } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Controller, type Control } from 'react-hook-form';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { displayDate, fromISO, toISO } from '../../domain/dates';
import { FormRow, PickerField, PickRow, SectionLabel } from '../ui';
import { colors } from '../ui/theme';

const day = z
  .string()
  .regex(/^(|[1-9]|[12]\d|3[01])$/, 'Enter a day from 1 to 31');

export const accountSchema = z.object({
  grp: z.string(),
  name: z.string().trim().min(1, 'Enter a name').max(60),
  icon: z.string().max(8),
  currency: z.string().length(3),
  initial: z.string().refine((s) => s.trim() === '' || /^-?[\d,]*\.?\d*$/.test(s.trim()), 'Enter a number'),
  rate: z.string(),
  includeInTotals: z.boolean(),
  statementDay: day,
  paymentDay: day,
  paymentAccountId: z.number().nullable(),
  maturityDate: z.string(),
  brand: z.string(),
  notes: z.string().max(500),
});
export type AccountValues = z.infer<typeof accountSchema>;

/** One currency of a bank account as typed: initial balance and rate as text. */
export interface CurrencyRow {
  currency: string;
  initial: string;
  rate: string;
}

/** A form row with the wider label this form needs ("Include in totals", "Initial balance / Principal amount"). */
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <FormRow label={label} labelClassName="w-36">
      {children}
    </FormRow>
  );
}

/** A row that opens a sheet, with this form's wider label. */
export function AccountPick(props: Omit<ComponentProps<typeof PickRow>, 'labelClassName'>) {
  return <PickRow {...props} labelClassName="w-36" />;
}

/** A bank account's currencies, each with its initial balance (and its rate unless it is the main currency). */
export function BankAccountFields({
  currencies,
  baseCurrency,
  onChange,
  onRemove,
  onAdd,
}: {
  currencies: CurrencyRow[];
  baseCurrency: string;
  onChange: (i: number, patch: Partial<CurrencyRow>) => void;
  onRemove: (i: number) => void;
  onAdd: () => void;
}) {
  return (
    <>
      <SectionLabel>Currencies · initial balance</SectionLabel>
      {currencies.map((c, i) => (
        <View key={c.currency} className="border-b border-hairline">
          <View className="min-h-[52px] flex-row items-center px-4">
            <Text className="w-14 text-base font-semibold text-ink">{c.currency}</Text>
            <TextInput
              value={c.initial}
              onChangeText={(t) => onChange(i, { initial: t })}
              placeholder="0.00"
              placeholderTextColor={colors.faint}
              keyboardType="numbers-and-punctuation"
              className="flex-1 text-right text-base text-ink"
              accessibilityLabel={`${c.currency} initial balance`}
            />
            <Pressable
              onPress={() => onRemove(i)}
              disabled={currencies.length === 1}
              hitSlop={8}
              className="ml-3"
              style={{ opacity: currencies.length === 1 ? 0.3 : 1 }}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${c.currency}`}
            >
              <Ionicons name="remove-circle-outline" size={22} color={colors.danger} />
            </Pressable>
          </View>
          {c.currency !== baseCurrency ? (
            <View className="-mt-2 flex-row items-center justify-end px-4 pb-2">
              <Text className="mr-2 text-xs text-muted">{`1 ${c.currency} = ? ${baseCurrency}`}</Text>
              <TextInput
                value={c.rate}
                onChangeText={(t) => onChange(i, { rate: t })}
                keyboardType="decimal-pad"
                placeholder="1.35"
                placeholderTextColor={colors.faint}
                className="w-24 text-right text-base text-ink"
                accessibilityLabel={`${c.currency} rate`}
              />
              <View style={{ width: 34 }} />
            </View>
          ) : null}
        </View>
      ))}
      <Pressable onPress={onAdd} accessibilityRole="button" className="min-h-[44px] flex-row items-center px-4 py-3 active:bg-surface-2">
        <Ionicons name="add-circle-outline" size={20} color={colors.brandText} />
        <Text className="ml-2 text-base" style={{ color: colors.brandText }}>
          Add currency
        </Text>
      </Pressable>
      {currencies.length > 1 ? (
        <Text className="px-4 text-xs text-muted">{`${currencies[0].currency} is the main currency (cards linked to this account use it by default).`}</Text>
      ) : null}
    </>
  );
}

/** For an account in one currency: its currency, what it held (or owed) to start with, and the rate if foreign. */
export function BalanceFields({
  control,
  currency,
  baseCurrency,
  balanceLabel,
  onCurrency,
}: {
  control: Control<AccountValues>;
  currency: string;
  baseCurrency: string;
  balanceLabel: string;
  onCurrency: () => void;
}) {
  return (
    <>
      <AccountPick label="Currency" value={currency} onPress={onCurrency} />
      <Field label={balanceLabel}>
        <Controller
          control={control}
          name="initial"
          render={({ field, fieldState }) => (
            <TextInput
              value={field.value}
              onChangeText={field.onChange}
              placeholder={fieldState.error?.message ?? '0.00'}
              placeholderTextColor={fieldState.error ? colors.expense : colors.faint}
              keyboardType="numbers-and-punctuation"
              className="flex-1 text-right text-base text-ink"
              accessibilityLabel={balanceLabel}
            />
          )}
        />
        <Text className="ml-2 text-sm text-muted">{currency}</Text>
      </Field>
      {currency !== baseCurrency ? (
        <Field label="Rate">
          <Text className="mr-2 text-xs text-muted">{`1 ${currency} = ? ${baseCurrency}`}</Text>
          <Controller
            control={control}
            name="rate"
            render={({ field }) => (
              <TextInput value={field.value} onChangeText={field.onChange} keyboardType="decimal-pad" placeholder="1.35" className="w-24 text-right text-base text-ink" />
            )}
          />
        </Field>
      ) : null}
    </>
  );
}

/** A credit card's statement day and payment due day. */
export function CardFields({ control }: { control: Control<AccountValues> }) {
  return (
    <>
      <SectionLabel>Credit card</SectionLabel>
      <DayField control={control} name="statementDay" label="Statement day" />
      <DayField control={control} name="paymentDay" label="Payment due day" />
    </>
  );
}

/** An investment's optional bank account and maturity date. */
export function InvestmentFields({
  bankLabel,
  onPickBank,
  maturityDate,
  onMaturity,
}: {
  bankLabel: string | null;
  onPickBank: () => void;
  maturityDate: string;
  onMaturity: (iso: string) => void;
}) {
  return (
    <>
      <SectionLabel>Investment (optional)</SectionLabel>
      <AccountPick label="Bank account" value={bankLabel} placeholder="None" onPress={onPickBank} />
      <Field label="Maturity date">
        {maturityDate || Platform.OS === 'android' ? (
          <PickerField
            mode="date"
            value={maturityDate ? fromISO(maturityDate) : new Date()}
            label={maturityDate ? displayDate(maturityDate) : 'Set date'}
            onChange={(d) => onMaturity(toISO(d))}
          />
        ) : (
          // iOS and web pickers always show a date, so an empty one would look set: start from today on tap.
          <Pressable onPress={() => onMaturity(toISO(new Date()))} hitSlop={6} accessibilityRole="button">
            <Text className="text-base text-ink">Set date</Text>
          </Pressable>
        )}
        {maturityDate ? (
          <Pressable onPress={() => onMaturity('')} hitSlop={8} className="ml-3" accessibilityRole="button" accessibilityLabel="Clear maturity date">
            <Ionicons name="close-circle" size={18} color={colors.faint} />
          </Pressable>
        ) : null}
      </Field>
    </>
  );
}

function DayField({ control, name, label }: { control: Control<AccountValues>; name: 'statementDay' | 'paymentDay'; label: string }) {
  return (
    <Field label={label}>
      <Controller
        control={control}
        name={name}
        render={({ field, fieldState }) => (
          <TextInput
            value={field.value}
            onChangeText={field.onChange}
            keyboardType="number-pad"
            maxLength={2}
            placeholder={fieldState.error ? '1–31' : '—'}
            placeholderTextColor={fieldState.error ? colors.expense : colors.faint}
            className="w-16 text-right text-base text-ink"
            accessibilityLabel={label}
          />
        )}
      />
      <Text className="ml-2 text-sm text-muted">of the month</Text>
    </Field>
  );
}
