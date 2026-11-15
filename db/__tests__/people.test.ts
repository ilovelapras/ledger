// Money between you and friends: refunds, split bills, what people owe, paying back.
import { parseAlert } from '../../domain/importing/alerts';
import { equalShare, myShare, postingValues, type FriendValues } from '../../domain/split';
import { emptyForm, formToEntries, MODE_TO_KIND, type TxFormValues } from '../../domain/txForm';
import { getAccountByCode } from '../accounts';
import { buildFormContext } from '../formContext';
import { addCandidates, confirmItems, listPending } from '../imports';
import { addPerson, listPeople, personInText } from '../people';
import { categoryTotals, dailyTotals, listTxRows, rowTotals, txRowTotals } from '../stats';
import { createTransaction, getTransaction } from '../transactions';
import { transactionEntryValues } from '../entryForm';
import { exportBackup, restoreBackup } from '../backup';
import { migrate, repairEarlyV8, SCHEMA_VERSION } from '../schema';
import { createTestDb } from './testDb';

const OCT = ['2026-10-01', '2026-10-31'] as const;

function setup() {
  const db = createTestDb();
  const a = (code: string) => getAccountByCode(db, code)!.id;
  /** Saves form values the way the entry form does (splits and paybacks through postingValues). */
  const save = (v: TxFormValues & FriendValues) => {
    const posting = postingValues(v, 'SGD');
    return createTransaction(db, {
      date: v.date,
      kind: MODE_TO_KIND[posting.mode],
      description: v.description,
      scope: v.scope,
      entries: formToEntries(posting, buildFormContext(db)),
    });
  };
  const form = (mode: 'payment' | 'receipt', category: number, amount: string, extra: Partial<TxFormValues & FriendValues> = {}) => ({
    ...emptyForm(mode, '2026-10-10'),
    moneyAccountId: a('1110'),
    lines: [{ accountId: category, amount, side: mode === 'payment' ? ('dr' as const) : ('cr' as const), rate: '', memo: '' }],
    splits: [],
    incomeKind: 'income' as const,
    ...extra,
  });
  const food = () => categoryTotals(db, 'expense', ...OCT).find((c) => c.name === 'Food')?.amount ?? 0;
  const totals = () => dailyTotals(db, ...OCT).reduce((t, d) => ({ income: t.income + d.income, expense: t.expense + d.expense }), { income: 0, expense: 0 });
  return { db, a, save, form, food, totals };
}

describe('split shares', () => {
  it('splits equally, leaving any odd cent with you', () => {
    expect(equalShare(10000, 1)).toBe(5000);
    expect(equalShare(10000, 2)).toBe(3333);
    expect(myShare(10000, [{ personId: 1, amount: '33.33' }, { personId: 2, amount: '33.33' }], 'SGD')).toBe(3334);
  });
});

describe('refunds', () => {
  it('money back against an expense category lowers that spending, not income; scope nets too', () => {
    const { a, save, form, food, totals, db } = setup();
    save(form('payment', a('5012'), '100', { scope: 'household' }));
    const refund = save({ ...form('receipt', a('5012'), '75'), incomeKind: 'refund', scope: 'household' });
    expect(food()).toBe(2500);
    expect(totals()).toEqual({ income: 0, expense: 2500 });
    // Search results add up the same way.
    expect(rowTotals(listTxRows(db, { from: OCT[0], to: OCT[1] }))).toEqual({ income: 0, expense: 2500 });
    // …also when the list is capped: totals and count cover every match.
    expect(listTxRows(db, { from: OCT[0], to: OCT[1], limit: 1 })).toHaveLength(1);
    expect(txRowTotals(db, { from: OCT[0], to: OCT[1], limit: 1 })).toEqual({ count: 2, income: 0, expense: 2500 });
    expect(dailyTotals(db, ...OCT, 'household').reduce((s, d) => s + d.expense, 0)).toBe(2500);
    const row = listTxRows(db, { from: OCT[0], to: OCT[1] }).find((r) => r.id === refund)!;
    expect(row).toMatchObject({ kind: 'receipt', category_type: 'expense', scope: 'household' });
    // Editing brings it back as a refund.
    expect(transactionEntryValues(getTransaction(db, refund)!, buildFormContext(db))).toMatchObject({ incomeKind: 'refund', mode: 'receipt' });
  });
});

