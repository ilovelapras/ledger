import type { AccountSubtype, AccountType } from '../domain/types';
import type { Db } from './client';
import { SG_INVESTMENTS } from '../domain/banks';
import { groupBankAccounts } from './banks';
import { groupForSubtype } from '../domain/accountGroups';
import { seedChartOfAccounts, seedMoneyManagerChart } from './seed';

export const DB_NAME = 'ledger.db';
export const DEFAULT_BASE_CURRENCY = 'SGD';

const V1 = `
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE accounts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  type           TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  subtype        TEXT NOT NULL DEFAULT 'general'
                 CHECK (subtype IN ('bank','cash','credit_card','loan','investment','receivable','payable','property','general')),
  parent_id      INTEGER REFERENCES accounts(id),
  currency       TEXT NOT NULL,
  is_placeholder INTEGER NOT NULL DEFAULT 0 CHECK (is_placeholder IN (0,1)),
  institution    TEXT,
  account_no     TEXT,
  notes          TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_accounts_parent ON accounts(parent_id);
CREATE INDEX idx_accounts_type ON accounts(type);

CREATE TABLE payees (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  name               TEXT NOT NULL UNIQUE COLLATE NOCASE,
  default_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  notes              TEXT
);

CREATE TABLE transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  kind        TEXT NOT NULL CHECK (kind IN ('payment','receipt','transfer','journal','opening','reversal')),
  reference   TEXT NOT NULL,
  payee_id    INTEGER REFERENCES payees(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  memo        TEXT,
  status      TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
  void_reason TEXT,
  reverses_id INTEGER REFERENCES transactions(id),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX idx_transactions_date ON transactions(date);
CREATE INDEX idx_transactions_reference ON transactions(reference);
CREATE INDEX idx_transactions_payee ON transactions(payee_id);

CREATE TABLE reconciliations (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id        INTEGER NOT NULL REFERENCES accounts(id),
  statement_date    TEXT NOT NULL,
  statement_balance INTEGER NOT NULL,
  completed_at      TEXT NOT NULL
);
CREATE INDEX idx_reconciliations_account ON reconciliations(account_id);

CREATE TABLE entries (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id    INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  line_no           INTEGER NOT NULL,
  account_id        INTEGER NOT NULL REFERENCES accounts(id),
  debit             INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit            INTEGER NOT NULL DEFAULT 0 CHECK (credit >= 0),
  currency          TEXT NOT NULL,
  fx_amount         INTEGER NOT NULL CHECK (fx_amount > 0),
  fx_rate           TEXT NOT NULL DEFAULT '1',
  memo              TEXT,
  cleared           TEXT NOT NULL DEFAULT 'uncleared' CHECK (cleared IN ('uncleared','cleared','reconciled')),
  reconciliation_id INTEGER REFERENCES reconciliations(id),
  CHECK ((debit > 0 AND credit = 0) OR (debit = 0 AND credit > 0))
);
CREATE INDEX idx_entries_transaction ON entries(transaction_id);
CREATE INDEX idx_entries_account ON entries(account_id);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ts          TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   INTEGER NOT NULL,
  before_json TEXT,
  after_json  TEXT
);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);
`;

