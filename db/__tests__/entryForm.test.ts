// Saving the entry form (db/entryForm.ts saveEntry): plain entries, edits, instalments, repeats, photos and the
// star. Real (in-memory) SQLite.
import { newEntryValues, type EntryValues } from '../../domain/entryValues';
import { listAttachments } from '../attachments';
import { saveEntry, transactionEntryValues } from '../entryForm';
import { isStarred } from '../favorites';
import { buildFormContext } from '../formContext';
import { listRecurrences } from '../recurrences';
import { getSetting } from '../settings';
import { listTxRows } from '../stats';
import { getTransaction } from '../transactions';
import { setup } from './testDb';

function books() {
  const { db, a } = setup();
  const lunch = (amount = '12.50', extra: Partial<EntryValues> = {}): EntryValues => ({
    ...newEntryValues('payment', '2026-10-04', a('2010').id),
    description: 'Lunch',
    lines: [{ accountId: a('5070').id, amount, side: 'dr', rate: '', memo: '' }],
    ...extra,
  });
  const rows = () => listTxRows(db, { from: '2026-01-01', to: '2027-12-31' });
  return { db, a, lunch, rows };
}

describe('saveEntry', () => {
  it('creates a plain entry and remembers its account for the next one', () => {
    const { db, a, lunch, rows } = books();
    const id = saveEntry(db, lunch());
    expect(getTransaction(db, id)).toMatchObject({ kind: 'payment', description: 'Lunch', date: '2026-10-04' });
    expect(rows().map((r) => r.amount)).toEqual([1250]);
    expect(getSetting(db, 'last_money_account')).toBe(String(a('2010').id));
  });

  it('updates the transaction being edited instead of adding one', () => {
    const { db, lunch, rows } = books();
    const id = saveEntry(db, lunch());
    const edited = transactionEntryValues(getTransaction(db, id)!, buildFormContext(db))!;
    expect(saveEntry(db, { ...edited, lines: [{ ...edited.lines[0], amount: '20' }] }, { editId: id })).toBe(id);
    expect(rows().map((r) => r.amount)).toEqual([2000]);
  });

  it('splits instalments across months, and starts a repeat schedule with its first entry', () => {
    const { db, lunch, rows } = books();
    saveEntry(db, lunch('30', { installments: 3, description: 'Phone' }));
    expect(rows().filter((r) => r.installment).length).toBe(3);
    saveEntry(db, lunch('9.90', { repeat: 'monthly', description: 'Music' }));
    expect(listRecurrences(db).map((r) => r.description)).toEqual(['Music']);
  });

  it('attaches photos and stars a new entry; an edit never changes the star', () => {
    const { db, lunch } = books();
    const id = saveEntry(db, lunch(), { photos: ['file:///a.jpg', 'file:///b.jpg'], starred: true });
    expect(listAttachments(db, id).length).toBe(2);
    expect(isStarred(db, id)).toBe(true);
    const plain = saveEntry(db, lunch());
    saveEntry(db, lunch('5'), { editId: plain, starred: true });
    expect(isStarred(db, plain)).toBe(false);
  });

  it('refuses an entry with no category and saves nothing', () => {
    const { db, lunch, rows } = books();
    const bad = lunch();
    expect(() => saveEntry(db, { ...bad, lines: [{ ...bad.lines[0], accountId: null }] })).toThrow();
    expect(rows()).toEqual([]);
  });
});
