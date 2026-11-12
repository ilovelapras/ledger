// Money Manager-style features on a real (in-memory) SQLite database.
import { emptyForm, formToEntries, type TxFormValues } from '../../domain/txForm';
import { buildFormContext } from '../formContext';
import { buildPayment, buildReceipt } from '../../domain/posting';
import type { Account } from '../../domain/types';
import { getAccount, getAccountByCode, listAccounts } from '../accounts';
import { getBudgetSummary, setBudget } from '../budgets';
import { createCategory, listCategories, moveCategory, removeCategory } from '../categories';
import { exportBackup, restoreBackup, TABLES } from '../backup';
import { createBank, listBanks, removeBank } from '../banks';
import { isStarred, listStarred, setStarred } from '../favorites';
import {
  createMoneyAccount,
  getCardStatus,
  listBankAccounts,
  listCurrencyRows,
  pickedAccountId,
  postingAccount,
  setAccountCurrencies,
  getInitialBalance,
  listMoneyAccounts,
  moneyAccountBalances,
  removeMoneyAccount,
  setInitialBalance,
  updateMoneyAccount,
} from '../moneyAccounts';
import { createInstallments, createRepeating, listRecurrences, postDueRecurrences, stopRecurrence } from '../recurrences';
import { getProfitAndLoss, getTrialBalance } from '../reports';
import { migrate } from '../schema';
import { getSetting, setSetting } from '../settings';
import { applySnapshot, buildSnapshot, hasLocalData, startEmptyBooks } from '../sync';
import { categoryTotals, countTransactions, dailyTotals, listTxRows, noteTotals, spendingByAccount, sumTotals, transactionsCsv } from '../stats';
import { createTransaction, getTransaction, toInput, updateTransaction, voidTransaction } from '../transactions';
import { addCreditCard, createTestDb } from './testDb';

function setup() {
  const db = createTestDb();
  addCreditCard(db);
  const a = (code: string) => getAccountByCode(db, code)!;
  return { db, a };
}

function expense(a: (c: string) => { id: number }, money: string, category: string, amount: string, date: string, note = ''): TxFormValues {
  return {
    ...emptyForm('payment', date),
    moneyAccountId: a(money).id,
    description: note,
    lines: [{ accountId: a(category).id, amount, side: 'dr', rate: '', memo: '' }],
  };
}

