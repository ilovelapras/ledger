// The web app's database adapter (db/sqljs.ts). The rest of the suite runs on it with `npm run test:sqljs`.
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { createSqlJsDb } from '../sqljs';

let SQL: SqlJsStatic;
beforeAll(async () => {
  SQL = await initSqlJs();
});

test('whole numbers beyond 32 bits are stored as integers, not REAL', () => {
  const db = createSqlJsDb(new SQL.Database());
  db.execSync('CREATE TABLE t (id INTEGER PRIMARY KEY, cents INTEGER, n)');
  const big = 9_000_000_000_123; // 90 billion dollars in cents
  const r = db.runSync('INSERT INTO t (cents, n) VALUES (?, ?)', [big, big]);
  expect(r).toEqual({ lastInsertRowId: 1, changes: 1 });
  expect(db.getFirstSync('SELECT cents, n, typeof(n) AS kind FROM t', [])).toEqual({ cents: big, n: big, kind: 'integer' });
  expect(db.getFirstSync('SELECT typeof(?) AS kind', [1.5])).toEqual({ kind: 'real' });
});

test('reports every write, including a failed transaction', () => {
  let writes = 0;
  const db = createSqlJsDb(new SQL.Database(), () => writes++);
  db.execSync('CREATE TABLE t (x INTEGER NOT NULL)');
  db.runSync('INSERT INTO t VALUES (?)', [1]);
  db.getAllSync('SELECT * FROM t', []);
  expect(writes).toBe(2);
  expect(() =>
    db.withTransactionSync(() => {
      db.runSync('INSERT INTO t VALUES (?)', [2]);
      db.runSync('INSERT INTO t VALUES (?)', [null]);
    }),
  ).toThrow(/NOT NULL/);
  expect(db.getAllSync('SELECT x FROM t', [])).toEqual([{ x: 1 }]);
  expect(writes).toBe(5);
});

test('an exported copy reopens with the same data, and export keeps foreign keys on', () => {
  const raw = new SQL.Database();
  const db = createSqlJsDb(raw);
  db.execSync('PRAGMA foreign_keys = ON; CREATE TABLE t (x TEXT); PRAGMA user_version = 7;');
  db.runSync('INSERT INTO t VALUES (?)', ['kept']);
  const copy = createSqlJsDb(new SQL.Database(raw.export()));
  expect(copy.getFirstSync('PRAGMA user_version', [])).toEqual({ user_version: 7 });
  expect(copy.getAllSync('SELECT x FROM t', [])).toEqual([{ x: 'kept' }]);
  expect(db.getFirstSync('PRAGMA foreign_keys', [])).toEqual({ foreign_keys: 1 });
});
