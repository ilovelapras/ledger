// The entry form and the database: values for editing a saved transaction, and saving the form (a plain entry,
// an edit, instalments or a repeat schedule, with its photos, star and remembered account).

import { amountCurrency } from '../domain/entryCheck';
import { ENTRY_EXTRAS, type EntryValues } from '../domain/entryValues';
import { parseMoney, toDecimalString } from '../domain/money';
import { postingValues } from '../domain/split';
import { entriesToForm, formToEntries, MODE_TO_KIND, type FormContext } from '../domain/txForm';
import { addAttachment } from './attachments';
import type { Db } from './client';
import { setStarred } from './favorites';
import { buildFormContext } from './formContext';
import { createInstallments, createRepeating } from './recurrences';
import { setSetting } from './settings';
import { createTransaction, toInput, updateTransaction, type TransactionDetail } from './transactions';

/**
 * Values for editing or copying a saved transaction. Returns null when it can't be shown in the
 * simple Income/Expense/Transfer layout (journals, lines split across categories).
 * A bill split with friends (category + People lines) comes back as one amount with its splits; money in
 * against an expense category comes back as a refund.
 */
export function transactionEntryValues(tx: TransactionDetail, ctx: FormContext): EntryValues | null {
  const v = entriesToForm(
    {
      kind: tx.kind,
      date: tx.date,
      reference: tx.reference,
      description: tx.description,
      memo: tx.memo,
      payeeName: tx.payee_name ?? '',
      entries: toInput(tx).entries,
    },
    ctx
  );
  if (v.mode === 'journal') return null;
  const grp = (id: number | null) => (id != null ? ctx.accounts.get(id)?.grp : undefined);
  const extra = { ...ENTRY_EXTRAS, time: tx.time ?? '', scope: tx.scope ?? 'personal' };
  if (v.mode === 'transfer') return { ...v, ...extra };
  const [first, ...rest] = v.lines;
  const split = v.mode === 'payment' && rest.length > 0 && grp(first.accountId) !== 'people' && rest.every((l) => grp(l.accountId) === 'people');
  if (rest.length && !split) return null;
  const currency = ctx.accounts.get(v.moneyAccountId ?? -1)?.currency ?? ctx.baseCurrency;
  const total = v.lines.reduce((sum, l) => sum + (parseMoney(l.amount, currency) ?? 0), 0);
  const refund = v.mode === 'receipt' && first.accountId != null && ctx.accounts.get(first.accountId)?.type === 'expense';
  return {
    ...v,
    ...extra,
    lines: [{ ...first, amount: toDecimalString(total, currency) }],
    splits: split ? rest.map((l) => ({ personId: l.accountId!, amount: l.amount })) : [],
    incomeKind: refund ? 'refund' : 'income',
  };
}

export interface SaveEntryOptions {
  /** The transaction being edited; absent for a new entry. */
  editId?: number;
  /** Receipt photos (already copied into the app) to attach. */
  photos?: string[];
  /** Star a new entry (saved ones are starred from their own page). */
  starred?: boolean;
}

/**
 * Save the form: update the transaction being edited, or create instalments, a repeat schedule (whose first entry
 * is posted now) or a plain entry. Returns the transaction id. Throws a LedgerError when the entry is incomplete or
 * doesn't balance; run it inside one write (useMutation) so a failure leaves nothing behind.
 */
export function saveEntry(db: Db, values: EntryValues, opts: SaveEntryOptions = {}): number {
  const { editId, photos = [], starred = false } = opts;
  const ctx = buildFormContext(db);
  const posting = postingValues(values, amountCurrency(values, ctx));
  const input = {
    date: values.date,
    time: values.time || null,
    kind: MODE_TO_KIND[posting.mode],
    description: values.description,
    memo: values.memo,
    scope: values.scope,
    entries: formToEntries(posting, ctx),
  };
  let txId: number;
  if (editId) {
    updateTransaction(db, editId, input);
    txId = editId;
  } else if (values.mode === 'payment' && values.installments > 1) {
    txId = createInstallments(db, values, values.installments);
  } else if (values.repeat !== 'off') {
    txId = createRepeating(db, values, values.repeat, values.repeatEnd || null);
  } else {
    txId = createTransaction(db, input);
  }
  for (const uri of photos) addAttachment(db, txId, uri);
  if (starred && !editId) setStarred(db, txId, true);
  // Remember the account for the next entry, like Money Manager.
  if (values.mode !== 'transfer' && values.moneyAccountId) setSetting(db, 'last_money_account', String(values.moneyAccountId));
  return txId;
}
