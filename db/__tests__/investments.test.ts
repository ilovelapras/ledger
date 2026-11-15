// Investment values and the market gain/loss they book (db/investments.ts). Real (in-memory) SQLite.
import { buildTransfer } from '../../domain/posting';
import { formToEntries } from '../../domain/txForm';
import { getAccount } from '../accounts';
import { exportBackup, restoreBackup } from '../backup';
import { buildFormContext } from '../formContext';
import { investmentDays, investmentTotalsByDay, latestValue, previewValuation, recordValuation } from '../investments';
import { createMoneyAccount, getInitialBalance, listBankAccounts, moneyAccountBalances, removeMoneyAccount, setInitialBalance } from '../moneyAccounts';
import { accountTotals } from '../reports';
import { accountsView } from '../accountsView';
import { listBanks } from '../banks';
import { netWorthOn } from '../netWorth';
import { getSettings, setSetting } from '../settings';
import { SYSTEM_CODES } from '../seed';
import { countTransactions, dailyTotals, listTxRows, transactionsCsv } from '../stats';
import { createTransaction, getTransaction, voidTransaction } from '../transactions';
import { nativeBalanceOf } from '../../domain/reports';
import { expense, setup } from './testDb';

const D1 = '2026-11-10';
const D2 = '2026-11-11';

function books() {
  const { db, a } = setup();
  const moomoo = createMoneyAccount(db, { name: 'moomoo', grp: 'investments', currency: 'SGD', includeInTotals: true, brand: 'moomoo' });
  setInitialBalance(db, moomoo, 10_000_00);
  const balance = (id = moomoo, date = '2099-12-31') => nativeBalanceOf(getAccount(db, id)!, accountTotals(db, { to: date, accountId: id }));
  const value = (v: number, date = D1, extra: { unrecorded?: number; firstAs?: 'gain' | 'opening' } = {}) =>
    recordValuation(db, { accountId: moomoo, date, value: v, source: 'moomoo', ...extra });
  return { db, a, moomoo, balance, value };
}

