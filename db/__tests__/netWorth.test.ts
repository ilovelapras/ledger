// Net worth on past dates (the Accounts tab's "Net worth" chart). Real (in-memory) SQLite.
import { buildTransfer } from '../../domain/posting';
import { formToEntries } from '../../domain/txForm';
import { getAccount } from '../accounts';
import { accountsView } from '../accountsView';
import { listBanks } from '../banks';
import { buildFormContext } from '../formContext';
import { createMoneyAccount, listBankAccounts, moneyAccountBalances, removeMoneyAccount, setAccountCurrencies, setInitialBalance } from '../moneyAccounts';
import { accountTotals, accountTotalsAt } from '../reports';
import { netWorthOn } from '../netWorth';
import { createTransaction } from '../transactions';
import { SYSTEM_CODES } from '../seed';
import { expense, setup } from './testDb';

describe('net worth over time', () => {
  it('is the Accounts tab total on each date, and leaves out what happened later', () => {
    const { db, a } = setup();
    setInitialBalance(db, a('1110').id, 1_000_00); // bank
    setInitialBalance(db, a('2010').id, 200_00); // card bill owed
    const spend = (money: string, amount: string, date: string) =>
      createTransaction(db, { date, kind: 'payment', description: 'x', entries: formToEntries(expense(a, money, '5013', amount, date), buildFormContext(db)) });
    spend('1110', '100', '2026-09-10'); // from the bank: assets down
    spend('2010', '50', '2026-10-05'); // on the card: liabilities up

    const [sep, oct] = netWorthOn(db, ['2026-09-30', '2026-10-31'], '2026-10-31');
    expect(sep).toMatchObject({ date: '2026-09-30', assets: 900_00, liabilities: 200_00, net: 700_00 });
    expect(oct).toMatchObject({ assets: 900_00, liabilities: 250_00, net: 650_00 });

    // The same numbers the Accounts tab shows on that day.
    const tab = accountsView(moneyAccountBalances(db, '2026-10-31'), listBankAccounts(db), listBanks(db));
    expect(oct.net).toBe(tab.assets - tab.liabilities);
  });

  it('reads every date in one go and gets what reading each date on its own gives', () => {
    const { db, a } = setup();
    const header = a('1110').parent_id!;
    setAccountCurrencies(db, header, [{ currency: 'SGD', initial: 1_000_00 }, { currency: 'USD', initial: 200_00, rate: '1.35' }], '2026-01-01');
    createMoneyAccount(db, { name: 'Debit', grp: 'debit_card', currency: 'SGD', includeInTotals: true, paymentAccountId: a('1110').id });
    const usdCash = createMoneyAccount(db, { name: 'USD cash', grp: 'cash', currency: 'USD', includeInTotals: true });
    setInitialBalance(db, usdCash, 50_00, '1.30');
    const legacy = createMoneyAccount(db, { name: 'Legacy', grp: 'cash', currency: 'SGD', includeInTotals: true });
    setInitialBalance(db, legacy, 70_00);
    db.runSync('UPDATE accounts SET is_active = 0 WHERE id = ?', [legacy]);
    const spend = (money: string, amount: string, date: string) =>
      createTransaction(db, { date, kind: 'payment', description: 'x', entries: formToEntries(expense(a, money, '5013', amount, date), buildFormContext(db)) });
    spend('1110', '100', '2026-03-10');
    spend('2010', '50', '2026-05-05');
    spend('2010', '25', '2026-05-31');
    spend('1110', '10', '2026-07-01');

    // Out of order and repeated, as a caller might pass them.
    const dates = ['2026-06-30', '2026-02-28', '2026-05-31', '2026-05-31', '2026-07-15'];
    const today = '2026-07-15';
    const oneByOne = dates.map((d) => {
      const v = accountsView(moneyAccountBalances(db, d, d < today), listBankAccounts(db, true), listBanks(db));
      return { date: d, assets: v.assets, liabilities: v.liabilities, net: v.assets - v.liabilities };
    });
    expect(netWorthOn(db, dates, today)).toEqual(oneByOne);
    accountTotalsAt(db, dates).forEach((totals, i) => expect(totals).toEqual(accountTotals(db, { to: dates[i] })));
  });

  it('can go below zero', () => {
    const { db, a } = setup();
    setInitialBalance(db, a('2010').id, 300_00);
    expect(netWorthOn(db, ['2026-10-31'], '2026-10-31')[0].net).toBe(-300_00);
  });

  it('keeps a hidden account in past months; today follows the Accounts tab', () => {
    const { db, a } = setup();
    const cash = (name: string) => createMoneyAccount(db, { name, grp: 'cash', currency: 'SGD', includeInTotals: true });
    const oldId = cash('Old savings');
    setInitialBalance(db, oldId, 10_000_00);
    const newId = cash('New savings');
    createTransaction(db, {
      date: '2026-06-10',
      kind: 'transfer',
      description: 'Move',
      entries: buildTransfer({ baseCurrency: 'SGD', from: getAccount(db, oldId)!, to: getAccount(db, newId)!, sent: 10_000_00, fxGainAccount: a(SYSTEM_CODES.fxGain), fxLossAccount: a(SYSTEM_CODES.fxLoss) }),
    });
    expect(removeMoneyAccount(db, oldId)).toBe('hidden');
    const [may, june] = netWorthOn(db, ['2026-05-31', '2026-06-30'], '2026-06-30');
    expect(may.net).toBe(10_000_00); // the money was in the account that is hidden now
    expect(june.net).toBe(10_000_00);

    // An account hidden by an older version while it still held money: past months count it, today (like the tab) doesn't.
    const legacy = cash('Legacy');
    setInitialBalance(db, legacy, 500_00);
    db.runSync('UPDATE accounts SET is_active = 0 WHERE id = ?', [legacy]);
    const [mayAgain, today] = netWorthOn(db, ['2026-05-31', '2026-06-30'], '2026-06-30');
    expect(mayAgain.net).toBe(10_500_00);
    const tab = accountsView(moneyAccountBalances(db, '2026-06-30'), listBankAccounts(db), listBanks(db));
    expect(today.net).toBe(tab.assets - tab.liabilities);
    expect(today.net).toBe(10_000_00);
  });
});