// v2: Money Manager-style expense tracker features.
const V2 = `
ALTER TABLE accounts ADD COLUMN icon TEXT;
ALTER TABLE accounts ADD COLUMN grp TEXT;
ALTER TABLE accounts ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN statement_day INTEGER CHECK (statement_day BETWEEN 1 AND 31);
ALTER TABLE accounts ADD COLUMN payment_day INTEGER CHECK (payment_day BETWEEN 1 AND 31);
ALTER TABLE accounts ADD COLUMN payment_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE accounts ADD COLUMN include_in_totals INTEGER NOT NULL DEFAULT 1 CHECK (include_in_totals IN (0,1));

ALTER TABLE transactions ADD COLUMN time TEXT CHECK (time IS NULL OR time GLOB '[0-2][0-9]:[0-5][0-9]');
ALTER TABLE transactions ADD COLUMN recurrence_id INTEGER REFERENCES recurrences(id) ON DELETE SET NULL;
ALTER TABLE transactions ADD COLUMN installment TEXT;

CREATE TABLE budgets (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month      TEXT NOT NULL DEFAULT '',   -- 'YYYY-MM' override, '' = every month
  amount     INTEGER NOT NULL CHECK (amount >= 0),
  UNIQUE (account_id, month)
);

CREATE TABLE recurrences (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  kind          TEXT NOT NULL CHECK (kind IN ('payment','receipt','transfer')),
  template_json TEXT NOT NULL,
  freq          TEXT NOT NULL CHECK (freq IN ('daily','weekly','biweekly','monthly','month_end','yearly')),
  start_date    TEXT NOT NULL,
  end_date      TEXT,
  posted_count  INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at    TEXT NOT NULL
);

CREATE TABLE favorites (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('payment','receipt','transfer')),
  template_json TEXT NOT NULL,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

CREATE TABLE attachments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  uri            TEXT NOT NULL,
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_attachments_transaction ON attachments(transaction_id);
CREATE INDEX idx_transactions_recurrence ON transactions(recurrence_id);
`;

const MIGRATIONS: ((db: Db) => void)[] = [
  (db) => {
    db.execSync(V1);
    db.runSync('INSERT INTO settings (key, value) VALUES (?, ?)', ['base_currency', DEFAULT_BASE_CURRENCY]);
    seedChartOfAccounts(db, DEFAULT_BASE_CURRENCY);
  },
  (db) => {
    db.execSync(V2);
    const base =
      db.getFirstSync<{ value: string }>(`SELECT value FROM settings WHERE key = 'base_currency'`, [])?.value ??
      DEFAULT_BASE_CURRENCY;
    const used = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM entries', [])!.n > 0;
    if (!used) {
      seedMoneyManagerChart(db, base);
    } else {
      // Keep the existing chart; give balance-sheet accounts a Money Manager group.
      const rows = db.getAllSync<{ id: number; type: AccountType; subtype: AccountSubtype }>(
        `SELECT id, type, subtype FROM accounts WHERE type IN ('asset','liability') AND is_placeholder = 0`,
        []
      );
      for (const r of rows) db.runSync('UPDATE accounts SET grp = ? WHERE id = ?', [groupForSubtype(r.type, r.subtype), r.id]);
    }
    for (const [k, v] of [
      ['month_start_day', '1'],
      ['week_start', '0'],
      ['passcode_enabled', '0'],
    ]) {
      db.runSync('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', [k, v]);
    }
  },
  (db) => {
    // Hot paths: ledger and balance queries by account, the one-row-per-line join, and posted-by-date scans.
    db.execSync(`
      CREATE UNIQUE INDEX idx_entries_line ON entries(transaction_id, line_no);
      CREATE INDEX idx_entries_account_tx ON entries(account_id, transaction_id);
      CREATE INDEX idx_transactions_status_date ON transactions(status, date);
      DROP INDEX IF EXISTS idx_transactions_reference;
      CREATE INDEX idx_audit_ts ON audit_log(ts);
    `);
  },
  (db) => {
    // v4: investment maturity date; Utilities, Insurance and Praying as main expense categories.
    db.execSync('ALTER TABLE accounts ADD COLUMN maturity_date TEXT;');
    addMainExpenseCategories(db);
  },
  (db) => {
    // v5: banks; bank accounts become bank › account › one row per currency.
    db.execSync(V5);
    groupBankAccounts(db);
  },
  (db) => {
    // v6: investment provider (logo); expenses tagged personal or household.
    db.execSync(V6);
    tagExpenses(db);
    // Recognise the platform of existing investments from their names, e.g. "Syfe Core" → Syfe.
    const investments = db.getAllSync<{ id: number; name: string }>(`SELECT id, name FROM accounts WHERE grp = 'investments'`, []);
    for (const a of investments) {
      const brand = SG_INVESTMENTS.find((b) => b.match.test(a.name));
      if (brand) db.runSync('UPDATE accounts SET brand = ? WHERE id = ?', [brand.key, a.id]);
    }
  },
  (db) => {
    // v7: books no longer start with a credit card.
    removeUnusedDefaultCard(db);
  },
  (db) => {
    // v8: import inbox (bank alerts, emails, statements) and what it learns from confirmations.
    db.execSync(V8);
  },
  (db) => {
    // v9: repair databases that ran an early development version of v8 (2026-11-01, e.g. in Expo Go).
    repairEarlyV8(db);
  },
  (db) => {
    // v10: what investments are worth each day (typed in, or fetched from a broker) and where market results post.
    db.execSync(V10);
    addInvestmentGainsAccount(db);
  },
];

