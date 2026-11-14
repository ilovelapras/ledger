// The entry form's values: switching Income / Expense / Transfer, and clearing for the next entry.
import { newEntryValues, resetForNext, switchMode, type EntryValues } from '../entryValues';

const filled = (): EntryValues => ({
  ...newEntryValues('payment', '2026-10-04', 7),
  description: 'Lunch',
  memo: 'with Sam',
  scope: 'household',
  lines: [{ accountId: 42, amount: '12.50', side: 'dr', rate: '', memo: '' }],
  installments: 3,
  splits: [{ personId: 9, amount: '5' }],
  repeat: 'monthly',
  repeatEnd: '2027-01-01',
});

describe('entry form values', () => {
  it('a new transfer takes the account as From; other modes as the money account', () => {
    expect(newEntryValues('transfer', '2026-10-04', 7)).toMatchObject({ mode: 'transfer', fromId: 7, moneyAccountId: null });
    expect(newEntryValues('receipt', '2026-10-04', 7)).toMatchObject({ mode: 'receipt', moneyAccountId: 7, repeat: 'off', installments: 1 });
  });

  it('switching to Transfer moves the account to From and the amount to Sent, and drops the category', () => {
    const v = switchMode(filled(), 'transfer');
    expect(v).toMatchObject({ mode: 'transfer', fromId: 7, sent: '12.50', installments: 1, splits: [], incomeKind: 'income' });
    expect(v.lines).toEqual([expect.objectContaining({ accountId: null, amount: '', side: 'dr' })]);
    expect(v.description).toBe('Lunch');
  });

  it('switching to Income starts a credit line, keeps the account and amount, and keeps From as it was', () => {
    const v = switchMode({ ...filled(), fromId: 3 }, 'receipt');
    expect(v).toMatchObject({ mode: 'receipt', fromId: 3, moneyAccountId: 7 });
    expect(v.lines).toEqual([expect.objectContaining({ accountId: null, amount: '12.50', side: 'cr' })]);
  });

  it('switching back from Transfer takes From as the account and Sent as the amount', () => {
    const t = { ...newEntryValues('transfer', '2026-10-04', 7), sent: '40' };
    const v = switchMode(t, 'payment');
    expect(v).toMatchObject({ mode: 'payment', moneyAccountId: 7 });
    expect(v.lines).toEqual([expect.objectContaining({ accountId: null, amount: '40', side: 'dr' })]);
    // And there again: nothing is lost on the way.
    expect(switchMode(v, 'transfer')).toMatchObject({ mode: 'transfer', fromId: 7, sent: '40' });
  });

  it('clearing for the next entry keeps mode, date, account and scope; empties the rest', () => {
    const v = resetForNext(filled());
    expect(v).toMatchObject({ mode: 'payment', date: '2026-10-04', moneyAccountId: 7, scope: 'household' });
    expect(v).toMatchObject({ description: '', memo: '', repeat: 'off', repeatEnd: '', installments: 1, splits: [], sent: '', received: '', fee: '' });
    expect(v.lines).toEqual([expect.objectContaining({ accountId: null, amount: '' })]);
  });
});
