import { parseMoney, toDecimalString } from '../../domain/money';
import type { FriendValues } from '../../domain/split';
import { emptyForm, entriesToForm, type FormContext, type FormMode } from '../../domain/txForm';
import type { TransactionDetail } from '../../db/transactions';
import { toInput } from '../../db/transactions';
import type { EntryValues } from './EntryForm';

const EXTRAS = { time: '', repeat: 'off' as const, repeatEnd: '', installments: 1, splits: [], incomeKind: 'income' } satisfies Partial<EntryValues> & FriendValues;

export function newEntryValues(mode: FormMode, date: string, moneyAccountId: number | null): EntryValues {
  const v = emptyForm(mode, date);
  if (mode === 'transfer') v.fromId = moneyAccountId;
  else v.moneyAccountId = moneyAccountId;
  return { ...v, ...EXTRAS };
}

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
  const extra = { ...EXTRAS, time: tx.time ?? '', scope: tx.scope ?? 'personal' };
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