const V10 = `
CREATE TABLE investment_values (
  account_id     INTEGER NOT NULL REFERENCES accounts(id),
  date           TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  -- Worth on that day, in the account's currency (minor units), as typed in or reported by the broker.
  value          INTEGER NOT NULL,
  -- 'manual' or the broker it came from ('moomoo', 'longbridge', 'ibkr').
  source         TEXT NOT NULL,
  -- That day's market gain/loss posting (account ↔ Investment gains); NULL when the books already matched.
  transaction_id INTEGER REFERENCES transactions(id),
  fetched_at     TEXT NOT NULL,
  PRIMARY KEY (account_id, date)
);
CREATE INDEX idx_investment_values_tx ON investment_values(transaction_id);
`;

/** The hidden equity account market gains and losses post to. Also run when restoring an older backup. */
export function addInvestmentGainsAccount(db: Db): void {
  if (db.getFirstSync(`SELECT 1 FROM accounts WHERE code = '3200'`, [])) return;
  const base =
    db.getFirstSync<{ value: string }>(`SELECT value FROM settings WHERE key = 'base_currency'`, [])?.value ?? DEFAULT_BASE_CURRENCY;
  db.runSync(
    `INSERT INTO accounts (code, name, type, subtype, currency, is_placeholder, icon, sort_order, created_at)
     VALUES ('3200', 'Investment gains', 'equity', 'general', ?, 0, '📈', 999, ?)`,
    [base, new Date().toISOString()]
  );
}

