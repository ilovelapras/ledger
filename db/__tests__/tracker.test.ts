// Money Manager-style features on a real (in-memory) SQLite database.
import { emptyForm, formToEntries, type TxFormValues } from '../../domain/txForm';
import { buildFormContext } from '../formContext';
import { buildPayment } from '../../domain/posting';
import { getAccountByCode, listAccounts } from '../accounts';
import { getBudgetSummary, setBudget } from '../budgets';
import { createCategory, listCategories, moveCategory, removeCategory } from '../categories';
import { exportBackup, restoreBackup, TABLES } from '../backup';
import { deleteFavorite, listFavorites, saveFavorite } from '../favorites';
import {
  createMoneyAccount,
  getCardStatus,
  getInitialBalance,
  listMoneyAccounts,
  moneyAccountBalances,
  removeMoneyAccount,
  setInitialBalance,
} from '../moneyAccounts';
import { createInstallments, createRepeating, listRecurrences, postDueRecurrences, stopRecurrence } from '../recurrences';
import { getProfitAndLoss, getTrialBalance } from '../reports';
import { migrate } from '../schema';
import { getSetting, setSetting } from '../settings';
import { applySnapshot, buildSnapshot, hasLocalData } from '../sync';
import { categoryTotals, dailyTotals, listTxRows, noteTotals, sumTotals } from '../stats';
import { createTransaction, voidTransaction } from '../transactions';
import { createTestDb } from './testDb';

function setup() {
  const db = createTestDb();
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
  it('fresh books get Money Manager categories and accounts', () => {
    const { db } = setup();
    expect(listMoneyAccounts(db).map((x) => x.name)).toEqual(['Cash', 'Bank Account', 'Joint Account', 'Credit Card', 'Debit Card']);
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
    migrate(db);
    expect(getAccountByCode(db, '5110')!.name).toBe('Groceries'); // v1 chart kept
    expect(getAccountByCode(db, '1100')!.grp).toBe('accounts');
    expect(getAccountByCode(db, card.code)!.grp).toBe('card');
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
    expect(listMoneyAccounts(db).find((x) => x.id === debit)?.payment_account_id).toBe(a('1110').id);
    setInitialBalance(db, a('1110').id, 5000);
    const bal = moneyAccountBalances(db, '2026-12-31');
    const bank = bal.find((x) => x.account.id === a('1110').id)!;
    const mirror = bal.find((x) => x.account.id === debit)!;
    expect(bank.native).toBe(5000);
    expect(mirror).toMatchObject({ native: bank.native, base: bank.base, mirrorOf: bank.account.id });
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

  it('fresh books include a Joint Account and a Debit Card linked to the bank', () => {
    const { db, a } = setup();
    const accts = listMoneyAccounts(db);
    const debit = accts.find((x) => x.name === 'Debit Card')!;
    expect([debit.grp, debit.payment_account_id]).toEqual(['debit_card', a('1110').id]);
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
    const joint = createMoneyAccount(db, { name: 'Joint', grp: 'joint', currency: 'SGD', includeInTotals: true });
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
    expect([saved.payment_account_id, saved.maturity_date]).toEqual([bank, '2027-03-12']);
    expect(() =>
      createMoneyAccount(db, { name: 'Bad', grp: 'investments', currency: 'SGD', includeInTotals: true, paymentAccountId: a('2010').id })
    ).toThrow(/bank account/);
    const cash = createMoneyAccount(db, { name: 'Wallet', grp: 'cash', currency: 'SGD', includeInTotals: true, paymentAccountId: bank, maturityDate: '2027-01-01' });
    const c = listMoneyAccounts(db).find((x) => x.id === cash)!;
    expect([c.payment_account_id, c.maturity_date]).toEqual([null, null]);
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

  it('favourites round-trip a template', () => {
    const { db, a } = setup();
    const v = expense(a, '1010', '5013', '6.80', '2026-10-04', 'Bubble tea');
    saveFavorite(db, 'Bubble tea', v);
    const [f] = listFavorites(db);
    expect(f.template).toMatchObject({ mode: 'payment', description: 'Bubble tea', lines: [{ amount: '6.80' }] });
    expect(f.template).not.toHaveProperty('date');
    deleteFavorite(db, f.id);
    expect(listFavorites(db)).toHaveLength(0);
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
    saveFavorite(db, 'Tea', expense(a, '1010', '5013', '3', '2026-10-01'));
    createRepeating(db, expense(a, '1110', '5061', '1500', '2026-10-01'), 'monthly', null);
    const copy = createTestDb();
    restoreBackup(copy, JSON.parse(JSON.stringify(exportBackup(db))));
    expect(listFavorites(copy)).toHaveLength(1);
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
  it('applies a snapshot but keeps this device’s lock settings', () => {
    const { db: src, a } = setup();
    createTransaction(src, {
      date: '2026-10-01',
      kind: 'payment',
      description: 'Lunch',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5012'), amount: 1250 }] }),
    });
    const snap = buildSnapshot(src, 4, 'phone-a');

    const dst = createTestDb();
    setSetting(dst, 'passcode_enabled', '1');
    expect(hasLocalData(dst)).toBe(false);
    applySnapshot(dst, JSON.parse(JSON.stringify(snap)));
    expect(hasLocalData(dst)).toBe(true);
    expect(getSetting(dst, 'passcode_enabled')).toBe('1');
    expect(snap.version).toBe(4);
  });

  it('rejects files that are not sync snapshots', () => {
    expect(() => applySnapshot(createTestDb(), { app: 'other' })).toThrow();
  });
});