describe('Money Manager chart (schema v2)', () => {
  it('fresh books get Money Manager categories and accounts (and no credit card)', () => {
    const db = createTestDb(); // not setup(): that adds a card
    expect(listMoneyAccounts(db).map((x) => x.name)).toEqual(['Cash', 'Bank Account', 'Joint Account', 'Debit Card']);
    expect(listMoneyAccounts(db).some((x) => x.grp === 'card')).toBe(false);
    const exp = listCategories(db, 'expense');
    expect(exp.map((g) => g.category.name)).toContain('Social Life');
    expect(exp.find((g) => g.category.name === 'Food')!.subcategories.map((s) => s.name)).toEqual(['Groceries', 'Eating Out', 'Drinks']);
    // System accounts never show as categories.
    expect(exp.some((g) => g.category.code === '5900' || g.category.code === '5810')).toBe(false);
    expect(listCategories(db, 'income').map((g) => g.category.name)).toEqual(['Salary', 'Bonus', 'Allowance', 'Petty Cash', 'Other']);
  });

  it('books that already have transactions keep their chart and get account groups', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 1);
    const bank = getAccountByCode(db, '1100')!;
    const card = getAccountByCode(db, '2010')!;
    // Written with v1 columns only, as the v1 app would have.
    const now = '2026-01-01T00:00:00Z';
    const txId = db.runSync(
      `INSERT INTO transactions (date, kind, reference, description, created_at, updated_at) VALUES ('2026-01-01', 'payment', 'PAY-000001', 'v1 entry', ?, ?)`,
      [now, now]
    ).lastInsertRowId;
    db.runSync(
      `INSERT INTO entries (transaction_id, line_no, account_id, debit, credit, currency, fx_amount) VALUES (?, 1, ?, 0, 500, 'SGD', 500), (?, 2, ?, 500, 0, 'SGD', 500)`,
      [txId, bank.id, txId, getAccountByCode(db, '5110')!.id]
    );
    migrate(db, 6);
    expect(getAccountByCode(db, '5110')!.name).toBe('Groceries'); // v1 chart kept
    expect(getAccountByCode(db, '1100')!.grp).toBe('accounts');
    expect(getAccountByCode(db, card.code)!.grp).toBe('card');
    // listTxRows needs the latest schema; at v6 just count.
    expect(db.getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM transactions WHERE status = 'posted'`, [])!.n).toBe(1);
    // v7: the seeded card was never used, so it goes; everything else stays.
    migrate(db);
    expect(getAccountByCode(db, card.code)).toBeNull();
    expect(listTxRows(db, { from: '2026-01-01', to: '2026-12-31' })).toHaveLength(1);
  });
});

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
    expect(removeMoneyAccount(db, a('1010').id)).toBe('hidden');
    expect(listMoneyAccounts(db).map((x) => x.name)).not.toContain('Cash');
  });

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
  const topExpense = (db: ReturnType<typeof createTestDb>) => listCategories(db, 'expense').map((g) => g.category.name);

  it('fresh books have Utilities, Insurance and Praying as main expense categories', () => {
    const { db } = setup();
    expect(topExpense(db)).toEqual(expect.arrayContaining(['Utilities', 'Insurance', 'Praying']));
    expect(topExpense(db).at(-1)).toBe('Other');
    expect(listCategories(db, 'expense').find((g) => g.category.name === 'Household')!.subcategories.map((c) => c.name)).not.toContain('Utilities');
  });

  it('upgrading adds them once and promotes an existing Utilities subcategory, keeping its id', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 3);
    // Make it look like a book seeded before v4: no such main categories, Utilities under Household.
    db.runSync(`DELETE FROM accounts WHERE type = 'expense' AND parent_id IS NULL AND name IN ('Utilities', 'Insurance', 'Praying')`, []);
    const household = getAccountByCode(db, '5060')!;
    const util = db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, parent_id, currency, is_placeholder, icon, sort_order, created_at)
       VALUES ('5062', 'Utilities', 'expense', 'general', ?, 'SGD', 0, '💡', 2, 'x')`,
      [household.id]
    ).lastInsertRowId;
    migrate(db);
    const names = topExpense(db);
    for (const n of ['Utilities', 'Insurance', 'Praying']) expect(names.filter((x) => x === n)).toHaveLength(1);
    expect(listCategories(db, 'expense').find((g) => g.category.name === 'Utilities')!.category.id).toBe(util);
    expect(names[names.length - 1]).toBe('Other');
  });

  it('restoring an older backup also adds the new categories', () => {
    const { db } = setup();
    const b = JSON.parse(JSON.stringify(exportBackup(db)));
    b.schemaVersion = 3;
    b.tables.accounts = b.tables.accounts.filter((r: { name: string; parent_id: number | null }) => !(r.parent_id == null && ['Insurance', 'Praying'].includes(r.name)));
    restoreBackup(db, b);
    expect(topExpense(db)).toEqual(expect.arrayContaining(['Insurance', 'Praying']));
  });

  it('upgrading keeps a seeded credit card that was used', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 6);
    const card = db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, currency, grp, created_at) VALUES ('2010', 'Credit Card', 'liability', 'credit_card', 'SGD', 'card', 'x')`,
      []
    ).lastInsertRowId;
    const tx = db.runSync(`INSERT INTO transactions (date, kind, reference, description, created_at, updated_at) VALUES ('2026-10-01', 'payment', 'P1', 'Dinner', 'x', 'x')`, []).lastInsertRowId;
    db.runSync(
      `INSERT INTO entries (transaction_id, line_no, account_id, debit, credit, currency, fx_amount) VALUES (?, 1, ?, 0, 4550, 'SGD', 4550), (?, 2, ?, 4550, 0, 'SGD', 4550)`,
      [tx, card, tx, getAccountByCode(db, '5012')!.id]
    );
    migrate(db);
    expect(getAccountByCode(db, '2010')!.id).toBe(card);
  });

  it('upgrading removes an unused seeded credit card along with its initial balance', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 6);
    const card = db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, currency, grp, created_at) VALUES ('2010', 'Credit Card', 'liability', 'credit_card', 'SGD', 'card', 'x')`,
      []
    ).lastInsertRowId;
    setInitialBalance(db, card, 120_00);
    migrate(db);
    expect(getAccountByCode(db, '2010')).toBeNull();
    expect(db.getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM transactions WHERE kind = 'opening'`, [])!.n).toBe(0);
  });

  it('fresh books include a Joint Account and a Debit Card linked to the bank', () => {
    const { db, a } = setup();
    const accts = listMoneyAccounts(db);
    const debit = accts.find((x) => x.name === 'Debit Card')!;
    expect([debit.grp, debit.payment_account_id]).toEqual(['debit_card', a('1110').parent_id]);
    expect(accts.find((x) => x.name === 'Joint Account')!.grp).toBe('joint');
  });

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

  it('a credit card can be paid from a joint account', () => {
    const { db } = setup();
    const bankId = createBank(db, { name: 'OCBC', logo: 'ocbc' });
    const joint = createMoneyAccount(db, { name: 'Joint', grp: 'joint', currency: 'SGD', includeInTotals: true, bankId });
    expect(() =>
      createMoneyAccount(db, { name: 'Card', grp: 'card', currency: 'SGD', includeInTotals: true, paymentAccountId: joint })
    ).not.toThrow();
  });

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

describe('banks and multi-currency bank accounts (schema v5)', () => {
  // Written with raw SQL: the books are at an older schema version than the repositories expect.
  const opening = (db: ReturnType<typeof createTestDb>, id: number, cents: number) => {
    const tx = db.runSync(
      `INSERT INTO transactions (date, kind, reference, description, created_at, updated_at) VALUES ('2026-01-01', 'opening', 'OB-1', 'Opening', 'x', 'x')`,
      []
    ).lastInsertRowId;
    db.runSync(`INSERT INTO entries (transaction_id, line_no, account_id, debit, credit, currency, fx_amount) VALUES (?, 1, ?, ?, 0, 'SGD', ?)`, [tx, id, cents, cents]);
    db.runSync(`INSERT INTO entries (transaction_id, line_no, account_id, debit, credit, currency, fx_amount) VALUES (?, 2, ?, 0, ?, 'SGD', ?)`, [
      tx,
      getAccountByCode(db, '3000')!.id,
      cents,
      cents,
    ]);
  };

  it('fresh books put the default bank accounts under one bank, each holding the main currency', () => {
    const { db, a } = setup();
    expect(listBanks(db).map((b) => [b.name, b.logo])).toEqual([['My Bank', null]]);
    const headers = listBankAccounts(db);
    expect(headers.map((h) => [h.name, h.grp, h.is_placeholder])).toEqual([['Bank Account', 'accounts', 1], ['Joint Account', 'joint', 1]]);
    expect(listCurrencyRows(db, headers[0].id).map((r) => [r.id, r.currency])).toEqual([[a('1110').id, 'SGD']]);
    // Headers are never posted to and never listed as postable accounts.
    expect(listMoneyAccounts(db).some((x) => x.is_placeholder)).toBe(false);
    expect(a('2010').payment_account_id).toBe(headers[0].id);
  });

  it('upgrading recognises the bank from the name and merges same-named accounts in different currencies', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 4);
    const add = (code: string, name: string, grp: string, currency: string) =>
      db.runSync(
        `INSERT INTO accounts (code, name, type, subtype, currency, grp, created_at) VALUES (?, ?, 'asset', 'bank', ?, ?, 'x')`,
        [code, name, currency, grp]
      ).lastInsertRowId;
    const sgd = add('1201', 'DBS Multiplier', 'accounts', 'SGD');
    const usd = add('1202', 'DBS Multiplier', 'accounts', 'USD');
    add('1203', 'OCBC 360', 'savings', 'SGD');
    // A card as the old seed made it, linked to the USD row.
    db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, currency, grp, payment_account_id, created_at)
       VALUES ('2010', 'Credit Card', 'liability', 'credit_card', 'SGD', 'card', ?, 'x')`,
      [usd]
    );
    opening(db, sgd, 1000_00);
    migrate(db, 6); // v7 would remove the unused card this test links

    // "My Bank" holds the default accounts.
    expect(listBanks(db).map((b) => b.logo ?? '').sort()).toEqual(['', 'dbs', 'ocbc']);
    const dbs = listBankAccounts(db).find((h) => h.name === 'DBS Multiplier')!;
    expect(dbs.bank_logo).toBe('dbs');
    // Same ids, so history, repeats and favourites still point at them.
    expect(listCurrencyRows(db, dbs.id).map((r) => [r.id, r.currency])).toEqual([[sgd, 'SGD'], [usd, 'USD']]);
    expect(getAccountByCode(db, '1203')!.parent_id).toBe(listBankAccounts(db).find((h) => h.name === 'OCBC 360')!.id);
    expect(getAccountByCode(db, '2010')!.payment_account_id).toBe(dbs.id);
    expect(moneyAccountBalances(db, '2026-10-20').find((b) => b.account.id === sgd)!.native).toBe(1000_00);
  });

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

  it('restoring a backup from before banks groups its bank accounts', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 4);
    // exportBackup needs the current schema, so build the v4 file by hand.
    const tables: Record<string, unknown[]> = {};
    for (const t of TABLES.filter((x) => x !== 'banks' && !x.startsWith('import_'))) tables[t] = db.getAllSync(`SELECT * FROM ${t}`, []);
    const b = { app: 'ledger', schemaVersion: 4, exportedAt: '', tables };
    const copy = createTestDb();
    restoreBackup(copy, b);
    expect(listBankAccounts(copy).map((h) => h.name)).toEqual(['Bank Account', 'Joint Account']);
    expect(getAccountByCode(copy, '1110')!.parent_id).not.toBeNull();
  });
});

