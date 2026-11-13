// Banks and multi-currency bank accounts. Real (in-memory) SQLite.
import { buildPayment } from '../../domain/posting';
import { getAccountByCode } from '../accounts';
import { createBank, listBanks, removeBank } from '../banks';
import { createMoneyAccount, listCurrencyRows, pickedAccountId, postingAccount, setAccountCurrencies, listMoneyAccounts, moneyAccountBalances, removeMoneyAccount, setInitialBalance, updateMoneyAccount } from '../moneyAccounts';
import { createTransaction } from '../transactions';
import { setup } from './testDb';

describe('user-testing feedback (schema v4)', () => {
  it("a bank's balance excludes the linked credit card's bill and a linked investment", () => {
    const { db, a } = setup();
    const bank = a('1110').id;
    setInitialBalance(db, bank, 500_00);
    const inv = createMoneyAccount(db, { name: 'FD', grp: 'investments', currency: 'SGD', includeInTotals: true, paymentAccountId: bank });
    setInitialBalance(db, inv, 10_000_00);
    setInitialBalance(db, a('2010').id, 300_00); // card bill owed
    const bal = (id: number) => moneyAccountBalances(db, '2026-10-20').find((b) => b.account.id === id)!.native;
    expect(bal(bank)).toBe(500_00);
    expect(bal(inv)).toBe(10_000_00);
  });
});

describe('banks and multi-currency bank accounts (schema v5)', () => {
  it('a bank account can hold several currencies, each with its own initial balance', () => {
    const { db } = setup();
    const bankId = createBank(db, { name: 'DBS', logo: 'dbs' });
    const acct = createMoneyAccount(db, { name: 'Multiplier', grp: 'accounts', currency: 'SGD', includeInTotals: true, bankId });
    setAccountCurrencies(db, acct, [{ currency: 'SGD', initial: 2000_00 }, { currency: 'USD', initial: 100_00, rate: '1.35' }], '2026-10-20');
    const rows = listCurrencyRows(db, acct);
    expect(rows.map((r) => [r.name, r.currency, r.bank_id])).toEqual([['Multiplier', 'SGD', bankId], ['Multiplier', 'USD', bankId]]);
    const bal = moneyAccountBalances(db, '2026-10-20');
    expect(bal.find((b) => b.account.id === rows[1].id)).toMatchObject({ native: 100_00, base: 135_00 });
    expect(postingAccount(db, acct, 'USD')!.id).toBe(rows[1].id);
    expect(postingAccount(db, acct, 'EUR')!.id).toBe(rows[0].id); // falls back to the main currency
    expect(postingAccount(db, rows[1].id)!.id).toBe(rows[1].id);

    // Removing a currency that still holds money is refused; once emptied (with history) it is hidden.
    const spend = (cents: number) =>
      createTransaction(db, {
        date: '2026-10-02',
        kind: 'payment',
        description: '',
        entries: buildPayment({ baseCurrency: 'SGD', money: rows[1], rate: '1.35', lines: [{ account: getAccountByCode(db, '5190')!, amount: cents }] }),
      });
    spend(40_00);
    expect(() => setAccountCurrencies(db, acct, [{ currency: 'SGD', initial: 2000_00 }], '2026-10-20')).toThrow(/still holds/);
    spend(60_00);
    setAccountCurrencies(db, acct, [{ currency: 'SGD', initial: 2000_00 }], '2026-10-20');
    expect(listCurrencyRows(db, acct).map((r) => r.currency)).toEqual(['SGD']);
    expect(listCurrencyRows(db, acct, true).map((r) => [r.currency, r.is_active])).toEqual([['SGD', 1], ['USD', 0]]);
    // A currency with only an initial balance is deleted, like an unused account.
    setAccountCurrencies(db, acct, [{ currency: 'SGD', initial: 2000_00 }, { currency: 'EUR', initial: 5_00, rate: '1.5' }], '2026-10-20');
    setAccountCurrencies(db, acct, [{ currency: 'SGD', initial: 2000_00 }], '2026-10-20');
    expect(listCurrencyRows(db, acct, true).map((r) => r.currency)).toEqual(['SGD', 'USD']);
  });

  it('renaming or regrouping a bank account updates its currencies; it cannot become a non-bank account', () => {
    const { db } = setup();
    const bankId = createBank(db, { name: 'UOB', logo: 'uob' });
    const acct = createMoneyAccount(db, { name: 'One', grp: 'accounts', currency: 'SGD', includeInTotals: true, bankId });
    updateMoneyAccount(db, acct, { name: 'One Account', grp: 'savings', currency: 'SGD', includeInTotals: false, bankId });
    expect(listCurrencyRows(db, acct).map((r) => [r.name, r.grp, r.include_in_totals])).toEqual([['One Account', 'savings', 0]]);
    expect(() => updateMoneyAccount(db, acct, { name: 'One', grp: 'cash', currency: 'SGD', includeInTotals: true })).toThrow(/bank group/);
    expect(() => createMoneyAccount(db, { name: 'No bank', grp: 'accounts', currency: 'SGD', includeInTotals: true })).toThrow(/bank/);
  });

  it('a debit card mirrors its bank account in the card currency; a bank with accounts cannot be removed', () => {
    const { db } = setup();
    const bankId = createBank(db, { name: 'DBS', logo: 'dbs' });
    const acct = createMoneyAccount(db, { name: 'Multi', grp: 'accounts', currency: 'SGD', includeInTotals: true, bankId });
    setAccountCurrencies(db, acct, [{ currency: 'SGD', initial: 500_00 }, { currency: 'USD', initial: 20_00, rate: '1.3' }], '2026-10-20');
    const debit = createMoneyAccount(db, { name: 'Visa Debit', grp: 'debit_card', currency: 'USD', includeInTotals: true, paymentAccountId: acct });
    expect(moneyAccountBalances(db, '2026-10-20').find((b) => b.account.id === debit)).toMatchObject({ native: 20_00, mirrorOf: acct });
    // Picking the card in a form posts to the bank account's row in the card's currency; other accounts post to themselves.
    const usdRow = listCurrencyRows(db, acct).find((r) => r.currency === 'USD')!;
    expect(pickedAccountId(db, listMoneyAccounts(db).find((m) => m.id === debit)!)).toBe(usdRow.id);
    expect(pickedAccountId(db, usdRow)).toBe(usdRow.id);
    expect(() => removeBank(db, bankId)).toThrow(/accounts under this bank/);
    expect(removeMoneyAccount(db, debit)).toBe('deleted');
    expect(removeMoneyAccount(db, acct)).toBe('deleted');
    expect(listCurrencyRows(db, acct, true)).toEqual([]);
    removeBank(db, bankId);
    expect(listBanks(db).map((b) => b.name)).toEqual(['My Bank']);
  });
});
