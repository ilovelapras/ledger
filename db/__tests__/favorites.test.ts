// Favourites (starred transactions). Real (in-memory) SQLite.
import { formToEntries } from '../../domain/txForm';
import { buildFormContext } from '../formContext';
import { isStarred, listStarred, setStarred } from '../favorites';
import { listTxRows } from '../stats';
import { createTransaction, getTransaction, toInput, updateTransaction, voidTransaction } from '../transactions';
import { expense, setup } from './testDb';

describe('repeat, instalments, favourites', () => {
  it('favourites are starred transactions: kept through edits, gone when deleted', () => {
    const { db, a } = setup();
    const ctx = buildFormContext(db);
    const v = expense(a, '1010', '5013', '6.80', '2026-10-04', 'Bubble tea');
    const id = createTransaction(db, { date: v.date, kind: 'payment', description: v.description, entries: formToEntries(v, ctx) });
    const other = createTransaction(db, { date: v.date, kind: 'payment', description: 'Other', entries: formToEntries(v, ctx) });
    expect(isStarred(db, id)).toBe(false);
    setStarred(db, id, true);
    expect(listStarred(db).map((r) => [r.id, r.description, r.starred])).toEqual([[id, 'Bubble tea', 1]]);
    expect(listTxRows(db, { from: '2026-10-01', to: '2026-10-31' }).find((r) => r.id === other)!.starred).toBe(0);
    updateTransaction(db, id, { ...toInput(getTransaction(db, id)!), description: 'Bubble tea (large)' });
    expect(isStarred(db, id)).toBe(true);
    voidTransaction(db, id, 'Deleted');
    expect(listStarred(db)).toHaveLength(0);
    setStarred(db, other, true);
    setStarred(db, other, false);
    expect(listStarred(db)).toHaveLength(0);
  });
});
