// What an entry on the Income / Expense / Transfer form still needs before it can be saved.

import { hasOperator } from './calc';
import { parseMoney } from './money';
import { PostingError, validateEntries } from './posting';
import { myShare, postingValues, type FriendValues } from './split';
import { formToEntries, type FormContext, type TxFormValues } from './txForm';

/** The row of the form a problem belongs to (null: no single row, e.g. a rate or an unfinished sum). */
export type EntryField = 'from' | 'to' | 'person' | 'account' | 'category' | 'amount';

export interface EntryProblem {
  /** A sentence for the user, e.g. "Choose a category." */
  message: string;
  field: EntryField | null;
}

/** Currency the main amount is typed in: the account the money leaves (or, for income, enters). */
export function amountCurrency(v: Pick<TxFormValues, 'mode' | 'fromId' | 'moneyAccountId'>, ctx: FormContext): string {
  const id = v.mode === 'transfer' ? v.fromId : v.moneyAccountId;
  return (id != null ? ctx.accounts.get(id)?.currency : undefined) ?? ctx.baseCurrency;
}

/**
 * The first thing missing or wrong, or null when the entry can be saved. Friendly prompts come first (in the
 * order of the form's rows); the posting engine's own messages cover the rest (rates, invalid amounts…).
 */
export function entryProblem(v: TxFormValues & FriendValues, ctx: FormContext): EntryProblem | null {
  const has = (id: number | null | undefined) => id != null && ctx.accounts.has(id);
  const amount = v.lines?.[0]?.amount ?? '';
  const payback = v.mode === 'receipt' && v.incomeKind === 'payback';
  if (v.mode === 'transfer') {
    if (!has(v.fromId)) return { message: 'Choose the account the money comes from.', field: 'from' };
    if (!has(v.toId)) return { message: 'Choose the account it goes to.', field: 'to' };
    if (!v.sent) return { message: 'Enter the amount.', field: 'amount' };
  } else {
    if (payback && !has(v.fromId)) return { message: 'Choose who paid you back.', field: 'person' };
    if (!has(v.moneyAccountId)) return { message: payback ? 'Choose the account it went into.' : 'Choose an account.', field: 'account' };
    if (!payback && !has(v.lines?.[0]?.accountId)) return { message: 'Choose a category.', field: 'category' };
    if (!amount) return { message: 'Enter the amount.', field: 'amount' };
  }
  if ([amount, v.sent, v.received, v.fee].some((t) => t && hasOperator(t))) return { message: 'Tap = to finish the calculation.', field: null };
  const currency = amountCurrency(v, ctx);
  const splits = v.mode === 'payment' ? v.splits ?? [] : [];
  if (splits.length && myShare(parseMoney(amount, currency) ?? 0, splits, currency) < 0)
    return { message: 'The shares add up to more than the bill.', field: null };
  try {
    const message = validateEntries(formToEntries(postingValues({ ...v, splits }, currency), ctx));
    return message ? { message, field: null } : null;
  } catch (e) {
    return { message: e instanceof PostingError ? e.message : String(e), field: null };
  }
}
