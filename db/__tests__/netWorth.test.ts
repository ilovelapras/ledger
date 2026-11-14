// Net worth on past dates (the Accounts tab's "Net worth" chart). Real (in-memory) SQLite.
import { formToEntries } from '../../domain/txForm';
import { accountsView } from '../accountsView';
import { listBanks } from '../banks';
import { buildFormContext } from '../formContext';
import { listBankAccounts, moneyAccountBalances, setInitialBalance } from '../moneyAccounts';
import { netWorthOn } from '../netWorth';
import { createTransaction } from '../transactions';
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

    const [sep, oct] = netWorthOn(db, ['2026-09-30', '2026-10-31']);
    expect(sep).toMatchObject({ date: '2026-09-30', assets: 900_00, liabilities: 200_00, net: 700_00 });
    expect(oct).toMatchObject({ assets: 900_00, liabilities: 250_00, net: 650_00 });

    // The same numbers the Accounts tab shows on that day.
    const tab = accountsView(moneyAccountBalances(db, '2026-10-31'), listBankAccounts(db), listBanks(db));
    expect(oct.net).toBe(tab.assets - tab.liabilities);
  });

  it('can go below zero', () => {
    const { db, a } = setup();
    setInitialBalance(db, a('2010').id, 300_00);
    expect(netWorthOn(db, ['2026-10-31'])[0].net).toBe(-300_00);
  });
});