describe('household / personal expenses and investment platforms (schema v6)', () => {
  const pay = (db: ReturnType<typeof createTestDb>, a: (c: string) => Account, cents: number, scope?: 'personal' | 'household') =>
    createTransaction(db, {
      date: '2026-10-05',
      kind: 'payment',
      description: '',
      scope,
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5011'), amount: cents }] }),
    });

  it('Stats, Note and Budget filter by Household / Personal; budget amounts stay the same', () => {
    const { db, a } = setup();
    const at = (cents: number, category: string, note: string, scope?: 'household') =>
      createTransaction(db, {
        date: '2026-10-05',
        kind: 'payment',
        description: note,
        scope,
        entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a(category), amount: cents }] }),
      });
    at(10_00, '5011', 'Snacks'); // personal groceries
    at(40_00, '5011', 'Weekly shop', 'household');
    at(30_00, '5090', 'Clinic'); // personal health
    const food = a('5011').parent_id!;
    const { from, to } = { from: '2026-10-01', to: '2026-10-31' };
    const totals = (scope?: 'all' | 'household' | 'personal') =>
      categoryTotals(db, 'expense', from, to, undefined, scope).map((c) => [c.id, c.amount]);
    expect(totals('all')).toEqual(expect.arrayContaining([[food, 50_00], [a('5090').id, 30_00]]));
    expect(totals('household')).toEqual([[food, 40_00]]);
    expect(totals('personal')).toEqual(expect.arrayContaining([[food, 10_00], [a('5090').id, 30_00]]));
    // Drill-down into Food keeps the filter.
    expect(categoryTotals(db, 'expense', from, to, food, 'household').map((c) => c.amount)).toEqual([40_00]);
    expect(noteTotals(db, 'expense', from, to, 'household').map((n) => n.note)).toEqual(['Weekly shop']);
    expect(noteTotals(db, 'expense', from, to, 'personal').map((n) => n.note).sort()).toEqual(['Clinic', 'Snacks']);
    // Only expenses have a scope: filtered income is empty.
    expect(categoryTotals(db, 'income', from, to, undefined, 'household')).toEqual([]);

    setBudget(db, food, '', 100_00);
    const budget = (scope?: 'all' | 'household' | 'personal') => {
      const line = getBudgetSummary(db, from, to, '2026-10', scope).lines.find((l) => l.accountId === food)!;
      return [line.budget, line.spent];
    };
    expect(budget('all')).toEqual([100_00, 50_00]);
    expect(budget('household')).toEqual([100_00, 40_00]);
    expect(budget('personal')).toEqual([100_00, 10_00]);
  });

  it('expenses are personal unless marked household; the filters show only those expenses', () => {
    const { db, a } = setup();
    pay(db, a, 10_00);
    const house = pay(db, a, 25_00, 'household');
    createTransaction(db, {
      date: '2026-10-05',
      kind: 'receipt',
      description: 'Pay',
      scope: 'household', // ignored: only expenses have a scope
      entries: buildReceipt({ baseCurrency: 'SGD', money: a('1110'), lines: [{ account: a('4010'), amount: 500_00 }] }),
    });
    const range = { from: '2026-10-01', to: '2026-10-31' };
    expect(listTxRows(db, range).map((r) => [r.kind, r.scope])).toEqual(
      expect.arrayContaining([['payment', 'personal'], ['payment', 'household'], ['receipt', null]])
    );
    expect(listTxRows(db, { ...range, scope: 'household' }).map((r) => r.id)).toEqual([house]);
    expect(listTxRows(db, { ...range, scope: 'personal' })).toHaveLength(1);
    expect(sumTotals(dailyTotals(db, range.from, range.to), range.from, range.to)).toEqual({ income: 500_00, expense: 35_00 });
    expect(sumTotals(dailyTotals(db, range.from, range.to, 'household'), range.from, range.to)).toEqual({ income: 0, expense: 25_00 });
    expect(spendingByAccount(db, range.from, range.to, 'personal').map((x) => x.amount)).toEqual([10_00]);

    // Editing can move an expense between the two.
    const tx = getTransaction(db, house)!;
    updateTransaction(db, house, { ...toInput(tx), scope: 'personal' });
    expect(listTxRows(db, { ...range, scope: 'household' })).toEqual([]);
  });

  it('repeats and instalments keep the household tag', () => {
    const { db, a } = setup();
    createRepeating(db, { ...expense(a, '1110', '5061', '1500', '2026-09-01', 'Rent'), scope: 'household' }, 'monthly', null);
    postDueRecurrences(db, '2026-10-15');
    expect(listTxRows(db, { from: '2026-09-01', to: '2026-10-31', scope: 'household' })).toHaveLength(2);
  });

  it('upgrading tags existing expenses personal and recognises investment platforms by name', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 5);
    const syfe = db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, currency, grp, created_at) VALUES ('1301', 'Syfe Core', 'asset', 'investment', 'SGD', 'investments', 'x')`,
      []
    ).lastInsertRowId;
    const tx = db.runSync(
      `INSERT INTO transactions (date, kind, reference, description, created_at, updated_at) VALUES ('2026-10-01', 'payment', 'P-1', '', 'x', 'x')`,
      []
    ).lastInsertRowId;
    migrate(db);
    expect(getAccount(db, syfe)!.brand).toBe('syfe');
    expect(db.getFirstSync<{ scope: string }>('SELECT scope FROM transactions WHERE id = ?', [tx])!.scope).toBe('personal');
  });

  it('an investment can have a platform; other groups never keep one', () => {
    const { db } = setup();
    const inv = createMoneyAccount(db, { name: 'Robo', grp: 'investments', currency: 'SGD', includeInTotals: true, brand: 'endowus' });
    expect(getAccount(db, inv)!.brand).toBe('endowus');
    const cash = createMoneyAccount(db, { name: 'Wallet', grp: 'cash', currency: 'SGD', includeInTotals: true, brand: 'endowus' });
    expect(getAccount(db, cash)!.brand).toBeNull();
    expect(() => createMoneyAccount(db, { name: 'X', grp: 'investments', currency: 'SGD', includeInTotals: true, brand: 'nope' })).toThrow(/platform/);
  });
});

describe('repeat, instalments, favourites', () => {
  it('monthly repeat posts the first now and catches up exactly once', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1110', '5061', '1500', '2026-07-01', 'Rent'), 'monthly', null);
    expect(postDueRecurrences(db, '2026-10-04')).toBe(3); // Aug, Sep, Oct
    expect(postDueRecurrences(db, '2026-10-04')).toBe(0); // idempotent
    const rows = listTxRows(db, { from: '2026-01-01', to: '2026-12-31' });
    expect(rows.map((r) => r.date)).toEqual(['2026-10-01', '2026-09-01', '2026-08-01', '2026-07-01']);
    expect(rows.every((r) => r.recurrence_id != null && r.amount === 150000)).toBe(true);
    const [rec] = listRecurrences(db);
    expect(rec.next_date).toBe('2026-11-01');
    stopRecurrence(db, rec.id);
    expect(postDueRecurrences(db, '2027-12-31')).toBe(0);
  });

  it('the Repeat search filter lists only transactions from repeat schedules (not instalments)', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1110', '5061', '1500', '2026-09-01', 'Rent'), 'monthly', null);
    createInstallments(db, expense(a, '1110', '5030', '300', '2026-09-01', 'Phone'), 3);
    const rows = listTxRows(db, { from: '2026-01-01', to: '2026-12-31', repeating: true });
    expect(rows.map((r) => r.description)).toEqual(['Rent']);
  });

  it('repeat stops at the end date', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1010', '5013', '4.50', '2026-10-01'), 'weekly', '2026-10-20');
    expect(postDueRecurrences(db, '2026-12-31')).toBe(2); // 8th, 15th
    expect(listRecurrences(db)[0]).toMatchObject({ active: 0, next_date: null });
  });

  it('a schedule whose account disappears is stopped instead of failing every launch', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1110', '5030', '20', '2026-09-01'), 'monthly', null);
    db.runSync('UPDATE accounts SET is_active = 0 WHERE code = ?', ['5030']);
    expect(postDueRecurrences(db, '2026-10-04')).toBe(0);
    expect(listRecurrences(db)[0].active).toBe(0);
  });

  it('instalments split across months on the card', () => {
    const { db, a } = setup();
    createInstallments(db, expense(a, '2010', '5070', '1000', '2026-10-04', 'Laptop'), 3);
    const rows = listTxRows(db, { from: '2026-01-01', to: '2027-12-31' }).reverse();
    expect(rows.map((r) => [r.date, r.amount, r.installment])).toEqual([
      ['2026-10-04', 33333, '1/3'],
      ['2026-11-04', 33333, '2/3'],
      ['2026-12-04', 33334, '3/3'],
    ]);
  });

  it('instalments are all-or-nothing', () => {
    const { db, a } = setup();
    db.execSync(`CREATE TRIGGER fail_dec BEFORE INSERT ON transactions WHEN NEW.date = '2026-12-04' BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    expect(() => createInstallments(db, expense(a, '2010', '5070', '1000', '2026-10-04', 'Laptop'), 3)).toThrow('boom');
    expect(listTxRows(db, { from: '2026-01-01', to: '2027-12-31' })).toHaveLength(0);
  });

  it('a repeating transaction that fails to post leaves no schedule behind', () => {
    const { db, a } = setup();
    db.execSync(`CREATE TRIGGER fail_first BEFORE INSERT ON transactions BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    expect(() => createRepeating(db, expense(a, '1110', '5030', '20', '2026-09-01'), 'monthly', null)).toThrow('boom');
    expect(listRecurrences(db)).toHaveLength(0);
  });

  it('restore rejects an unbalanced backup and leaves the books untouched', () => {
    const { db, a } = setup();
    createTransaction(db, { date: '2026-10-04', kind: 'payment', description: 'x', entries: formToEntries(expense(a, '1010', '5013', '5', '2026-10-04'), buildFormContext(db)) });
    const b = JSON.parse(JSON.stringify(exportBackup(db)));
    b.tables.entries.find((e: { debit: number }) => e.debit > 0).debit += 100;
    expect(() => restoreBackup(db, b)).toThrow(/unbalanced/);
    expect(listTxRows(db, { from: '2026-01-01', to: '2027-12-31' })).toHaveLength(1);
  });

  it('backups read large tables in pages without losing rows', () => {
    const { db } = setup();
    for (let i = 0; i < 2500; i++) db.runSync(`INSERT INTO audit_log (ts, action, entity, entity_id) VALUES ('x', 'test', 't', ?)`, [i]);
    const rows = exportBackup(db).tables.audit_log;
    expect(rows.filter((r) => r.action === 'test')).toHaveLength(2500);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it('backups cover every table in the schema', () => {
    const { db } = setup();
    const names = db
      .getAllSync<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'legacy_%'`, [])
      .map((r) => r.name)
      .sort();
    expect(names).toEqual([...TABLES].sort());
  });

  it('a category drill-down sums only that category', () => {
    const { db, a } = setup();
    const post = (cat: string, amt: string) =>
      createTransaction(db, { date: '2026-10-04', kind: 'payment', description: '', entries: formToEntries(expense(a, '1010', cat, amt, '2026-10-04'), buildFormContext(db)) });
    post('5013', '5');
    post('5030', '7');
    const food = a('5013').parent_id ?? a('5013').id;
    const total = categoryTotals(db, 'expense', '2026-10-01', '2026-10-31', food).reduce((s, c) => s + c.amount, 0);
    expect(total).toBe(categoryTotals(db, 'expense', '2026-10-01', '2026-10-31').find((c) => c.id === food)!.amount);
  });

  it('refuses to open a database from a newer app version', () => {
    const { db } = setup();
    db.execSync('PRAGMA user_version = 99');
    expect(() => migrate(db)).toThrow(/newer version/);
  });

  it('favourites are starred transactions: kept through edits, gone when deleted', () => {
    const { db, a } = setup();
    const ctx = buildFormContext(db);
    const v = expense(a, '1010', '5013', '6.80', '2026-10-04', 'Bubble tea');
    const id = createTransaction(db, { date: v.date, kind: 'payment', description: v.description, entries: formToEntries(v, ctx) });
    const other = createTransaction(db, { date: v.date, kind: 'payment', description: 'Other', entries: formToEntries(v, ctx) });
    expect(isStarred(db, id)).toBe(false);
    setStarred(db, id, true);
    expect(listStarred(db).map((r) => [r.id, r.description, r.starred])).toEqual([[id, 'Bubble tea', 1]]);
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31' }).find((r) => r.id === other)!.starred).toBe(0);
    updateTransaction(db, id, { ...toInput(getTransaction(db, id)!), description: 'Bubble tea (large)' });
    expect(isStarred(db, id)).toBe(true);
    voidTransaction(db, id, 'Deleted');
    expect(listStarred(db)).toHaveLength(0);
    setStarred(db, other, true);
    setStarred(db, other, false);
    expect(listStarred(db)).toHaveLength(0);
  });
});

