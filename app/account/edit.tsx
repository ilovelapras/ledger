import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CURRENCIES, parseMoney, parseRate, toDecimalString } from '../../domain/money';
import { getAccount } from '../../db/accounts';
import {
  createMoneyAccount,
  getInitialBalance,
  isAccountUsed,
  listMoneyAccounts,
  removeMoneyAccount,
  setInitialBalance,
  updateMoneyAccount,
} from '../../db/moneyAccounts';
import { ACCOUNT_GROUPS, BANK_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS, type AccountGroup } from '../../db/seed';
import { displayDate, fromISO, toISO } from '../../domain/dates';
import { useDb, useMutation, useSettings } from '../../hooks/useLedger';
import { ChoiceSheet } from '../../components/mm/Sheets';
import { PickerField } from '../../components/mm/PickerField';
import { MM } from '../../components/mm/theme';

const day = z
  .string()
  .regex(/^(|[1-9]|[12]\d|3[01])$/, 'Enter a day from 1 to 31');

const schema = z.object({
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
  notes: z.string().max(500),
});
type Values = z.infer<typeof schema>;

export default function EditAccount() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const insets = useSafeAreaInsets();
  const { baseCurrency } = useSettings();
  const existing = useMemo(() => (id ? getAccount(db, Number(id)) : null), [db, id]);
  const used = useMemo(() => !!existing && isAccountUsed(db, existing.id), [db, existing]);
  const init = useMemo(() => (existing ? getInitialBalance(db, existing.id) : { amount: 0, rate: null }), [db, existing]);
  const payFrom = useMemo(() => listMoneyAccounts(db).filter((a) => BANK_GROUPS.includes(a.grp ?? '')), [db]);
  const [sheet, setSheet] = useState<'group' | 'currency' | 'payfrom' | null>(null);

  const { control, handleSubmit, setValue } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      grp: existing?.grp ?? 'accounts',
      name: existing?.name ?? '',
      icon: existing?.icon ?? '',
      currency: existing?.currency ?? baseCurrency,
      initial: init.amount ? toDecimalString(init.amount, existing?.currency ?? baseCurrency) : '',
      rate: init.rate && init.rate !== '1' ? init.rate : '',
      includeInTotals: existing ? !!existing.include_in_totals : true,
      statementDay: existing?.statement_day ? String(existing.statement_day) : '',
      paymentDay: existing?.payment_day ? String(existing.payment_day) : '',
      paymentAccountId: existing?.payment_account_id ?? null,
      maturityDate: existing?.maturity_date ?? '',
      notes: existing?.notes ?? '',
    },
  });
  const v = useWatch({ control }) as Values;
  const group = groupInfo(v.grp);
  const isCard = v.grp === 'card';
  const isDebit = v.grp === 'debit_card';
  const needsBank = BANK_LINKED_GROUPS.includes(v.grp);
  const isInvestment = v.grp === 'investments';
  const mayLinkBank = OPTIONAL_BANK_GROUPS.includes(v.grp);
  const foreign = v.currency !== baseCurrency;

  const submit = handleSubmit((vals) => {
    const debit = vals.grp === 'debit_card';
    const bank = payFrom.find((a) => a.id === vals.paymentAccountId);
    if (BANK_LINKED_GROUPS.includes(vals.grp) && !bank)
      return Alert.alert(
        'Bank account',
        payFrom.length
          ? `Choose the bank account this ${debit ? 'debit' : 'credit'} card belongs to.`
          : `Add a bank account first (group Personal Account, Joint Account or Savings), then link this ${debit ? 'debit' : 'credit'} card to it.`
      );
    // A debit card has no balance of its own: it mirrors its bank account and uses its currency.
    const currency = debit && bank ? bank.currency : vals.currency;
    const amount = !debit && vals.initial.trim() ? parseMoney(vals.initial, currency) : 0;
    if (amount == null) return Alert.alert('Initial balance', `Not a valid ${currency} amount.`);
    const rate = !debit && currency !== baseCurrency ? parseRate(vals.rate) ?? undefined : undefined;
    if (!debit && currency !== baseCurrency && amount !== 0 && !rate) return Alert.alert('Exchange rate', `Enter how many ${baseCurrency} one ${currency} is worth.`);
    const input = {
      name: vals.name,
      grp: vals.grp as AccountGroup,
      currency,
      icon: vals.icon.trim() || null,
      notes: vals.notes,
      includeInTotals: vals.includeInTotals,
      statementDay: vals.statementDay ? Number(vals.statementDay) : null,
      paymentDay: vals.paymentDay ? Number(vals.paymentDay) : null,
      paymentAccountId: vals.paymentAccountId,
      maturityDate: vals.maturityDate || null,
    };
    const ok = mutate((d) => {
      const accId = existing ? (updateMoneyAccount(d, existing.id, input), existing.id) : createMoneyAccount(d, input);
      setInitialBalance(d, accId, amount, rate);
      return true;
    });
    if (ok) router.back();
  });

  const remove = () =>
    Alert.alert(
      used ? 'Hide account?' : 'Delete account?',
      used ? 'It has transactions, so it will be hidden but kept in your history and totals for past periods.' : 'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: used ? 'Hide' : 'Delete',
          style: 'destructive',
          onPress: () => {
            if (mutate((d) => removeMoneyAccount(d, existing!.id))) router.dismissTo('/accounts');
          },
        },
      ]
    );

  return (
    <View className="flex-1 bg-white">
      <Stack.Screen options={{ title: existing ? 'Edit account' : 'Add account' }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 32 }}>
        <Pick label="Group" value={`${group.icon} ${group.label}`} onPress={() => setSheet('group')} />
        <Field label="Name">
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <TextInput
                value={field.value}
                onChangeText={field.onChange}
                placeholder={fieldState.error?.message ?? 'e.g. DBS Multiplier'}
                placeholderTextColor={fieldState.error ? MM.expense : '#9ca3af'}
                className="flex-1 text-right text-base text-gray-900"
              />
            )}
          />
        </Field>
        <Field label="Icon">
          <Controller
            control={control}
            name="icon"
            render={({ field }) => (
              <TextInput
                value={field.value}
                onChangeText={field.onChange}
                placeholder={group.icon}
                className="flex-1 text-right text-xl"
                maxLength={8}
              />
            )}
          />
        </Field>
        {isDebit ? (
          <Text className="px-4 pt-3 text-xs text-gray-500">A debit card has no balance of its own: it shows its bank account's balance, and spending with it comes out of that account.</Text>
        ) : (
          <>
            <Pick
              label="Currency"
              value={v.currency}
              onPress={() => (used ? Alert.alert('Currency', "Currency can't change once the account has transactions.") : setSheet('currency'))}
            />
            <Field label={group.type === 'liability' ? 'Amount owed' : 'Initial balance'}>
              <Controller
                control={control}
                name="initial"
                render={({ field, fieldState }) => (
                  <TextInput
                    value={field.value}
                    onChangeText={field.onChange}
                    placeholder={fieldState.error?.message ?? '0.00'}
                    placeholderTextColor={fieldState.error ? MM.expense : '#9ca3af'}
                    keyboardType="numbers-and-punctuation"
                    className="flex-1 text-right text-base text-gray-900"
                  />
                )}
              />
              <Text className="ml-2 text-sm text-gray-500">{v.currency}</Text>
            </Field>
            {foreign ? (
              <Field label="Rate">
                <Text className="mr-2 text-xs text-gray-500">{`1 ${v.currency} = ? ${baseCurrency}`}</Text>
                <Controller
                  control={control}
                  name="rate"
                  render={({ field }) => (
                    <TextInput value={field.value} onChangeText={field.onChange} keyboardType="decimal-pad" placeholder="1.35" className="w-24 text-right text-base text-gray-900" />
                  )}
                />
              </Field>
            ) : null}
          </>
        )}

        {isCard ? (
          <>
            <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">Credit card</Text>
            <DayField control={control} name="statementDay" label="Statement day" />
            <DayField control={control} name="paymentDay" label="Payment due day" />
          </>
        ) : null}
        {needsBank ? (
          <>
            {isCard ? null : <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">Debit card</Text>}
            <Pick
              label="Bank account"
              value={payFrom.find((a) => a.id === v.paymentAccountId)?.name ?? 'Choose'}
              onPress={() => setSheet('payfrom')}
            />
          </>
        ) : null}
        {isInvestment ? (
          <>
            <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">Investment (optional)</Text>
            <Pick
              label="Bank account"
              value={payFrom.find((a) => a.id === v.paymentAccountId)?.name ?? 'None'}
              onPress={() => setSheet('payfrom')}
            />
            <Field label="Maturity date">
              {v.maturityDate || Platform.OS === 'android' ? (
                <PickerField
                  mode="date"
                  value={v.maturityDate ? fromISO(v.maturityDate) : new Date()}
                  label={v.maturityDate ? displayDate(v.maturityDate) : 'Set date'}
                  onChange={(d) => setValue('maturityDate', toISO(d))}
                />
              ) : (
                // iOS and web pickers always show a date, so an empty one would look set: start from today on tap.
                <Pressable onPress={() => setValue('maturityDate', toISO(new Date()))} hitSlop={6}>
                  <Text className="text-base text-gray-900">Set date</Text>
                </Pressable>
              )}
              {v.maturityDate ? (
                <Pressable onPress={() => setValue('maturityDate', '')} hitSlop={8} className="ml-3" accessibilityLabel="Clear maturity date">
                  <Ionicons name="close-circle" size={18} color="#9ca3af" />
                </Pressable>
              ) : null}
            </Field>
          </>
        ) : null}

        <Field label="Include in totals">
          <Controller control={control} name="includeInTotals" render={({ field }) => <Switch value={field.value} onValueChange={field.onChange} />} />
        </Field>
        <View className="border-b border-gray-100 px-4 py-3">
          <Controller
            control={control}
            name="notes"
            render={({ field }) => (
              <TextInput value={field.value} onChangeText={field.onChange} placeholder="Description" placeholderTextColor="#9ca3af" multiline className="min-h-[48px] text-base text-gray-900" />
            )}
          />
        </View>
        <Text className="px-4 pt-3 text-xs text-gray-500">
          {group.type === 'liability'
            ? 'Credit cards, overdrafts and loans hold money you owe. Enter what you owed before your first transaction here.'
            : 'Enter what the account held before your first transaction here. It counts towards your balance, not your income.'}
        </Text>

        {existing ? (
          <Pressable onPress={remove} className="mx-4 mt-6 items-center rounded-lg border py-3" style={{ borderColor: MM.expense }}>
            <Text className="text-base font-medium" style={{ color: MM.expense }}>
              {used ? 'Hide account' : 'Delete account'}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View className="border-t border-gray-200 px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
        <Pressable onPress={submit} className="h-12 items-center justify-center rounded-lg" style={{ backgroundColor: MM.accent }}>
          <Text className="text-base font-semibold text-white">Save</Text>
        </Pressable>
      </View>

      <ChoiceSheet
        visible={sheet === 'group'}
        title="Group"
        value={v.grp}
        options={ACCOUNT_GROUPS.map((g) => ({
          value: g.key,
          label: `${g.icon}  ${g.label}`,
          sub: g.type === 'liability' ? 'Money you owe' : undefined,
        }))}
        onClose={() => setSheet(null)}
        onPick={(g) => {
          if (used && groupInfo(g).type !== groupInfo(v.grp).type) {
            Alert.alert('Group', "This account has transactions, so it can't switch between money you have and money you owe.");
          } else setValue('grp', g);
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'currency'}
        title="Currency"
        value={v.currency}
        options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
        onClose={() => setSheet(null)}
        onPick={(c) => {
          setValue('currency', c);
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'payfrom'}
        title="Bank account"
        value={v.paymentAccountId ?? -1}
        options={[
          // Cards must have a bank; for an investment it's optional.
          ...(mayLinkBank ? [{ value: -1, label: 'None' }] : []),
          ...payFrom.map((a) => ({ value: a.id, label: a.name, sub: a.currency })),
        ]}
        onClose={() => setSheet(null)}
        onPick={(idv) => {
          setValue('paymentAccountId', idv === -1 ? null : idv);
          setSheet(null);
        }}
      />
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="min-h-[52px] flex-row items-center border-b border-gray-100 px-4">
      <Text className="w-36 text-sm text-gray-500">{label}</Text>
      <View className="flex-1 flex-row items-center justify-end">{children}</View>
    </View>
  );
}

function Pick({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="active:bg-gray-50">
      <Field label={label}>
        <Text className="text-base text-gray-900">{value}</Text>
        <Ionicons name="chevron-forward" size={16} color="#9ca3af" style={{ marginLeft: 6 }} />
      </Field>
    </Pressable>
  );
}

function DayField({ control, name, label }: { control: ReturnType<typeof useForm<Values>>['control']; name: 'statementDay' | 'paymentDay'; label: string }) {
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
            placeholderTextColor={fieldState.error ? MM.expense : '#9ca3af'}
            className="w-16 text-right text-base text-gray-900"
          />
        )}
      />
      <Text className="ml-2 text-sm text-gray-500">of the month</Text>
    </Field>
  );
}
