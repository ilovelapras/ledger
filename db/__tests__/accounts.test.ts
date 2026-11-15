// Accounts: initial balances, groups, currencies, investments and loans. Real (in-memory) SQLite.
import { buildPayment, buildTransfer } from '../../domain/posting';
import { getAccount } from '../accounts';
import {
  balanceLeft,
  createMoneyAccount,
  getInitialBalance,
  listMoneyAccounts,
  moneyAccountBalances,
  removeMoneyAccount,
  setAccountCurrencies,
  setInitialBalance,
} from '../moneyAccounts';
import { getProfitAndLoss } from '../reports';
import { listTxRows } from '../stats';
import { createTransaction } from '../transactions';
import { SYSTEM_CODES } from '../seed';
import { setup } from './testDb';

describe('accounts', () => {
  it('initial balance is equity, not income, and can be changed or cleared', () => {
    const { db, a } = setup();
    setInitialBalance(db, a('1110').id, 250000);
    expect(getInitialBalance(db, a('1110').id).amount).toBe(250000);
    setInitialBalance(db, a('1110').id, 300000);
    expect(getInitialBalance(db, a('1110').id).amount).toBe(300000);
    setInitialBalance(db, a('2010').id, 12000); // card owes 120
    const bal = moneyAccountBalances(db, '2026-10-04');
    expect(bal.find((b) => b.account.code === '1110')!.native).toBe(300000);
    expect(bal.find((b) => b.account.code === '2010')!.native).toBe(12000);
    expect(getProfitAndLoss(db, '1900-01-01', '2999-12-31', false).netIncome).toBe(0);
    expect(listTxRows(db, { from: '1900-01-01', to: '2999-12-31' })).toHaveLength(0); // hidden from lists
    setInitialBalance(db, a('1110').id, 0);
    expect(getInitialBalance(db, a('1110').id).amount).toBe(0);
  });

  it('creates grouped accounts in other currencies; deletes unused, hides used', () => {
    const { db, a } = setup();
    const usd = createMoneyAccount(db, { name: 'USD Wallet', grp: 'cash', currency: 'USD', includeInTotals: true });
    setInitialBalance(db, usd, 10000, '1.35');
    expect(moneyAccountBalances(db, '2026-10-04').find((b) => b.account.id === usd)).toMatchObject({ native: 10000, base: 13500 });
    expect(removeMoneyAccount(db, usd)).toBe('deleted');
    createTransaction(db, {
      date: '2026-10-01',
      kind: 'payment',
      description: '',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5011'), amount: 100 }] }),
    });
    // A used account is hidden, not deleted, and only once nothing is left in it (here it is 1.00 short).
    expect(balanceLeft(db, a('1010').id)).toEqual({ amount: -100, currency: 'SGD' });
    expect(() => removeMoneyAccount(db, a('1010').id)).toThrow(/"Cash" still has a balance of -SGD 1\.00/);
    expect(listMoneyAccounts(db).map((x) => x.name)).toContain('Cash');
    createTransaction(db, {
      date: '2026-10-02',
      kind: 'transfer',
      description: '',
      entries: buildTransfer({ baseCurrency: 'SGD', from: a('1110'), to: a('1010'), sent: 100, fxGainAccount: a(SYSTEM_CODES.fxGain), fxLossAccount: a(SYSTEM_CODES.fxLoss) }),
    });
    expect(balanceLeft(db, a('1010').id)).toBeNull();
    expect(removeMoneyAccount(db, a('1010').id)).toBe('hidden');
    expect(listMoneyAccounts(db).map((x) => x.name)).not.toContain('Cash');
  });

  it('a bank account is not hidden while any of its currencies still holds money', () => {
    const { db, a } = setup();
    const header = a('1110').parent_id!;
    setAccountCurrencies(db, header, [{ currency: 'SGD', initial: 0 }, { currency: 'USD', initial: 5000, rate: '1.35' }], '2026-10-04');
    createTransaction(db, {
      date: '2026-10-02',
      kind: 'transfer',
      description: '',
      entries: buildTransfer({ baseCurrency: 'SGD', from: a('1110'), to: a('1010'), sent: 100, fxGainAccount: a(SYSTEM_CODES.fxGain), fxLossAccount: a(SYSTEM_CODES.fxLoss) }),
    });
    // SGD is now -1.00 and USD 50.00: the first currency with money left is named.
    expect(balanceLeft(db, header)).toEqual({ amount: -100, currency: 'SGD' });
    expect(() => removeMoneyAccount(db, header)).toThrow(/still has a balance/);
  });
});

