// Seeded books and upgrades (migrations) on a real (in-memory) SQLite database.
import { getAccount, getAccountByCode } from '../accounts';
import { listCategories } from '../categories';
import { exportBackup, restoreBackup, TABLES } from '../backup';
import { listBanks } from '../banks';
import { listBankAccounts, listCurrencyRows, listMoneyAccounts, moneyAccountBalances, setInitialBalance } from '../moneyAccounts';
import { migrate } from '../schema';
import { listTxRows } from '../stats';
import { createTestDb, setup } from './testDb';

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

  it('restoring a backup from before banks groups its bank accounts', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 4);
    // exportBackup needs the current schema, so build the v4 file by hand.
    const tables: Record<string, unknown[]> = {};
    // Tables added after v4 (banks v5, import_* v8, investment_values v10) are not in the file.
    for (const t of TABLES.filter((x) => x !== 'banks' && !x.startsWith('import_') && x !== 'investment_values')) tables[t] = db.getAllSync(`SELECT * FROM ${t}`, []);
    const b = { app: 'ledger', schemaVersion: 4, exportedAt: '', tables };
    const copy = createTestDb();
    restoreBackup(copy, b);
    expect(listBankAccounts(copy).map((h) => h.name)).toEqual(['Bank Account', 'Joint Account']);
    expect(getAccountByCode(copy, '1110')!.parent_id).not.toBeNull();
  });
});

describe('household / personal expenses and investment platforms (schema v6)', () => {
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
});

describe('repeat, instalments, favourites', () => {
  it('refuses to open a database from a newer app version', () => {
    const { db } = setup();
    db.execSync('PRAGMA user_version = 99');
    expect(() => migrate(db)).toThrow(/newer version/);
  });
});
