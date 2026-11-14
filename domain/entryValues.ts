// The entry form's values (Income / Expense / Transfer screen) and the rules for starting, switching and clearing
// them. The form itself is components/mm/EntryForm.tsx; saving is db/entryForm.ts.

import type { Freq } from './recurrence';
import type { FriendValues } from './split';
import { emptyForm, emptyLine, type FormMode, type TxFormValues } from './txForm';

export interface EntryValues extends TxFormValues, FriendValues {
  time: string;
  repeat: Freq | 'off';
  repeatEnd: string;
  installments: number;
}

/** The fields the form adds to a plain transaction, at their defaults. */
export const ENTRY_EXTRAS = { time: '', repeat: 'off' as const, repeatEnd: '', installments: 1, splits: [], incomeKind: 'income' } satisfies Partial<EntryValues> & FriendValues;

export function newEntryValues(mode: FormMode, date: string, moneyAccountId: number | null): EntryValues {
  const v = emptyForm(mode, date);
  if (mode === 'transfer') v.fromId = moneyAccountId;
  else v.moneyAccountId = moneyAccountId;
  return { ...v, ...ENTRY_EXTRAS };
}

/**
 * Income / Expense / Transfer tapped on a new entry: the category goes (it belongs to one mode), the account and
 * amount carry over in every direction (a transfer holds them as From and Sent), and instalments, splits and the
 * income kind reset.
 */
export function switchMode(cur: EntryValues, mode: FormMode): EntryValues {
  const wasTransfer = cur.mode === 'transfer';
  const toTransfer = mode === 'transfer';
  const amount = (wasTransfer ? cur.sent : cur.lines[0]?.amount) ?? '';
  const account = wasTransfer ? cur.fromId : cur.moneyAccountId;
  return {
    ...cur,
    mode,
    lines: [{ ...emptyLine(mode === 'receipt' ? 'cr' : 'dr'), amount: toTransfer ? '' : amount }],
    moneyAccountId: toTransfer ? cur.moneyAccountId : account,
    // A payback's From is a friend, not a money account: it stays as it was unless the entry becomes a transfer.
    fromId: toTransfer ? account : cur.fromId,
    sent: toTransfer ? amount : cur.sent,
    installments: 1,
    splits: [],
    incomeKind: 'income',
  };
}

/** "Continue" after saving: keep the mode, date, account and scope for the next entry; clear what was entered. */
export function resetForNext(keep: EntryValues): EntryValues {
  return {
    ...keep,
    lines: [emptyLine(keep.mode === 'receipt' ? 'cr' : 'dr')],
    sent: '',
    received: '',
    fee: '',
    description: '',
    memo: '',
    repeat: 'off',
    repeatEnd: '',
    installments: 1,
    splits: [],
  };
}
