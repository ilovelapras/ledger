import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bankBrand, investmentBrand, SG_INVESTMENTS } from '../../domain/banks';
import { CURRENCIES, parseMoney, parseRate, toDecimalString } from '../../domain/money';
import { getAccount } from '../../db/accounts';
import { createBank, getBank } from '../../db/banks';
import type { Db } from '../../db/client';
import {
  createMoneyAccount,
  getInitialBalance,
  isAccountUsed,
  isBankGroup,
  listBankAccounts,
  listCurrencyRows,
  removeMoneyAccount,
  setAccountCurrencies,
  setInitialBalance,
  updateMoneyAccount,
  type CurrencyInput,
} from '../../db/moneyAccounts';
import { ACCOUNT_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS, type AccountGroup } from '../../db/seed';
import { displayDate, fromISO, today, toISO } from '../../domain/dates';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { BankSheet, BrandSheet, ChoiceSheet } from '../../components/mm/Sheets';
import { BankLogo } from '../../components/mm/AccountIcon';
import { PickerField } from '../../components/mm/PickerField';
import { PromptModal } from '../../components/mm/PromptModal';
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
  brand: z.string(),
  notes: z.string().max(500),
});
type Values = z.infer<typeof schema>;

/** The bank chosen for a bank account: one already in the books, or one to create on save. */
type BankChoice = { id: number | null; name: string; logo: string | null };

/** One currency of a bank account as typed: initial balance and rate as text. */
interface CurrencyRow {
  currency: string;
  initial: string;
  rate: string;
}

/**
 * Params: id (edit), grp (preselected group for a new account), bankId (new bank account under that bank),
 * linkTo (bank account a new card or loan belongs to).
 */