function hasColumn(db: Db, table: string, column: string): boolean {
  return db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`, []).some((c) => c.name === column);
}

/**
 * The first v8 starred favourites through `favorites.transaction_id`, required `import_rules.category_id` and had no
 * `import_rules.other_account_id`. Bring such a database to the final v8 layout, keeping its data and stars.
 * A database created by the final v8 is left as it is.
 */
export function repairEarlyV8(db: Db): void {
  if (!hasColumn(db, 'transactions', 'starred')) {
    db.execSync('ALTER TABLE transactions ADD COLUMN starred INTEGER NOT NULL DEFAULT 0;');
    if (hasColumn(db, 'favorites', 'transaction_id')) {
      db.execSync('UPDATE transactions SET starred = 1 WHERE id IN (SELECT transaction_id FROM favorites WHERE transaction_id IS NOT NULL);');
    }
  }
  if (!hasColumn(db, 'import_rules', 'other_account_id')) {
    db.execSync(`
      ALTER TABLE import_rules RENAME TO import_rules_early;
      CREATE TABLE import_rules (
        merchant_key TEXT NOT NULL,
        direction    TEXT NOT NULL CHECK (direction IN ('out','in')),
        category_id  INTEGER REFERENCES accounts(id),
        other_account_id INTEGER REFERENCES accounts(id),
        scope        TEXT CHECK (scope IS NULL OR scope IN ('personal','household')),
        updated_at   TEXT NOT NULL,
        PRIMARY KEY (merchant_key, direction)
      );
      INSERT INTO import_rules (merchant_key, direction, category_id, scope, updated_at)
        SELECT merchant_key, direction, category_id, scope, updated_at FROM import_rules_early;
      DROP TABLE import_rules_early;
    `);
  }
}

const V8 = `
CREATE TABLE import_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  source         TEXT NOT NULL CHECK (source IN ('pdf','notification','email','shortcut')),
  bank           TEXT,
  account_hint   TEXT,
  date           TEXT NOT NULL,
  time           TEXT,
  amount         INTEGER NOT NULL CHECK (amount > 0),
  currency       TEXT NOT NULL,
  direction      TEXT NOT NULL CHECK (direction IN ('out','in')),
  description    TEXT NOT NULL DEFAULT '',
  raw            TEXT,
  fingerprint    TEXT NOT NULL UNIQUE,
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','added','dismissed')),
  transaction_id INTEGER REFERENCES transactions(id),
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_import_items_status_date ON import_items(status, date);
-- Favourites: past transactions the user starred to find again (More → Favourites).
ALTER TABLE transactions ADD COLUMN starred INTEGER NOT NULL DEFAULT 0;
CREATE TABLE import_rules (
  merchant_key TEXT NOT NULL,
  direction    TEXT NOT NULL CHECK (direction IN ('out','in')),
  category_id  INTEGER REFERENCES accounts(id),
  -- Transfers learned from money in, e.g. "ALEX TAN" → Alex's People account (paying back).
  other_account_id INTEGER REFERENCES accounts(id),
  scope        TEXT CHECK (scope IS NULL OR scope IN ('personal','household')),
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (merchant_key, direction)
);
CREATE TABLE import_links (
  bank         TEXT NOT NULL,
  account_hint TEXT NOT NULL DEFAULT '',
  account_id   INTEGER NOT NULL REFERENCES accounts(id),
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (bank, account_hint)
);
`;

/**
 * Delete the "Credit Card" that books used to be seeded with, unless it was used: a card with any transaction
 * other than its own initial balance is real data and stays.
 */
function removeUnusedDefaultCard(db: Db): void {
  const card = db.getFirstSync<{ id: number }>(`SELECT id FROM accounts WHERE code = '2010' AND grp = 'card' AND name = 'Credit Card'`, []);
  if (!card) return;
  const used = db.getFirstSync(
    `SELECT 1 FROM entries e JOIN transactions t ON t.id = e.transaction_id
     WHERE e.account_id = ? AND NOT (t.kind = 'opening' AND t.description = 'Initial balance') LIMIT 1`,
    [card.id]
  );
  if (used) return;
  const opening = db
    .getAllSync<{ id: number }>(`SELECT DISTINCT transaction_id AS id FROM entries WHERE account_id = ?`, [card.id])
    .map((r) => r.id);
  for (const id of opening) {
    db.runSync('DELETE FROM attachments WHERE transaction_id = ?', [id]);
    db.runSync('DELETE FROM entries WHERE transaction_id = ?', [id]);
    db.runSync('DELETE FROM transactions WHERE id = ?', [id]);
  }
  db.runSync('DELETE FROM budgets WHERE account_id = ?', [card.id]);
  db.runSync('UPDATE accounts SET payment_account_id = NULL WHERE payment_account_id = ?', [card.id]);
  db.runSync('DELETE FROM accounts WHERE id = ?', [card.id]);
}

const V6 = `
ALTER TABLE accounts ADD COLUMN brand TEXT;
ALTER TABLE transactions ADD COLUMN scope TEXT CHECK (scope IS NULL OR scope IN ('personal','household'));
CREATE INDEX idx_transactions_scope ON transactions(scope);
`;

/** Expenses from before tagging count as personal. Also run when restoring an older backup. */
export function tagExpenses(db: Db): void {
  db.runSync(`UPDATE transactions SET scope = 'personal' WHERE kind = 'payment' AND scope IS NULL`, []);
}

const V5 = `
CREATE TABLE banks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  logo       TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
ALTER TABLE accounts ADD COLUMN bank_id INTEGER REFERENCES banks(id);
CREATE INDEX idx_accounts_bank ON accounts(bank_id);
`;

/** Categories added after v2. Books seeded since then already have them; older books get them here. */
const ADDED_EXPENSE_CATEGORIES = [
  { name: 'Utilities', icon: '💡' },
  { name: 'Insurance', icon: '🛡️' },
  { name: 'Praying', icon: '🙏' },
];

export function addMainExpenseCategories(db: Db): void {
  // Only books on the Money Manager chart (v1 books with history keep their own chart untouched).
  if (!db.getFirstSync(`SELECT 1 FROM accounts WHERE type = 'expense' AND icon IS NOT NULL LIMIT 1`, [])) return;
  const base =
    db.getFirstSync<{ value: string }>(`SELECT value FROM settings WHERE key = 'base_currency'`, [])?.value ?? DEFAULT_BASE_CURRENCY;
  for (const c of ADDED_EXPENSE_CATEGORIES) {
    const same = db.getAllSync<{ id: number; parent_id: number | null }>(
      `SELECT id, parent_id FROM accounts WHERE type = 'expense' AND name = ? COLLATE NOCASE`,
      [c.name]
    );
    if (same.some((r) => r.parent_id == null)) continue;
    const order = (db.getFirstSync<{ m: number | null }>(`SELECT MAX(sort_order) AS m FROM accounts WHERE type = 'expense' AND parent_id IS NULL AND code <> '5900' AND code <> '5810'`, [])?.m ?? 0) + 1;
    if (same.length) {
      // e.g. Utilities under Household: promote it, keeping its history.
      db.runSync('UPDATE accounts SET parent_id = NULL, sort_order = ? WHERE id = ?', [order, same[0].id]);
      continue;
    }
    const codes = new Set(db.getAllSync<{ code: string }>(`SELECT code FROM accounts`, []).map((r) => r.code));
    let n = 5000;
    while (codes.has(String(n))) n++;
    db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, currency, is_placeholder, icon, sort_order, created_at)
       VALUES (?, ?, 'expense', 'general', ?, 0, ?, ?, ?)`,
      [String(n), c.name, base, c.icon, order, new Date().toISOString()]
    );
  }
  // Keep the catch-all "Other" at the end of the list.
  const last = db.getFirstSync<{ m: number | null }>(`SELECT MAX(sort_order) AS m FROM accounts WHERE type = 'expense' AND parent_id IS NULL AND code NOT IN ('5810', '5900')`, [])?.m ?? 0;
  db.runSync(`UPDATE accounts SET sort_order = ? WHERE type = 'expense' AND parent_id IS NULL AND name = 'Other' AND sort_order < ?`, [last + 1, last]);
}

