// Money between you and friends, as entry-form values the posting engine already understands:
// - a split bill is an expense with extra lines: your share to the category, each friend's share to their
//   "People" account (an asset: they owe you);
// - a payback ("Paid back by Alex") is a transfer from the friend's account into yours: not income.

import { parseMoney, toDecimalString } from './money';
import { emptyLine, type TxFormValues } from './txForm';

export interface SplitShare {
  /** The friend's People account. */
  personId: number;
  /** Their share, as typed (money account's currency). */
  amount: string;
}

/** Kinds of money in on the Income screen. */
export type IncomeKind = 'income' | 'refund' | 'payback';

export interface FriendValues {
  splits: SplitShare[];
  incomeKind: IncomeKind;
}

/** Cents of a typed amount, 0 when empty or invalid. */
function cents(text: string, currency: string): number {
  return parseMoney(text || '0', currency) ?? 0;
}

/** `total` shared by `people` friends and you; any odd cent stays with you. */
export function equalShare(total: number, people: number): number {
  return people > 0 ? Math.floor(total / (people + 1)) : 0;
}

/** Your share of a split bill: the total less what the friends owe. */
export function myShare(total: number, splits: SplitShare[], currency: string): number {
  return total - splits.reduce((s, x) => s + cents(x.amount, currency), 0);
}

/** The values to post: splits become extra lines, a payback becomes a transfer from the friend. */
export function postingValues<V extends TxFormValues & FriendValues>(v: V, currency: string): TxFormValues {
  if (v.mode === 'receipt' && v.incomeKind === 'payback') {
    return { ...v, mode: 'transfer', fromId: v.fromId, toId: v.moneyAccountId, sent: v.lines[0]?.amount ?? '', received: '', fee: '' };
  }
  if (v.mode === 'payment' && v.splits.length) {
    const total = cents(v.lines[0]?.amount ?? '', currency);
    const shares = v.splits.filter((s) => cents(s.amount, currency) !== 0);
    return {
      ...v,
      lines: [
        { ...v.lines[0], amount: toDecimalString(myShare(total, shares, currency), currency) },
        ...shares.map((s) => ({ ...emptyLine(), accountId: s.personId, amount: s.amount })),
      ],
    };
  }
  return v;
}
