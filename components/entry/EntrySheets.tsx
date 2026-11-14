import React from 'react';
import type { UseFormSetValue } from 'react-hook-form';
import type { EntryValues } from '../../domain/entryValues';
import { toDecimalString, parseMoney } from '../../domain/money';
import { FREQ_LABELS, FREQS } from '../../domain/recurrence';
import { pickedAccountId } from '../../db/moneyAccounts';
import { useDb } from '../../hooks/useLedger';
import { AccountSheet } from '../sheets/AccountSheet';
import { CategorySheet } from '../sheets/CategorySheet';
import { ChoiceSheet } from '../sheets/ChoiceSheet';
import { PersonSheet, SplitSheet } from '../sheets/PeopleSheets';

export type EntrySheet = 'category' | 'account' | 'from' | 'to' | 'repeat' | 'installments' | 'split' | 'person' | null;

/** Every sheet the entry form opens; `sheet` says which one is up. Each writes its choice into the form. */
export function EntrySheets({
  sheet,
  onClose,
  v,
  setValue,
  amountCurrency,
  hasAmount,
  onCategoryPicked,
  purpose,
}: {
  sheet: EntrySheet;
  onClose: () => void;
  v: EntryValues;
  setValue: UseFormSetValue<EntryValues>;
  amountCurrency: string;
  /** An amount is typed already (a picked friend's balance only fills an empty one). */
  hasAmount: boolean;
  /** After a category: the form opens the keypad if there is no amount yet. */
  onCategoryPicked: () => void;
  purpose?: 'repeat';
}) {
  const db = useDb();
  const incomeKind = v.mode === 'receipt' ? v.incomeKind ?? 'income' : 'income';
  const splits = v.mode === 'payment' ? v.splits ?? [] : [];
  return (
    <>
      <CategorySheet
        visible={sheet === 'category'}
        type={v.mode === 'receipt' && incomeKind !== 'refund' ? 'income' : 'expense'}
        onClose={onClose}
        onPick={(id) => {
          setValue('lines.0.accountId', id);
          onClose();
          onCategoryPicked();
        }}
      />
      <SplitSheet
        visible={sheet === 'split'}
        total={parseMoney(v.lines?.[0]?.amount || '0', amountCurrency) ?? 0}
        currency={amountCurrency}
        splits={splits}
        onClose={onClose}
        onChange={(next) => setValue('splits', next)}
      />
      <PersonSheet
        visible={sheet === 'person'}
        onClose={onClose}
        onPick={(p) => {
          setValue('fromId', p.id);
          // Default to what they owe you.
          if (p.balance > 0 && !hasAmount) setValue('lines.0.amount', toDecimalString(p.balance, p.currency));
          onClose();
        }}
      />
      <AccountSheet
        visible={sheet === 'account' || sheet === 'from' || sheet === 'to'}
        title={sheet === 'from' ? 'From' : sheet === 'to' ? 'To' : 'Account'}
        exclude={sheet === 'to' ? v.fromId : sheet === 'from' ? v.toId : null}
        onClose={onClose}
        onPick={(picked) => {
          // A debit card posts to its bank account (see pickedAccountId).
          const id = pickedAccountId(db, picked);
          if (sheet === 'account') setValue('moneyAccountId', id);
          if (sheet === 'from') setValue('fromId', id);
          if (sheet === 'to') setValue('toId', id);
          onClose();
        }}
      />
      <ChoiceSheet
        visible={sheet === 'repeat'}
        title="Repeat"
        value={v.repeat}
        options={[...(purpose === 'repeat' ? [] : [{ value: 'off', label: 'Off' }]), ...FREQS.map((f) => ({ value: f, label: FREQ_LABELS[f] }))]}
        onClose={onClose}
        onPick={(f) => {
          setValue('repeat', f as EntryValues['repeat']);
          onClose();
        }}
      />
      <ChoiceSheet
        visible={sheet === 'installments'}
        title="Instalments"
        value={v.installments}
        options={[1, 2, 3, 4, 5, 6, 9, 10, 12, 18, 24, 36].map((n) => ({
          value: n,
          label: n === 1 ? 'One-time payment' : `${n} months`,
          sub: n > 1 ? 'Split into equal monthly expenses on this credit card' : undefined,
        }))}
        onClose={onClose}
        onPick={(n) => {
          setValue('installments', n);
          onClose();
        }}
      />
    </>
  );
}