describe('stats and budgets', () => {
  function activity() {
    const { db, a } = setup();
    const post = (v: TxFormValues) => createRepeatingFree(db, v);
    post(expense(a, '1110', '5011', '80', '2026-10-01', 'NTUC'));
    post(expense(a, '2010', '5012', '45.50', '2026-10-02', 'Dinner'));
    post(expense(a, '1010', '5042', '18', '2026-10-02', 'Grab'));
    post({ ...emptyForm('receipt', '2026-10-01'), moneyAccountId: a('1110').id, description: 'Oct pay', lines: [{ accountId: a('4010').id, amount: '5000', side: 'cr', rate: '', memo: '' }] });
    return { db, a };
  }
  function createRepeatingFree(db: ReturnType<typeof createTestDb>, v: TxFormValues) {
    return createTransaction(db, { date: v.date, kind: v.mode as 'payment', description: v.description, entries: formToEntries(v, buildFormContext(db)) });
  }

  it('daily totals and category roll-ups agree with the P&L', () => {
    const { db } = activity();
    const days = dailyTotals(db, '2026-10-01', '2026-10-31');
    expect(days).toEqual([
      { date: '2026-10-01', income: 500000, expense: 8000 },
      { date: '2026-10-02', income: 0, expense: 6350 },
    ]);
    const t = sumTotals(days, '2026-10-01', '2026-10-31');
    const pl = getProfitAndLoss(db, '2026-10-01', '2026-10-31', false);
    expect(t.income).toBe(pl.income.total);
    expect(t.expense).toBe(pl.expenses.total);

    const cats = categoryTotals(db, 'expense', '2026-10-01', '2026-10-31');
    expect(cats.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 12550],
      ['Transport', 1800],
    ]);
    const food = cats[0];
    expect(categoryTotals(db, 'expense', '2026-10-01', '2026-10-31', food.id).map((c) => c.name).sort()).toEqual(['Eating Out', 'Groceries']);
    expect(noteTotals(db, 'expense', '2026-10-01', '2026-10-31')[0]).toMatchObject({ note: 'NTUC', amount: 8000 });
  });

  it('transaction rows show account, category and amount; deleted ones disappear', () => {
    const { db } = activity();
    const rows = listTxRows(db, { from: '2026-10-01', to: '2026-10-31' });
    const dinner = rows.find((r) => r.description === 'Dinner')!;
    expect(dinner).toMatchObject({ kind: 'payment', account_name: 'Credit Card', category_name: 'Eating Out', parent_category_name: 'Food', amount: 4550 });
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31', search: 'food' })).toHaveLength(2);
    voidTransaction(db, dinner.id, 'Deleted');
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31' })).toHaveLength(3);
    expect(dailyTotals(db, '2026-10-02', '2026-10-02')[0].expense).toBe(1800);
    expect(getTrialBalance(db, '2026-12-31').balanced).toBe(true);
  });

  it('Export to spreadsheet: one row per transaction, oldest first, no deleted ones, formulas kept as text', () => {
    const { db, a } = activity();
    createRepeatingFree(db, expense(a, '1010', '5011', '3', '2025-12-31', '=HYPERLINK("x")'));
    const dinner = listTxRows(db, { from: '2026-10-01', to: '2026-10-31' }).find((r) => r.description === 'Dinner')!;
    voidTransaction(db, dinner.id, 'Deleted');

    const lines = transactionsCsv(db).trimEnd().split('\r\n');
    expect(lines[0]).toBe('Date,Time,Type,Account,Category,Subcategory,To account,Amount,Currency,Amount (SGD),Note,Description,For');
    expect(lines).toHaveLength(1 + 4); // no Dinner, no opening balances
    expect(lines[1]).toBe(`2025-12-31,,Expense,Cash,Food,Groceries,,3.00,SGD,3.00,"'=HYPERLINK(""x"")",,Personal`);
    expect(lines.some((l) => l.includes('Income') && l.includes('Oct pay') && l.includes('5000.00'))).toBe(true);
    expect(lines.some((l) => l.includes('Dinner'))).toBe(false);

    const october = transactionsCsv(db, { from: '2026-10-01', to: '2026-10-31' }).trimEnd().split('\r\n');
    expect(october).toHaveLength(1 + 3);
    expect(october.slice(1).every((l) => l.startsWith('2026-10-'))).toBe(true);
    expect(countTransactions(db, { from: '2026-10-01', to: '2026-10-31' })).toBe(3);
    expect(countTransactions(db, { from: '2025-01-01', to: '2025-12-31' })).toBe(1);
    expect(transactionsCsv(db, { from: '2024-01-01', to: '2024-12-31' }).trimEnd().split('\r\n')).toHaveLength(1);
  });

  it('budgets: default, monthly override, over-budget', () => {
    const { db, a } = activity();
    setBudget(db, a('5010').id, '', 10000);
    setBudget(db, a('5040').id, '', 5000);
    let s = getBudgetSummary(db, '2026-10-01', '2026-10-31', '2026-10');
    expect(s.lines.find((l) => l.name === 'Food')).toMatchObject({ budget: 10000, spent: 12550, over: true });
    setBudget(db, a('5010').id, '2026-10', 20000);
    s = getBudgetSummary(db, '2026-10-01', '2026-10-31', '2026-10');
    expect(s.lines.find((l) => l.name === 'Food')).toMatchObject({ budget: 20000, over: false });
    expect(s.totalBudget).toBe(25000);
    expect(getBudgetSummary(db, '2026-11-01', '2026-11-30', '2026-11').totalBudget).toBe(15000);
  });
});

