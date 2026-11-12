import { amountCurrency, entryProblem } from '../entryCheck';
import type { FriendValues } from '../split';
import { emptyForm, type FormContext, type FormMode, type TxFormValues } from '../txForm';
import type { Account } from '../types';

function mk(id: number, name: string, type: Account['type'], currency = 'SGD', grp: string | null = null): Account {
  return {
    id, code: String(1000 + id), name, type, currency, subtype: 'general', parent_id: null, is_placeholder: 0,
    institution: null, account_no: null, notes: null, is_active: 1, created_at: '',
    icon: null, grp, sort_order: 0, statement_day: null, payment_day: null, payment_account_id: null, maturity_date: null, include_in_totals: 1, bank_id: null, brand: null,
  };
}

const list = [
  mk(1, 'DBS', 'asset'),
  mk(2, 'USD Wallet', 'asset', 'USD'),
  mk(3, 'Dining', 'expense'),
  mk(4, 'Salary', 'income'),
  mk(5, 'FX gain', 'income'),
  mk(6, 'FX loss', 'expense'),
  mk(7, 'Bank charges', 'expense'),
  mk(8, 'Alex', 'asset', 'SGD', 'people'),
];
const ctx: FormContext = { baseCurrency: 'SGD', accounts: new Map(list.map((a) => [a.id, a])), fxGain: list[4], fxLoss: list[5], bankCharges: list[6] };

type Values = TxFormValues & FriendValues;
const form = (mode: FormMode, patch: Partial<Values> = {}): Values => ({ ...emptyForm(mode, '2026-11-13'), splits: [], incomeKind: 'income', ...patch });
const line = (accountId: number | null, amount: string, side: 'dr' | 'cr' = 'dr') => [{ accountId, amount, side, rate: '', memo: '' }];

describe('what an entry still needs', () => {
  it('asks for an expense’s account, category and amount in the order of the form', () => {
    expect(entryProblem(form('payment'), ctx)).toEqual({ message: 'Choose an account.', field: 'account' });
    expect(entryProblem(form('payment', { moneyAccountId: 1 }), ctx)).toEqual({ message: 'Choose a category.', field: 'category' });
    expect(entryProblem(form('payment', { moneyAccountId: 1, lines: line(3, '') }), ctx)).toEqual({ message: 'Enter the amount.', field: 'amount' });
    expect(entryProblem(form('payment', { moneyAccountId: 1, lines: line(3, '12.50') }), ctx)).toBeNull();
  });

  it('treats an account that no longer exists as not chosen', () => {
    expect(entryProblem(form('payment', { moneyAccountId: 99, lines: line(3, '5') }), ctx)?.field).toBe('account');
  });

  it('asks for both sides of a transfer, then the amount', () => {
    expect(entryProblem(form('transfer'), ctx)?.field).toBe('from');
    expect(entryProblem(form('transfer', { fromId: 1 }), ctx)?.field).toBe('to');
    expect(entryProblem(form('transfer', { fromId: 1, toId: 8 }), ctx)?.field).toBe('amount');
    expect(entryProblem(form('transfer', { fromId: 1, toId: 8, sent: '20' }), ctx)).toBeNull();
  });

  it('a payback needs the friend and the account, not a category', () => {
    const payback = (patch: Partial<Values>) => form('receipt', { incomeKind: 'payback', ...patch });
    expect(entryProblem(payback({}), ctx)).toEqual({ message: 'Choose who paid you back.', field: 'person' });
    expect(entryProblem(payback({ fromId: 8 }), ctx)).toEqual({ message: 'Choose the account it went into.', field: 'account' });
    expect(entryProblem(payback({ fromId: 8, moneyAccountId: 1, lines: line(null, '30', 'cr') }), ctx)).toBeNull();
  });

  it('points at no single row for an unfinished sum, shares over the bill, or a missing rate', () => {
    expect(entryProblem(form('payment', { moneyAccountId: 1, lines: line(3, '10+5') }), ctx)).toEqual({ message: 'Tap = to finish the calculation.', field: null });
    const split = form('payment', { moneyAccountId: 1, lines: line(3, '20'), splits: [{ personId: 8, amount: '25' }] });
    expect(entryProblem(split, ctx)).toEqual({ message: 'The shares add up to more than the bill.', field: null });
    const foreign = entryProblem(form('payment', { moneyAccountId: 2, lines: line(3, '10') }), ctx);
    expect(foreign?.field).toBeNull();
    expect(foreign?.message).toMatch(/rate/i);
    expect(entryProblem(form('payment', { moneyAccountId: 2, rate: '1.35', lines: line(3, '10') }), ctx)).toBeNull();
  });

  it('the amount is in the currency of the account the money leaves', () => {
    expect(amountCurrency(form('payment', { moneyAccountId: 2 }), ctx)).toBe('USD');
    expect(amountCurrency(form('transfer', { fromId: 2, toId: 1 }), ctx)).toBe('USD');
    expect(amountCurrency(form('payment'), ctx)).toBe('SGD');
  });
});
