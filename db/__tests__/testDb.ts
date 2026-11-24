// node:sqlite adapter implementing the Db interface, so repository SQL runs for real in Jest.
import { DatabaseSync } from 'node:sqlite';
import type { Db, Param } from '../client';
import { emptyForm, type TxFormValues } from '../../domain/txForm';
import { getAccountByCode } from '../accounts';
import { migrate } from '../schema';
import { createSqlJsDb } from '../sqljs';
import type { SqlJsStatic } from 'sql.js';

export function createTestDb(opts: { migrate?: boolean } = {}): Db {
  // `npm run test:sqljs` runs every test through the web app's engine instead (db/sqljs.ts, set up in sqljsSetup.ts).
  const sqljs = (globalThis as { __SQLJS__?: SqlJsStatic }).__SQLJS__;
  if (sqljs) {
    const db = createSqlJsDb(new sqljs.Database());
    if (opts.migrate !== false) migrate(db);
    return db;
  }
  const raw = new DatabaseSync(':memory:');
  const db: Db = {
    execSync: (sql) => raw.exec(sql),
    runSync: (sql, params: Param[]) => {
      const r = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    getFirstSync: <T,>(sql: string, params: Param[]) => (raw.prepare(sql).get(...params) as T | undefined) ?? null,
    getAllSync: <T,>(sql: string, params: Param[]) => raw.prepare(sql).all(...params) as T[],
    // Like expo-sqlite, nesting is an error (BEGIN inside a transaction throws).
    withTransactionSync: (task) => {
      raw.exec('BEGIN');
      try {
        task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  if (opts.migrate !== false) migrate(db);
  return db;
}

/**
 * Books no longer start with a credit card. Tests that need one add it here, as a user would (under the default
 * bank account), with the code the old seed used so they can look it up as '2010'.
 */
export function addCreditCard(db: Db): number {
  // Imported lazily: moneyAccounts pulls in most repositories, which this adapter file shouldn't need otherwise.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createMoneyAccount } = require('../moneyAccounts') as typeof import('../moneyAccounts');
  const bank = db.getFirstSync<{ id: number }>(`SELECT id FROM accounts WHERE code = '1110'`, [])!.id;
  const id = createMoneyAccount(db, { name: 'Credit Card', grp: 'card', currency: 'SGD', includeInTotals: true, paymentAccountId: bank });
  db.runSync(`UPDATE accounts SET code = '2010' WHERE id = ?`, [id]);
  return id;
}

/** Fresh books with a credit card, and `a(code)` to look an account up by its code. */
export function setup() {
  const db = createTestDb();
  addCreditCard(db);
  const a = (code: string) => getAccountByCode(db, code)!;
  return { db, a };
}

/** Entry-form values for an expense paid from `money` (account code) into `category` (account code). */
export function expense(a: (c: string) => { id: number }, money: string, category: string, amount: string, date: string, note = ''): TxFormValues {
  return {
    ...emptyForm('payment', date),
    moneyAccountId: a(money).id,
    description: note,
    lines: [{ accountId: a(category).id, amount, side: 'dr', rate: '', memo: '' }],
  };
}
