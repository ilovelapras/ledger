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

const PAGE = 1000;

/**
 * getAllSync in pages, for queries that can return a whole table. The web build passes each result through a
 * 1 MB buffer, which a large backup or export would overflow. `sql` must have a stable ORDER BY.
 */
export function getAllPaged<T>(db: Db, sql: string, params: Param[] = []): T[] {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = db.getAllSync<T>(`${sql} LIMIT ? OFFSET ?`, [...params, PAGE, offset]);
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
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
