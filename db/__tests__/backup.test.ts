// Backup and restore. Real (in-memory) SQLite.
import { formToEntries } from '../../domain/txForm';
import { buildFormContext } from '../formContext';
import { getBudgetSummary, setBudget } from '../budgets';
import { exportBackup, restoreBackup, TABLES } from '../backup';
import { listStarred, setStarred } from '../favorites';
import { createRepeating, listRecurrences } from '../recurrences';
import { listTxRows } from '../stats';
import { createTransaction } from '../transactions';
import { createTestDb, expense, setup } from './testDb';

describe('repeat, instalments, favourites', () => {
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