describe('investment values', () => {
  it('books the difference from the books as that day’s market gain, against Investment gains (equity)', () => {
    const { db, moomoo, balance, value } = books();
    const r = value(10_250_00);
    expect(r.change).toBe(250_00);
    expect(balance()).toBe(10_250_00);
    const tx = getTransaction(db, r.transactionId!)!;
    expect(tx).toMatchObject({ kind: 'journal', date: D1, description: 'Investment gain' });
    expect(tx.entries.map((e) => [e.account_id === moomoo ? 'moomoo' : e.account_code, e.debit, e.credit])).toEqual([
      ['moomoo', 250_00, 0],
      [SYSTEM_CODES.investmentGains, 0, 250_00],
    ]);
    expect(getAccount(db, tx.entries[1].account_id)!.type).toBe('equity');
    expect(latestValue(db, moomoo)).toMatchObject({ date: D1, value: 10_250_00, source: 'moomoo', transaction_id: tx.id });
  });

  it('keeps one posting per day: fetching again the same day updates it, and a value back at the books removes it', () => {
    const { db, balance, value } = books();
    const first = value(10_250_00);
    const again = value(10_100_00);
    expect(again.transactionId).toBe(first.transactionId);
    expect(again.change).toBe(100_00);
    expect(balance()).toBe(10_100_00);
    expect(getTransaction(db, first.transactionId!)!.description).toBe('Investment gain');
    const down = value(9_900_00);
    expect(getTransaction(db, down.transactionId!)!.description).toBe('Investment loss');
    expect(balance()).toBe(9_900_00);
    const flat = value(10_000_00);
    expect(flat).toEqual({ change: 0, transactionId: null });
    expect(getTransaction(db, first.transactionId!)!.status).toBe('void');
    expect(balance()).toBe(10_000_00);
  });

  it('counts the next day from the books, so a loss after a gain is only that day’s move', () => {
    const { db, balance, value } = books();
    value(10_250_00, D1);
    expect(value(10_200_00, D2).change).toBe(-50_00);
    expect(balance()).toBe(10_200_00);
    expect(investmentDays(db, D1, D2).map((d) => [d.date, d.base])).toEqual([
      [D1, 250_00],
      [D2, -50_00],
    ]);
    expect([...investmentTotalsByDay(db, D1, D2)]).toEqual([
      [D1, 250_00],
      [D2, -50_00],
    ]);
    expect(() => value(10_000_00, D1)).toThrow(/later date/);
  });

  it('does not book money moved in that is not recorded yet as a gain', () => {
    const { balance, value } = books();
    // S$1,000 deposited at the broker (not in the books yet) and S$50 market gain.
    expect(value(11_050_00, D1, { unrecorded: 1_000_00 }).change).toBe(50_00);
    expect(balance()).toBe(10_050_00);
  });

  it('the first value can correct the starting balance instead of booking a gain', () => {
    const { db, moomoo, balance, value } = books();
    expect(previewValuation(db, { accountId: moomoo, date: D1, value: 12_000_00 })).toEqual({ book: 10_000_00, change: 2_000_00, first: true });
    expect(value(12_000_00, D1, { firstAs: 'opening' })).toEqual({ change: 0, transactionId: null });
    expect(getInitialBalance(db, moomoo).amount).toBe(12_000_00);
    expect(balance()).toBe(12_000_00);
    expect(investmentDays(db, D1, D2)).toEqual([]);
    // Only the first value asks: after it, the difference is the market.
    expect(previewValuation(db, { accountId: moomoo, date: D2, value: 12_100_00 }).first).toBe(false);
  });

  it('stays out of income, spending and the Trans. lists, but shows on the account and in net worth', () => {
    const { db, a, moomoo, value } = books();
    const kopi = createTransaction(db, { date: D1, kind: 'payment', description: 'Kopi', entries: formToEntries(expense(a, '1010', '5013', '1.80', D1), buildFormContext(db)) });
    const gain = value(10_250_00).transactionId!;
    expect(dailyTotals(db, D1, D1)).toEqual([{ date: D1, income: 0, expense: 1_80 }]);
    expect(listTxRows(db, { from: D1, to: D1 }).map((r) => r.id)).toEqual([kopi]);
    expect(countTransactions(db, { from: D1, to: D1 })).toBe(1);
    expect(transactionsCsv(db, { from: D1, to: D1 })).not.toContain('Investment');
    expect(listTxRows(db, { from: D1, to: D1, accountId: moomoo, includeValuations: true }).map((r) => r.id)).toEqual([gain]);
    expect(moneyAccountBalances(db, D1).find((b) => b.account.id === moomoo)!.base).toBe(10_250_00);
  });

  it('values a foreign-currency investment at its book rate', () => {
    const { db } = setup();
    const ibkr = createMoneyAccount(db, { name: 'IBKR', grp: 'investments', currency: 'USD', includeInTotals: true, brand: 'ibkr' });
    setInitialBalance(db, ibkr, 1_000_00, '1.35');
    const r = recordValuation(db, { accountId: ibkr, date: D1, value: 1_100_00, source: 'ibkr' });
    const tx = getTransaction(db, r.transactionId!)!;
    expect(tx.entries.map((e) => [e.currency, e.fx_amount, e.fx_rate, e.debit, e.credit])).toEqual([
      ['USD', 100_00, '1.35', 135_00, 0],
      ['SGD', 135_00, '1', 0, 135_00],
    ]);
    expect(investmentDays(db, D1, D1)).toEqual([{ date: D1, account_id: ibkr, base: 135_00, native: 100_00 }]);
  });

  it('a deleted day’s posting is left out of the results and the next value makes up for it', () => {
    const { db, balance, value } = books();
    const gain = value(10_250_00).transactionId!;
    voidTransaction(db, gain, 'Deleted');
    expect(investmentDays(db, D1, D1)).toEqual([]);
    expect(balance()).toBe(10_000_00);
    expect(value(10_250_00, D2).change).toBe(250_00);
    expect(balance()).toBe(10_250_00);
  });

  it('only takes visible investment accounts', () => {
    const { db, a } = setup();
    expect(() => recordValuation(db, { accountId: a('1010').id, date: D1, value: 5_00, source: 'manual' })).toThrow(/not an investment/);
  });

  it('an investment with only values that never changed the books can still be deleted', () => {
    const { db } = setup();
    const robo = createMoneyAccount(db, { name: 'Robo', grp: 'investments', currency: 'SGD', includeInTotals: true });
    recordValuation(db, { accountId: robo, date: D1, value: 0, source: 'manual' });
    expect(removeMoneyAccount(db, robo)).toBe('deleted');
  });

  it('survives a backup round trip, and an older backup gets the Investment gains account', () => {
    const { db, moomoo, value } = books();
    value(10_250_00);
    const copy = setup().db;
    restoreBackup(copy, JSON.parse(JSON.stringify(exportBackup(db))));
    expect(latestValue(copy, moomoo)).toMatchObject({ value: 10_250_00 });
    expect(investmentDays(copy, D1, D1)).toHaveLength(1);

    const old = JSON.parse(JSON.stringify(exportBackup(setup().db)));
    old.schemaVersion = 9;
    delete old.tables.investment_values;
    old.tables.accounts = old.tables.accounts.filter((r: { code: string }) => r.code !== SYSTEM_CODES.investmentGains);
    const restored = setup().db;
    restoreBackup(restored, old);
    const inv = createMoneyAccount(restored, { name: 'Syfe', grp: 'investments', currency: 'SGD', includeInTotals: true });
    setInitialBalance(restored, inv, 100_00);
    expect(recordValuation(restored, { accountId: inv, date: D1, value: 110_00, source: 'manual' }).change).toBe(10_00);
  });

  it('a transfer into the investment that was recorded is not counted again', () => {
    const { db, a, moomoo, balance, value } = books();
    setInitialBalance(db, a('1110').id, 5_000_00);
    createTransaction(db, {
      date: D1,
      kind: 'transfer',
      description: 'Top up',
      entries: buildTransfer({
        baseCurrency: 'SGD',
        from: getAccount(db, a('1110').id)!,
        to: getAccount(db, moomoo)!,
        sent: 1_000_00,
        fxGainAccount: a(SYSTEM_CODES.fxGain),
        fxLossAccount: a(SYSTEM_CODES.fxLoss),
      }),
    });
    expect(value(11_050_00).change).toBe(50_00);
    expect(balance()).toBe(11_050_00);
  });

  it('net worth with or without investments: the switch leaves them out of the totals, not the list', () => {
    const { db, a, moomoo, value } = books();
    setInitialBalance(db, a('1110').id, 2_000_00);
    value(10_250_00);
    const balances = moneyAccountBalances(db, D1);
    const all = accountsView(balances, listBankAccounts(db), listBanks(db));
    const banking = accountsView(balances, listBankAccounts(db), listBanks(db), { investments: false });
    expect(all.assets - banking.assets).toBe(10_250_00);
    expect(banking.groups.find((g) => g.group.key === 'investments')!.items.map((b) => b.account.id)).toEqual([moomoo]);
    const [withInv] = netWorthOn(db, [D1], D1);
    const [without] = netWorthOn(db, [D1], D1, { investments: false });
    expect(withInv.net - without.net).toBe(10_250_00);
    expect(without.net).toBe(banking.assets - banking.liabilities);
    // One setting, shared through the books (so both phones agree); on unless switched off.
    expect(getSettings(db).includeInvestments).toBe(true);
    setSetting(db, 'include_investments', '0');
    expect(getSettings(db).includeInvestments).toBe(false);
  });
});