export default function EditAccount() {
  const params = useLocalSearchParams<{ id?: string; grp?: string; bankId?: string; linkTo?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const insets = useSafeAreaInsets();
  const { baseCurrency } = useSettings();
  const existing = useMemo(() => (params.id ? getAccount(db, Number(params.id)) : null), [db, params.id]);
  const used = useMemo(() => !!existing && isAccountUsed(db, existing.id), [db, existing]);
  const init = useMemo(() => (existing ? getInitialBalance(db, existing.id) : { amount: 0, rate: null }), [db, existing]);
  const payFrom = useLedgerQuery((d) => listBankAccounts(d), []);
  const [sheet, setSheet] = useState<'group' | 'currency' | 'payfrom' | 'bank' | 'addCurrency' | 'platform' | null>(null);
  const [otherBank, setOtherBank] = useState(false);
  const bankAccountEdit = !!existing && isBankGroup(existing.grp) && !!existing.is_placeholder;

  const startGrp = existing?.grp ?? (params.grp && ACCOUNT_GROUPS.some((g) => g.key === params.grp) ? params.grp : 'accounts');
  const [bank, setBank] = useState<BankChoice | null>(() => {
    const b = existing?.bank_id != null ? getBank(db, existing.bank_id) : params.bankId ? getBank(db, Number(params.bankId)) : null;
    return b ? { id: b.id, name: b.name, logo: b.logo } : null;
  });
  const [currencies, setCurrencies] = useState<CurrencyRow[]>(() => {
    if (!bankAccountEdit) return [{ currency: baseCurrency, initial: '', rate: '' }];
    return listCurrencyRows(db, existing!.id).map((r) => {
      const ib = getInitialBalance(db, r.id);
      return { currency: r.currency, initial: ib.amount ? toDecimalString(ib.amount, r.currency) : '', rate: ib.rate && ib.rate !== '1' ? ib.rate : '' };
    });
  });

  const { control, handleSubmit, setValue, getValues } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      grp: startGrp,
      name: existing?.name ?? '',
      icon: existing?.icon ?? '',
      currency: existing?.currency ?? baseCurrency,
      initial: init.amount ? toDecimalString(init.amount, existing?.currency ?? baseCurrency) : '',
      rate: init.rate && init.rate !== '1' ? init.rate : '',
      includeInTotals: existing ? !!existing.include_in_totals : true,
      statementDay: existing?.statement_day ? String(existing.statement_day) : '',
      paymentDay: existing?.payment_day ? String(existing.payment_day) : '',
      paymentAccountId: existing ? existing.payment_account_id : params.linkTo ? Number(params.linkTo) : null,
      maturityDate: existing?.maturity_date ?? '',
      brand: existing?.brand ?? '',
      notes: existing?.notes ?? '',
    },
  });
  const v = useWatch({ control }) as Values;
  const group = groupInfo(v.grp);
  const isBank = isBankGroup(v.grp);
  const isCard = v.grp === 'card';
  const isDebit = v.grp === 'debit_card';
  const needsBank = BANK_LINKED_GROUPS.includes(v.grp);
  const isInvestment = v.grp === 'investments';
  const mayLinkBank = OPTIONAL_BANK_GROUPS.includes(v.grp);
  const foreign = v.currency !== baseCurrency;
  const linked = payFrom.find((a) => a.id === v.paymentAccountId);
  // An existing account keeps its kind: a bank account (with currencies) or a single-currency account.
  const groupChoices = existing ? ACCOUNT_GROUPS.filter((g) => isBankGroup(g.key) === bankAccountEdit) : ACCOUNT_GROUPS;

  const bankIdFor = (d: Db): number => (bank!.id != null ? bank!.id : createBank(d, { name: bank!.name, logo: bank!.logo }));

  const submit = handleSubmit((vals) => {
    if (isBankGroup(vals.grp)) return saveBankAccount(vals);
    const debit = vals.grp === 'debit_card';
    const bankAcct = payFrom.find((a) => a.id === vals.paymentAccountId);
    if (BANK_LINKED_GROUPS.includes(vals.grp) && !bankAcct) {
      const what = vals.grp === 'loan' ? 'loan' : `${debit ? 'debit' : 'credit'} card`;
      return Alert.alert(
        'Bank account',
        payFrom.length
          ? `Choose the bank account this ${what} ${vals.grp === 'loan' ? 'is with' : 'belongs to'}.`
          : `Add a bank account first (Accounts → + beside a bank), then link this ${what} to it.`
      );
    }
    // A debit card has no balance of its own: it mirrors its bank account and uses its main currency.
    const currency = debit && bankAcct ? bankAcct.currency : vals.currency;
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
      brand: vals.brand || null,
    };
    const ok = mutate((d) => {
      const accId = existing ? (updateMoneyAccount(d, existing.id, input), existing.id) : createMoneyAccount(d, input);
      setInitialBalance(d, accId, amount, rate);
      return true;
    });
    if (ok) router.back();
  });

  const saveBankAccount = (vals: Values) => {
    if (!bank) return Alert.alert('Bank', 'Choose the bank this account is with.');
    if (currencies.length === 0) return Alert.alert('Currencies', 'Add at least one currency.');
    const list: CurrencyInput[] = [];
    for (const c of currencies) {
      const amount = c.initial.trim() ? parseMoney(c.initial, c.currency) : 0;
      if (amount == null) return Alert.alert('Initial balance', `Not a valid ${c.currency} amount.`);
      const rate = c.currency !== baseCurrency ? parseRate(c.rate) ?? undefined : undefined;
      if (c.currency !== baseCurrency && amount !== 0 && !rate)
        return Alert.alert('Exchange rate', `Enter how many ${baseCurrency} one ${c.currency} is worth.`);
      list.push({ currency: c.currency, initial: amount, rate });
    }
    const ok = mutate((d) => {
      const input = {
        name: vals.name,
        grp: vals.grp as AccountGroup,
        currency: list[0].currency,
        notes: vals.notes,
        includeInTotals: vals.includeInTotals,
        bankId: bankIdFor(d),
      };
      const accId = existing ? (updateMoneyAccount(d, existing.id, input), existing.id) : createMoneyAccount(d, input);
      setAccountCurrencies(d, accId, list, today());
      return true;
    });
    if (ok) router.back();
  };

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

  const setCurrencyRow = (i: number, patch: Partial<CurrencyRow>) => setCurrencies((cur) => cur.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  return (
    <View className="flex-1 bg-white">
      <Stack.Screen options={{ title: existing ? 'Edit account' : 'Add account' }} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: 32 }}>
        <Pick label="Group" value={`${group.icon} ${group.label}`} onPress={() => setSheet('group')} />
        {isBank ? (
          <Pressable onPress={() => setSheet('bank')} className="active:bg-gray-50">
            <Field label="Bank">
              {bank ? <BankLogo logo={bank.logo} size={24} /> : null}
              <Text className={`ml-2 text-base ${bank ? 'text-gray-900' : 'text-gray-400'}`}>{bank?.name ?? 'Choose'}</Text>
              <Ionicons name="chevron-forward" size={16} color="#9ca3af" style={{ marginLeft: 6 }} />
            </Field>
          </Pressable>
        ) : null}
        <Field label="Name">
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <TextInput
                value={field.value}
                onChangeText={field.onChange}
                placeholder={fieldState.error?.message ?? (isBank ? 'e.g. Multiplier' : 'e.g. Wallet')}
                placeholderTextColor={fieldState.error ? MM.expense : '#9ca3af'}
                className="flex-1 text-right text-base text-gray-900"
              />
            )}
          />
        </Field>
        {isInvestment ? (
          <Pressable onPress={() => setSheet('platform')} className="active:bg-gray-50">
            <Field label="Platform">
              {v.brand ? <BankLogo logo={v.brand} size={24} /> : null}
              <Text className={`ml-2 text-base ${v.brand ? 'text-gray-900' : 'text-gray-400'}`}>{investmentBrand(v.brand)?.name ?? 'None'}</Text>
              <Ionicons name="chevron-forward" size={16} color="#9ca3af" style={{ marginLeft: 6 }} />
            </Field>
          </Pressable>
        ) : null}
        {isBank || (isInvestment && v.brand) ? null : (
          <Field label="Icon">
            <Controller
              control={control}
              name="icon"
              render={({ field }) => (
                <TextInput value={field.value} onChangeText={field.onChange} placeholder={group.icon} className="flex-1 text-right text-xl" maxLength={8} />
              )}
            />
          </Field>
        )}

        {isBank ? (
          <>
            <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">Currencies · initial balance</Text>
            {currencies.map((c, i) => (
              <View key={c.currency} className="border-b border-gray-100">
                <View className="min-h-[52px] flex-row items-center px-4">
                  <Text className="w-14 text-base font-semibold text-gray-900">{c.currency}</Text>
                  <TextInput
                    value={c.initial}
                    onChangeText={(t) => setCurrencyRow(i, { initial: t })}
                    placeholder="0.00"
                    placeholderTextColor="#9ca3af"
                    keyboardType="numbers-and-punctuation"
                    className="flex-1 text-right text-base text-gray-900"
                    accessibilityLabel={`${c.currency} initial balance`}
                  />
                  <Pressable
                    onPress={() => setCurrencies((cur) => cur.filter((_, k) => k !== i))}
                    disabled={currencies.length === 1}
                    hitSlop={8}
                    className="ml-3"
                    style={{ opacity: currencies.length === 1 ? 0.3 : 1 }}
                    accessibilityLabel={`Remove ${c.currency}`}
                  >
                    <Ionicons name="remove-circle-outline" size={22} color={MM.expense} />
                  </Pressable>
                </View>
                {c.currency !== baseCurrency ? (
                  <View className="-mt-2 flex-row items-center justify-end px-4 pb-2">
                    <Text className="mr-2 text-xs text-gray-500">{`1 ${c.currency} = ? ${baseCurrency}`}</Text>
                    <TextInput
                      value={c.rate}
                      onChangeText={(t) => setCurrencyRow(i, { rate: t })}
                      keyboardType="decimal-pad"
                      placeholder="1.35"
                      placeholderTextColor="#9ca3af"
                      className="w-24 text-right text-base text-gray-900"
                      accessibilityLabel={`${c.currency} rate`}
                    />
                    <View style={{ width: 34 }} />
                  </View>
                ) : null}
              </View>
            ))}
            <Pressable onPress={() => setSheet('addCurrency')} className="flex-row items-center px-4 py-3 active:bg-gray-50">
              <Ionicons name="add-circle-outline" size={20} color={MM.accent} />
              <Text className="ml-2 text-base" style={{ color: MM.accent }}>
                Add currency
              </Text>
            </Pressable>
            {currencies.length > 1 ? (
              <Text className="px-4 text-xs text-gray-500">{`${currencies[0].currency} is the main currency (cards linked to this account use it by default).`}</Text>
            ) : null}
          </>
        ) : isDebit ? (
          <Text className="px-4 pt-3 text-xs text-gray-500">A debit card has no balance of its own: it shows its bank account's balance, and spending with it comes out of that account.</Text>
        ) : (
          <>
            <Pick
              label="Currency"
              value={v.currency}
              onPress={() => (used ? Alert.alert('Currency', "Currency can't change once the account has transactions.") : setSheet('currency'))}
            />
            <Field
              label={
                group.type === 'liability'
                  ? 'Amount owed'
                  : isInvestment
                    ? 'Initial balance / Principal amount'
                    : v.grp === 'people'
                      ? 'Already owes you (− if you owe)'
                      : 'Initial balance'
              }
            >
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
            {isCard ? null : <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">{isDebit ? 'Debit card' : 'Loan'}</Text>}
            <Pick label="Bank account" value={linked ? bankAccountLabel(linked.name, linked.bank_id, db) : 'Choose'} onPress={() => setSheet('payfrom')} />
          </>
        ) : null}
        {isInvestment ? (
          <>
            <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">Investment (optional)</Text>
            <Pick label="Bank account" value={linked ? bankAccountLabel(linked.name, linked.bank_id, db) : 'None'} onPress={() => setSheet('payfrom')} />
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
      {/* Clears the Android navigation bar (3-button or gesture) and the iPhone home indicator; 20 pt when there is none. */}
      <View className="border-t border-gray-200 px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
        <Pressable onPress={() => void submit()} className="h-12 items-center justify-center rounded-lg" style={{ backgroundColor: MM.accent }}>
          <Text className="text-base font-semibold text-white">Save</Text>
        </Pressable>
      </View>

      <ChoiceSheet
        visible={sheet === 'group'}
        title="Group"
        value={v.grp}
        options={groupChoices.map((g) => ({
          value: g.key,
          label: `${g.icon}  ${g.label}`,
          sub: isBankGroup(g.key) ? 'Under a bank, in one or more currencies' : g.type === 'liability' ? 'Money you owe' : undefined,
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
        visible={sheet === 'addCurrency'}
        title="Add currency"
        value={null}
        options={CURRENCIES.filter((c) => !currencies.some((x) => x.currency === c.code)).map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
        onClose={() => setSheet(null)}
        onPick={(c) => {
          setCurrencies((cur) => [...cur, { currency: c, initial: '', rate: '' }]);
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'payfrom'}
        title="Bank account"
        value={v.paymentAccountId ?? -1}
        options={[
          // Cards and loans must have a bank; for an investment it's optional.
          ...(mayLinkBank ? [{ value: -1, label: 'None' }] : []),
          ...payFrom.map((a) => ({ value: a.id, label: bankAccountLabel(a.name, a.bank_id, db), sub: groupInfo(a.grp).label })),
        ]}
        onClose={() => setSheet(null)}
        onPick={(idv) => {
          setValue('paymentAccountId', idv === -1 ? null : idv);
          setSheet(null);
        }}
      />
      <BrandSheet
        visible={sheet === 'platform'}
        title="Investment platform"
        brands={SG_INVESTMENTS}
        value={v.brand || null}
        noneLabel="None / other"
        onClose={() => setSheet(null)}
        onPick={(key) => {
          setSheet(null);
          setValue('brand', key ?? '');
          // Name a new investment after its platform unless one was typed.
          const brand = investmentBrand(key);
          if (brand && !getValues('name').trim()) setValue('name', brand.name);
        }}
      />
      <BankSheet
        visible={sheet === 'bank'}
        value={bank?.id ?? null}
        onClose={() => setSheet(null)}
        onPick={(p) => {
          setSheet(null);
          if (p.kind === 'bank') {
            const b = getBank(db, p.id);
            if (b) setBank({ id: b.id, name: b.name, logo: b.logo });
          } else if (p.kind === 'brand') {
            setBank({ id: null, name: bankBrand(p.key)!.name, logo: p.key });
          } else setOtherBank(true);
        }}
      />
      <PromptModal
        visible={otherBank}
        title="Other bank"
        message="The name shown above its accounts."
        initial=""
        placeholder="Bank name"
        confirmLabel="OK"
        onCancel={() => setOtherBank(false)}
        onSubmit={(name) => {
          if (!name.trim()) return;
          setBank({ id: null, name: name.trim(), logo: null });
          setOtherBank(false);
        }}
      />
    </View>
  );
}

/** "DBS · Multiplier": a bank account named with its bank. */
function bankAccountLabel(name: string, bankId: number | null, db: Db): string {
  const b = bankId != null ? getBank(db, bankId) : null;
  return b ? `${b.name} · ${name}` : name;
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
        <Text numberOfLines={1} className="flex-shrink text-base text-gray-900">
          {value}
        </Text>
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
