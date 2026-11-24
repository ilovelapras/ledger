// sql.js adapter implementing the Db interface. The web app runs its database in memory on the page with this
// (services/ledgerDb.web.ts), so every read and write is a plain synchronous call: no worker to wait on, no timeout.
// The tests can run the whole suite through it too (`npm run test:sqljs`).
import type { Database, SqlValue } from 'sql.js';
import type { Db, Param } from './client';

/** sql.js binds a JS number as a 32-bit integer only; larger whole numbers (cents over 21 million) would go in as REAL. */
function bindable(p: Param): SqlValue | bigint {
  return typeof p === 'number' && Number.isInteger(p) && (p | 0) !== p ? BigInt(p) : p;
}

function rows<T>(raw: Database, sql: string, params: Param[], limit: number): T[] {
  const stmt = raw.prepare(sql);
  try {
    stmt.bind(params.map(bindable) as SqlValue[]);
    const out: T[] = [];
    while (out.length < limit && stmt.step()) out.push(stmt.getAsObject() as T);
    return out;
  } finally {
    stmt.free();
  }
}

/** `onWrite` runs after every statement that may have changed the database, so the caller can store it. */
export function createSqlJsDb(raw: Database, onWrite: () => void = () => {}): Db {
  return {
    execSync: (sql) => {
      try {
        raw.exec(sql);
      } finally {
        onWrite();
      }
    },
    runSync: (sql, params) => {
      try {
        raw.run(sql, params.map(bindable) as SqlValue[]);
        const changes = raw.getRowsModified();
        const id = raw.exec('SELECT last_insert_rowid() AS id')[0]?.values[0]?.[0];
        return { lastInsertRowId: Number(id ?? 0), changes };
      } finally {
        onWrite();
      }
    },
    getFirstSync: <T,>(sql: string, params: Param[]) => rows<T>(raw, sql, params, 1)[0] ?? null,
    getAllSync: <T,>(sql: string, params: Param[]) => rows<T>(raw, sql, params, Infinity),
    // Like expo-sqlite, nesting is an error (BEGIN inside a transaction throws).
    withTransactionSync: (task) => {
      raw.exec('BEGIN');
      try {
        task();
        raw.exec('COMMIT');
      } catch (e) {
        // Some errors end the transaction themselves; a ROLLBACK then fails and would hide the real error.
        try {
          raw.exec('ROLLBACK');
        } catch {}
        throw e;
      } finally {
        onWrite();
      }
    },
  };
}