describe('categories', () => {
  it('add, reorder, hide used, delete unused', () => {
    const { db, a } = setup();
    const coffee = createCategory(db, { type: 'expense', name: 'Coffee', icon: '☕', parentId: a('5010').id });
    expect(listCategories(db, 'expense').find((g) => g.category.name === 'Food')!.subcategories.map((s) => s.name)).toContain('Coffee');
    expect(() => createCategory(db, { type: 'expense', name: 'Too deep', icon: null, parentId: coffee })).toThrow(/one level/);
    const before = listCategories(db, 'expense').map((g) => g.category.name);
    moveCategory(db, a('5020').id, -1);
    const after = listCategories(db, 'expense').map((g) => g.category.name);
    expect(after.indexOf('Social Life')).toBe(before.indexOf('Social Life') - 1);
    expect(removeCategory(db, coffee)).toBe('deleted');
    createTransaction(db, {
      date: '2026-10-01',
      kind: 'payment',
      description: '',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5030'), amount: 100 }] }),
    });
    expect(removeCategory(db, a('5030').id)).toBe('hidden');
    expect(listCategories(db, 'expense').map((g) => g.category.name)).not.toContain('Pets');
    expect(listAccounts(db).find((x) => x.code === '5030')).toBeDefined();
  });
});

describe('backup v2', () => {
  it('includes budgets, favourites and schedules', () => {
    const { db, a } = setup();
    setBudget(db, a('5010').id, '', 30000);
    const tea = expense(a, '1010', '5013', '3', '2026-10-01');
    setStarred(db, createTransaction(db, { date: tea.date, kind: 'payment', description: 'Tea', entries: formToEntries(tea, buildFormContext(db)) }), true);
    createRepeating(db, expense(a, '1110', '5061', '1500', '2026-10-01'), 'monthly', null);
    const copy = createTestDb();
    restoreBackup(copy, JSON.parse(JSON.stringify(exportBackup(db))));
    expect(listStarred(copy)).toHaveLength(1);
    expect(listRecurrences(copy)).toHaveLength(1);
    expect(getBudgetSummary(copy, '2026-10-01', '2026-10-31', '2026-10').totalBudget).toBe(30000);
  });

  it('restores a v1 backup that has no v2 tables', () => {
    const { db } = setup();
    const b = JSON.parse(JSON.stringify(exportBackup(db)));
    b.schemaVersion = 1;
    for (const t of ['budgets', 'favorites', 'attachments', 'recurrences']) delete b.tables[t];
    expect(() => restoreBackup(createTestDb(), b)).not.toThrow();
  });
});

