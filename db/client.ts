// The subset of expo-sqlite's synchronous API the repositories use.
// expo-sqlite's SQLiteDatabase satisfies it directly; tests supply a node:sqlite adapter.

export type Param = string | number | null;

export interface Db {
  execSync(sql: string): void;
  runSync(sql: string, params: Param[]): { lastInsertRowId: number; changes: number };
  getFirstSync<T>(sql: string, params: Param[]): T | null;
  getAllSync<T>(sql: string, params: Param[]): T[];
  withTransactionSync(task: () => void): void;
}

export class LedgerError extends Error {}

export function nowStamp(): string {
  return new Date().toISOString();
}

const depth = new WeakMap<Db, number>();

/** Run `task` in a transaction, or join the surrounding one: SQLite cannot nest BEGIN, so composite operations wrap their steps in this. */
export function inTransaction(db: Db, task: () => void): void {
  const d = depth.get(db) ?? 0;
  if (d > 0) return task();
  depth.set(db, 1);
  try {
    db.withTransactionSync(task);
  } finally {
    depth.set(db, 0);
  }
}
