// Credit and debit cards: bank mapping, statements, paying the bill. Real (in-memory) SQLite.
import { buildPayment } from '../../domain/posting';
import { createBank } from '../banks';
import { createMoneyAccount, getCardStatus, listMoneyAccounts, moneyAccountBalances, setInitialBalance } from '../moneyAccounts';
import { createTransaction } from '../transactions';
import { setup } from './testDb';

describe('accounts', () => {
  it('credit and debit cards must be mapped to a bank account', () => {
    const { db, a } = setup();
    const base = { name: 'Card', currency: 'SGD', includeInTotals: true };
    expect(() => createMoneyAccount(db, { ...base, grp: 'card' })).toThrow();
    expect(() => createMoneyAccount(db, { ...base, grp: 'debit_card' })).toThrow();
    expect(() => createMoneyAccount(db, { ...base, grp: 'debit_card', paymentAccountId: a('1010').id })).toThrow(); // cash is not a bank
    const debit = createMoneyAccount(db, { ...base, name: 'Debit', grp: 'debit_card', paymentAccountId: a('1110').id });
    // Linked to the bank account as a whole, not to one of its currencies.
    expect(listMoneyAccounts(db).find((x) => x.id === debit)?.payment_account_id).toBe(a('1110').parent_id);
    setInitialBalance(db, a('1110').id, 5000);
    const bal = moneyAccountBalances(db, '2026-12-31');
    const bank = bal.find((x) => x.account.id === a('1110').id)!;
    const mirror = bal.find((x) => x.account.id === debit)!;
    expect(bank.native).toBe(5000);
    expect(mirror).toMatchObject({ native: bank.native, base: bank.base, mirrorOf: bank.account.parent_id });
  });

  it('credit card statement: payable vs outstanding', () => {
    const { db, a } = setup();
    const card = createMoneyAccount(db, {
      name: 'Visa',
      grp: 'card',
      currency: 'SGD',
      includeInTotals: true,
      statementDay: 15,
      paymentDay: 5,
      paymentAccountId: a('1110').id,
    });
    const spend = (date: string, cents: number) =>
      createTransaction(db, {
        date,
        kind: 'payment',
        description: '',
        entries: buildPayment({ baseCurrency: 'SGD', money: { id: card, currency: 'SGD', type: 'liability', name: 'Visa' }, lines: [{ account: a('5012'), amount: cents }] }),
      });
    spend('2026-09-10', 30000); // on the Sep 15 statement
    spend('2026-09-20', 5000); // next cycle
    // Pay 100 towards the statement.
    createTransaction(db, {
      date: '2026-10-01',
      kind: 'transfer',
      description: '',
      entries: [
        { account_id: card, debit: 10000, credit: 0, currency: 'SGD', fx_amount: 10000, fx_rate: '1' },
        { account_id: a('1110').id, debit: 0, credit: 10000, currency: 'SGD', fx_amount: 10000, fx_rate: '1' },
      ],
    });
    expect(getCardStatus(db, card, '2026-10-04')).toMatchObject({
      lastClose: '2026-09-15',
      dueDate: '2026-10-05',
      payable: 20000,
      outstanding: 25000,
    });
  });
});

describe('user-testing feedback (schema v4)', () => {
  it('a credit card can be paid from a joint account', () => {
    const { db } = setup();
    const bankId = createBank(db, { name: 'OCBC', logo: 'ocbc' });
    const joint = createMoneyAccount(db, { name: 'Joint', grp: 'joint', currency: 'SGD', includeInTotals: true, bankId });
    expect(() =>
      createMoneyAccount(db, { name: 'Card', grp: 'card', currency: 'SGD', includeInTotals: true, paymentAccountId: joint })
    ).not.toThrow();
  });
});