describe('people', () => {
  it('a split bill counts only your share; the friend owes the rest; editing keeps the split', () => {
    const { db, a, save, form, food } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    expect(addPerson(db, 'alex', 'SGD')).toBe(alex);
    const id = save(form('payment', a('5012'), '100', { splits: [{ personId: alex, amount: '50' }] }));
    expect(food()).toBe(5000);
    expect(rowTotals(listTxRows(db, { from: OCT[0], to: OCT[1] }))).toEqual({ income: 0, expense: 5000 });
    expect(txRowTotals(db, { from: OCT[0], to: OCT[1], split: true })).toEqual({ count: 1, income: 0, expense: 5000 });
    expect(listPeople(db)).toEqual([expect.objectContaining({ name: 'Alex', balance: 5000 })]);
    const row = listTxRows(db, { from: OCT[0], to: OCT[1] }).find((r) => r.id === id)!;
    expect([row.amount, row.category_amount]).toEqual([10000, 5000]);
    expect(transactionEntryValues(getTransaction(db, id)!, buildFormContext(db))).toMatchObject({
      lines: [{ accountId: a('5012'), amount: '100.00' }],
      splits: [{ personId: alex, amount: '50.00' }],
    });
  });

  it('paid back is a transfer from the friend: settles them, no income', () => {
    const { db, a, save, form, totals } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    save(form('payment', a('5012'), '100', { splits: [{ personId: alex, amount: '50' }] }));
    const back = save({ ...form('receipt', a('4010'), '50'), incomeKind: 'payback', fromId: alex });
    expect(getTransaction(db, back)!.kind).toBe('transfer');
    expect(listPeople(db)[0].balance).toBe(0);
    expect(totals()).toEqual({ income: 0, expense: 5000 });
  });

  it('a friend paying for you means you owe them', () => {
    const { db, a, save, form } = setup();
    const ben = addPerson(db, 'Ben', 'SGD');
    save({ ...form('payment', a('5012'), '20'), moneyAccountId: ben });
    expect(listPeople(db)[0].balance).toBe(-2000);
  });

  it('the Split search filter lists only bills split with friends', () => {
    const { db, a, save, form } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    save({ ...form('payment', a('5012'), '100', { splits: [{ personId: alex, amount: '50' }] }), description: 'Dinner' });
    save({ ...form('payment', a('5012'), '20'), description: 'Lunch' });
    save({ ...form('payment', a('5012'), '30'), moneyAccountId: alex, description: 'Alex paid' });
    save({ ...form('receipt', a('4010'), '50'), incomeKind: 'payback', fromId: alex, description: 'Paid back' });
    expect(listTxRows(db, { from: OCT[0], to: OCT[1], split: true }).map((r) => r.description)).toEqual(['Dinner']);
  });

  it('the import inbox suggests "paid back by" for money from a friend, and learns it', () => {
    const { db, a } = setup();
    const alex = addPerson(db, 'Alex', 'SGD');
    expect(personInText(db, 'JOHN TAN')).toBeNull();
    addCandidates(db, [parseAlert('You have received SGD 50.00 from ALEX TAN via PayNow into your account ending 1234.', { source: 'notification', today: '2026-10-10' })!]);
    let [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ mode: 'transfer', otherAccountId: alex });
    const [txId] = confirmItems(db, [{ id: item.id, choice: { ...item.suggestion, accountId: a('1110') } }]);
    expect(getTransaction(db, txId)!.kind).toBe('transfer');
    // Learned even when the name in the alert is different from the person's name.
    db.runSync(`UPDATE accounts SET name = 'Ally' WHERE id = ?`, [alex]);
    addCandidates(db, [parseAlert('You have received SGD 20.00 from ALEX TAN via PayNow into your account ending 1234 on 12/10/26.', { source: 'notification', today: '2026-10-12' })!]);
    [item] = listPending(db);
    expect(item.suggestion).toMatchObject({ mode: 'transfer', otherAccountId: alex, accountId: a('1110') });
  });

  it('the import inbox adds a refund against an expense category', () => {
    const { db, a, food, save, form } = setup();
    save(form('payment', a('5012'), '100'));
    addCandidates(db, [parseAlert('A refund of SGD 30.00 from GRABFOOD was credited to your account ending 1234 on 11/10/26.', { source: 'notification', today: '2026-10-12' })!]);
    const [item] = listPending(db);
    confirmItems(db, [{ id: item.id, choice: { ...item.suggestion, mode: 'refund', accountId: a('1110'), categoryId: a('5012') } }]);
    expect(food()).toBe(7000);
  });
});