export const SCHEMA_VERSION = MIGRATIONS.length;

const LEGACY_TABLES = ['accounts', 'transactions', 'entries'];

/**
 * An earlier prototype of the app created `ledger.db` without a schema version (REAL money columns,
 * no currency/subtype). Rename its tables to legacy_* (kept, not deleted) and drop its indexes,
 * whose names clash with ours, so a fresh v1 schema can be created.
 */
function setAsideUnversionedTables(db: Db): void {
  const existing = db
    .getAllSync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${LEGACY_TABLES.map(() => '?').join(', ')})`,
      LEGACY_TABLES
    )
    .map((r) => r.name);
  if (existing.length === 0) return;
  db.withTransactionSync(() => {
    const indexes = db.getAllSync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name IN (${existing.map(() => '?').join(', ')})`,
      existing
    );
    for (const i of indexes) db.execSync(`DROP INDEX IF EXISTS "${i.name}"`);
    for (const t of existing) {
      let target = `legacy_${t}`;
      for (let n = 2; db.getFirstSync('SELECT 1 FROM sqlite_master WHERE name = ?', [target]); n++) target = `legacy_${t}_${n}`;
      db.execSync(`ALTER TABLE "${t}" RENAME TO "${target}"`);
    }
  });
}

/** Bring the database up to the latest schema. Safe to call on every launch. */
export function migrate(db: Db, targetVersion = MIGRATIONS.length): void {
  db.execSync('PRAGMA journal_mode = WAL;');
  db.execSync('PRAGMA foreign_keys = ON;');
  const row = db.getFirstSync<{ user_version: number }>('PRAGMA user_version', []);
  let version = row?.user_version ?? 0;
  if (version > MIGRATIONS.length)
    throw new Error('This database was created by a newer version of the app. Update the app to open it.');
  if (version === 0) setAsideUnversionedTables(db);
  while (version < targetVersion) {
    const step = MIGRATIONS[version];
    db.withTransactionSync(() => {
      step(db);
      db.execSync(`PRAGMA user_version = ${version + 1}`);
    });
    version++;
  }
}