describe('user-testing feedback (schema v4)', () => {
  it('an investment may link to a bank and have a maturity date; both are optional and cleared for other groups', () => {
    const { db, a } = setup();
    const bank = a('1110').id;
    const plain = createMoneyAccount(db, { name: 'Shares', grp: 'investments', currency: 'SGD', includeInTotals: true });
    expect(listMoneyAccounts(db).find((x) => x.id === plain)!.payment_account_id).toBeNull();
    const fd = createMoneyAccount(db, {
      name: 'Fixed deposit', grp: 'investments', currency: 'SGD', includeInTotals: true, paymentAccountId: bank, maturityDate: '2027-03-12',
    });
    const saved = listMoneyAccounts(db).find((x) => x.id === fd)!;
    expect([saved.payment_account_id, saved.maturity_date]).toEqual([a('1110').parent_id, '2027-03-12']);
    expect(() =>
      createMoneyAccount(db, { name: 'Bad', grp: 'investments', currency: 'SGD', includeInTotals: true, paymentAccountId: a('2010').id })
    ).toThrow(/bank account/);
    const cash = createMoneyAccount(db, { name: 'Wallet', grp: 'cash', currency: 'SGD', includeInTotals: true, paymentAccountId: bank, maturityDate: '2027-01-01' });
    const c = listMoneyAccounts(db).find((x) => x.id === cash)!;
    expect([c.payment_account_id, c.maturity_date]).toEqual([null, null]);
  });

  it('a loan must be linked to a bank account and keeps its own amount owed', () => {
    const { db, a } = setup();
    expect(() => createMoneyAccount(db, { name: 'Home loan', grp: 'loan', currency: 'SGD', includeInTotals: true })).toThrow(/loan is with/);
    expect(() =>
      createMoneyAccount(db, { name: 'Home loan', grp: 'loan', currency: 'SGD', includeInTotals: true, paymentAccountId: a('2010').id })
    ).toThrow(/bank account/);
    // Picking a currency row links the loan to the bank account as a whole.
    const loan = createMoneyAccount(db, { name: 'Home loan', grp: 'loan', currency: 'SGD', includeInTotals: true, paymentAccountId: a('1110').id });
    setInitialBalance(db, loan, 250_000_00);
    expect(listMoneyAccounts(db).find((x) => x.id === loan)!.payment_account_id).toBe(a('1110').parent_id);
    const bal = moneyAccountBalances(db, '2026-10-20').find((b) => b.account.id === loan)!;
    expect([bal.native, bal.mirrorOf]).toEqual([250_000_00, null]);
  });
});

describe('household / personal expenses and investment platforms (schema v6)', () => {
  it('an investment can have a platform; other groups never keep one', () => {
    const { db } = setup();
    const inv = createMoneyAccount(db, { name: 'Robo', grp: 'investments', currency: 'SGD', includeInTotals: true, brand: 'endowus' });
    expect(getAccount(db, inv)!.brand).toBe('endowus');
    const cash = createMoneyAccount(db, { name: 'Wallet', grp: 'cash', currency: 'SGD', includeInTotals: true, brand: 'endowus' });
    expect(getAccount(db, cash)!.brand).toBeNull();
    expect(() => createMoneyAccount(db, { name: 'X', grp: 'investments', currency: 'SGD', includeInTotals: true, brand: 'nope' })).toThrow(/platform/);
  });
});