describe('early development v8 databases (e.g. Expo Go on 2026-11-01)', () => {
  // The v8 tables as first released to Expo Go: stars on favorites.transaction_id, no import_rules.other_account_id.
  const EARLY_V8 = `
    CREATE TABLE import_items (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, bank TEXT, account_hint TEXT,
      date TEXT NOT NULL, time TEXT, amount INTEGER NOT NULL, currency TEXT NOT NULL, direction TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '', raw TEXT, fingerprint TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending',
      transaction_id INTEGER, created_at TEXT NOT NULL);
    ALTER TABLE favorites ADD COLUMN transaction_id INTEGER;
    CREATE TABLE import_rules (merchant_key TEXT NOT NULL, direction TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES accounts(id),
      scope TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (merchant_key, direction));
    CREATE TABLE import_links (bank TEXT NOT NULL, account_hint TEXT NOT NULL DEFAULT '', account_id INTEGER NOT NULL,
      updated_at TEXT NOT NULL, PRIMARY KEY (bank, account_hint));
    PRAGMA user_version = 8;`;

  it('repairs them on launch, keeping transactions, stars and learned rules', () => {
    const db = createTestDb({ migrate: false });
    migrate(db, 7);
    db.execSync(EARLY_V8);
    const a = (code: string) => getAccountByCode(db, code)!.id;
    const now = '2026-11-01T00:00:00Z';
    const tx = db.runSync(
      `INSERT INTO transactions (date, kind, reference, description, created_at, updated_at) VALUES ('2026-11-01', 'payment', 'PAY-1', 'Kopi', ?, ?)`,
      [now, now]
    ).lastInsertRowId;
    db.runSync(
      `INSERT INTO entries (transaction_id, line_no, account_id, debit, credit, currency, fx_amount) VALUES (?, 1, ?, 0, 180, 'SGD', 180), (?, 2, ?, 180, 0, 'SGD', 180)`,
      [tx, a('1010'), tx, a('5013')]
    );
    db.runSync(`INSERT INTO favorites (name, kind, template_json, created_at, transaction_id) VALUES ('Kopi', 'payment', '{}', ?, ?)`, [now, tx]);
    db.runSync(`INSERT INTO import_rules (merchant_key, direction, category_id, scope, updated_at) VALUES ('grab food', 'out', ?, NULL, ?)`, [a('5012'), now]);

    migrate(db);
    expect(db.getFirstSync<{ user_version: number }>('PRAGMA user_version', [])!.user_version).toBe(SCHEMA_VERSION);
    expect(listTxRows(db, { from: '2026-11-01', to: '2026-11-01' })).toEqual([expect.objectContaining({ id: tx, starred: 1 })]);
    expect(db.getFirstSync<{ category_id: number }>(`SELECT category_id FROM import_rules WHERE merchant_key = 'grab food'`, [])!.category_id).toBe(a('5012'));
    // The repaired table takes a learned payback (no category).
    db.runSync(`INSERT INTO import_rules (merchant_key, direction, other_account_id, updated_at) VALUES ('alex tan', 'in', ?, ?)`, [a('1110'), now]);
    // A final-v8 database is untouched by the repair.
    const fresh = createTestDb();
    expect(() => repairEarlyV8(fresh)).not.toThrow();
  });

  it('restores a backup taken from one, turning its favourite links into stars', () => {
    const { db, a, save, form } = setup();
    const id = save(form('payment', a('5013'), '1.80'));
    const b = JSON.parse(JSON.stringify(exportBackup(db)));
    b.schemaVersion = 8;
    b.tables.favorites = [{ id: 1, name: 'Kopi', kind: 'payment', template_json: '{}', sort_order: 0, created_at: '2026-11-01', transaction_id: id }];
    const copy = createTestDb();
    restoreBackup(copy, b);
    expect(listTxRows(copy, { from: OCT[0], to: OCT[1] }).find((r) => r.id === id)!.starred).toBe(1);
  });
});