describe('cloud sync snapshots', () => {
  it('applies a snapshot, keeps this device’s import choices and drops old passcode settings', () => {
    const { db: src, a } = setup();
    createTransaction(src, {
      date: '2026-10-01',
      kind: 'payment',
      description: 'Lunch',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5012'), amount: 1250 }] }),
    });
    const snap = buildSnapshot(src, 4, 'phone-a');

    // The other phone still runs an older build with the passcode on.
    setSetting(src, 'passcode_enabled', '1');
    const fromOlderPhone = buildSnapshot(src, 5, 'phone-a');

    const dst = createTestDb();
    setSetting(dst, 'capture_paste', '1');
    expect(hasLocalData(dst)).toBe(false);
    applySnapshot(dst, JSON.parse(JSON.stringify(snap)));
    expect(hasLocalData(dst)).toBe(true);
    expect(getSetting(dst, 'capture_paste')).toBe('1');
    applySnapshot(dst, JSON.parse(JSON.stringify(fromOlderPhone)));
    expect(getSetting(dst, 'passcode_enabled')).toBeNull();
    expect(getSetting(dst, 'capture_paste')).toBe('1');
    expect(snap.version).toBe(4);
  });

  it('rejects files that are not sync snapshots', () => {
    expect(() => applySnapshot(createTestDb(), { app: 'other' })).toThrow();
  });

  it('starts empty books for a new account but keeps this device’s import choices', () => {
    const { db, a } = setup();
    createTransaction(db, {
      date: '2026-10-01',
      kind: 'payment',
      description: 'Lunch',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5012'), amount: 1250 }] }),
    });
    setSetting(db, 'capture_paste', '1');
    startEmptyBooks(db);
    expect(hasLocalData(db)).toBe(false);
    expect(getSetting(db, 'onboarded')).toBeNull();
    expect(getSetting(db, 'capture_paste')).toBe('1');
    // Fresh books are seeded with passcode_enabled = '0' by an old migration; it is removed too.
    expect(getSetting(db, 'passcode_enabled')).toBeNull();
    expect(getAccountByCode(db, '1010')).toBeTruthy();
  });
});
