import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { bankBrand, investmentBrand, SG_INVESTMENTS } from '../../domain/banks';
import { CURRENCIES, toDecimalString } from '../../domain/money';
import { parseOpening } from '../../domain/accountForm';
import { getAccount } from '../../db/accounts';
import { createBank, getBank } from '../../db/banks';
import type { Db } from '../../db/client';
import {
  createMoneyAccount,
  getInitialBalance,
  hideBlocker,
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
import { ACCOUNT_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS, type AccountGroup } from '../../domain/accountGroups';
import { today } from '../../domain/dates';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { DangerButton, FooterBar, PrimaryButton, SectionLabel, Toggle } from '../../components/ui';
import {
  AccountPick,
  accountSchema,
  BalanceFields,
  BankAccountFields,
  CardFields,
  Field,
  InvestmentFields,
  type AccountValues,
  type CurrencyRow,
} from '../../components/accounts/AccountFields';
import { colors } from '../../components/ui/theme';
import { BankSheet, BrandSheet } from '../../components/sheets/BankSheets';
import { ChoiceSheet } from '../../components/sheets/ChoiceSheet';
import { BankLogo } from '../../components/accounts/AccountIcon';
import { PromptModal } from '../../components/sheets/PromptModal';

/** The bank chosen for a bank account: one already in the books, or one to create on save. */
type BankChoice = { id: number | null; name: string; logo: string | null };

/**
 * Params: id (edit), grp (preselected group for a new account), bankId (new bank account under that bank),
 * linkTo (bank account a new card or loan belongs to).
 */
export default function EditAccount() {
  const params = useLocalSearchParams<{ id?: string; grp?: string; bankId?: string; linkTo?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const { baseCurrency } = useSettings();
  const existing = useMemo(() => (params.id ? getAccount(db, Number(params.id)) : null), [db, params.id]);
  const used = useMemo(() => !!existing && isAccountUsed(db, existing.id), [db, existing]);
  // A used account is only hidden at zero (removeMoneyAccount refuses otherwise): say so before asking.
  const hideBlock = useLedgerQuery((d) => (existing && used ? hideBlocker(d, existing.id) : null), [existing, used]);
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

  const { control, handleSubmit, setValue, getValues } = useForm<AccountValues>({
    resolver: zodResolver(accountSchema),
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
  const v = useWatch({ control }) as AccountValues;
  const group = groupInfo(v.grp);
  const isBank = isBankGroup(v.grp);
  const isCard = groupInfo(v.grp).hasStatement;
  const isDebit = groupInfo(v.grp).mirrorsBank;
  const needsBank = BANK_LINKED_GROUPS.includes(v.grp);
  const isInvestment = groupInfo(v.grp).hasMaturity;
  const mayLinkBank = OPTIONAL_BANK_GROUPS.includes(v.grp);
  const linked = payFrom.find((a) => a.id === v.paymentAccountId);
  // An existing account keeps its kind: a bank account (with currencies) or a single-currency account.
  const groupChoices = existing ? ACCOUNT_GROUPS.filter((g) => isBankGroup(g.key) === bankAccountEdit) : ACCOUNT_GROUPS;

  const bankIdFor = (d: Db): number => (bank!.id != null ? bank!.id : createBank(d, { name: bank!.name, logo: bank!.logo }));

  const submit = handleSubmit((vals) => {
    if (isBankGroup(vals.grp)) return saveBankAccount(vals);
    const debit = groupInfo(vals.grp).mirrorsBank;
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
    const opening = debit ? ({ ok: true, amount: 0, rate: undefined } as const) : parseOpening(vals.initial, vals.rate, currency, baseCurrency);
    if (!opening.ok) return Alert.alert(opening.title, opening.message);
    const { amount, rate } = opening;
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

  const saveBankAccount = (vals: AccountValues) => {
    if (!bank) return Alert.alert('Bank', 'Choose the bank this account is with.');
    if (currencies.length === 0) return Alert.alert('Currencies', 'Add at least one currency.');
    const list: CurrencyInput[] = [];
    for (const c of currencies) {
      const opening = parseOpening(c.initial, c.rate, c.currency, baseCurrency);
      if (!opening.ok) return Alert.alert(opening.title, opening.message);
      list.push({ currency: c.currency, initial: opening.amount, rate: opening.rate });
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

  const remove = () => {
    if (hideBlock) {
      Alert.alert("Can't hide this account yet", hideBlock);
      return;
    }
    Alert.alert(
      used ? 'Hide account?' : 'Delete account?',
      used ? 'It has transactions, so it will be hidden but kept in your history and totals for past periods.' : 'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: used ? 'Hide' : 'Delete',
          style: 'destructive',
          onPress: () => {
            if (mutate((d) => removeMoneyAccount(d, existing!.id), used ? "Can't hide this account yet" : 'Could not delete')) router.dismissTo('/accounts');
          },
        },
      ]
    );
  };

  const setCurrencyRow = (i: number, patch: Partial<CurrencyRow>) => setCurrencies((cur) => cur.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  return (
    <View className="flex-1 bg-surface">
      <Stack.Screen options={{ title: existing ? 'Edit account' : 'Add account' }} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: 32 }}>
        <AccountPick label="Group" value={`${group.icon} ${group.label}`} onPress={() => setSheet('group')} />
        {isBank ? (
          <AccountPick label="Bank" value={bank?.name} leading={bank ? <BankLogo logo={bank.logo} size={24} /> : null} onPress={() => setSheet('bank')} />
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
                placeholderTextColor={fieldState.error ? colors.expense : colors.faint}
                className="flex-1 text-right text-base text-ink"
              />
            )}
          />
        </Field>
        {isInvestment ? (
          <AccountPick
            label="Platform"
            value={investmentBrand(v.brand)?.name}
            placeholder="None"
            leading={v.brand ? <BankLogo logo={v.brand} size={24} /> : null}
            onPress={() => setSheet('platform')}
          />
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
          <BankAccountFields
            currencies={currencies}
            baseCurrency={baseCurrency}
            onChange={setCurrencyRow}
            onRemove={(i) => setCurrencies((cur) => cur.filter((_, k) => k !== i))}
            onAdd={() => setSheet('addCurrency')}
          />
        ) : isDebit ? (
          <Text className="px-4 pt-3 text-xs text-muted">A debit card has no balance of its own: it shows its bank account's balance, and spending with it comes out of that account.</Text>
        ) : (
          <BalanceFields
            control={control}
            currency={v.currency}
            baseCurrency={baseCurrency}
            balanceLabel={
              group.type === 'liability'
                ? 'Amount owed'
                : isInvestment
                  ? 'Initial balance / Principal amount'
                  : groupInfo(v.grp).isPerson
                    ? 'Already owes you (− if you owe)'
                    : 'Initial balance'
            }
            onCurrency={() => (used ? Alert.alert('Currency', "Currency can't change once the account has transactions.") : setSheet('currency'))}
          />
        )}

        {isCard ? <CardFields control={control} /> : null}
        {needsBank ? (
          <>
            {isCard ? null : <SectionLabel>{isDebit ? 'Debit card' : 'Loan'}</SectionLabel>}
            <AccountPick label="Bank account" value={linked ? bankAccountLabel(linked.name, linked.bank_id, db) : null} onPress={() => setSheet('payfrom')} />
          </>
        ) : null}
        {isInvestment ? (
          <InvestmentFields
            bankLabel={linked ? bankAccountLabel(linked.name, linked.bank_id, db) : null}
            onPickBank={() => setSheet('payfrom')}
            maturityDate={v.maturityDate}
            onMaturity={(iso) => setValue('maturityDate', iso)}
          />
        ) : null}

        <Field label="Include in totals">
          <Controller control={control} name="includeInTotals" render={({ field }) => <Toggle value={field.value} onValueChange={field.onChange} label="Include in totals" />} />
        </Field>
        <View className="border-b border-hairline px-4 py-3">
          <Controller
            control={control}
            name="notes"
            render={({ field }) => (
              <TextInput value={field.value} onChangeText={field.onChange} placeholder="Description" placeholderTextColor={colors.faint} multiline className="min-h-[48px] text-base text-ink" />
            )}
          />
        </View>
        <Text className="px-4 pt-3 text-xs text-muted">
          {group.type === 'liability'
            ? 'Credit cards, overdrafts and loans hold money you owe. Enter what you owed before your first transaction here.'
            : 'Enter what the account held before your first transaction here. It counts towards your balance, not your income.'}
        </Text>

        {existing ? (
          <DangerButton label={used ? 'Hide account' : 'Delete account'} onPress={remove} className="mx-4 mt-6" />
        ) : null}
      </ScrollView>
      <FooterBar>
        <PrimaryButton label="Save" onPress={() => void submit()} />
      </FooterBar>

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
