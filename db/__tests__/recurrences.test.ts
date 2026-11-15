// Repeat and instalment schedules. Real (in-memory) SQLite.
import { createInstallments, createRepeating, listRecurrences, postDueRecurrences, stopRecurrence } from '../recurrences';
import { listTxRows } from '../stats';
import { expense, setup } from './testDb';

describe('repeat, instalments, favourites', () => {
  it('monthly repeat posts the first now and catches up exactly once', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1110', '5061', '1500', '2026-07-01', 'Rent'), 'monthly', null);
    expect(postDueRecurrences(db, '2026-10-04')).toBe(3); // Aug, Sep, Oct
    expect(postDueRecurrences(db, '2026-10-04')).toBe(0); // idempotent
    const rows = listTxRows(db, { from: '2026-01-01', to: '2026-12-31' });
    expect(rows.map((r) => r.date)).toEqual(['2026-10-01', '2026-09-01', '2026-08-01', '2026-07-01']);
    expect(rows.every((r) => r.recurrence_id != null && r.amount === 150000)).toBe(true);
    const [rec] = listRecurrences(db);
    expect(rec.next_date).toBe('2026-11-01');
    // The repeat list shows the amount formatted, in the money account's currency (not the typed text).
    expect(rec).toMatchObject({ amount: '1500', amountMinor: 150000, currency: 'SGD' });
    stopRecurrence(db, rec.id);
    expect(postDueRecurrences(db, '2027-12-31')).toBe(0);
  });

  it('the Repeat search filter lists only transactions from repeat schedules (not instalments)', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1110', '5061', '1500', '2026-09-01', 'Rent'), 'monthly', null);
    createInstallments(db, expense(a, '1110', '5030', '300', '2026-09-01', 'Phone'), 3);
    const rows = listTxRows(db, { from: '2026-01-01', to: '2026-12-31', repeating: true });
    expect(rows.map((r) => r.description)).toEqual(['Rent']);
  });

  it('repeat stops at the end date', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1010', '5013', '4.50', '2026-10-01'), 'weekly', '2026-10-20');
    expect(postDueRecurrences(db, '2026-12-31')).toBe(2); // 8th, 15th
    expect(listRecurrences(db)[0]).toMatchObject({ active: 0, next_date: null });
  });

  it('a schedule whose account disappears is stopped instead of failing every launch', () => {
    const { db, a } = setup();
    createRepeating(db, expense(a, '1110', '5030', '20', '2026-09-01'), 'monthly', null);
    db.runSync('UPDATE accounts SET is_active = 0 WHERE code = ?', ['5030']);
    expect(postDueRecurrences(db, '2026-10-04')).toBe(0);
    expect(listRecurrences(db)[0].active).toBe(0);
  });

  it('instalments split across months on the card', () => {
    const { db, a } = setup();
    createInstallments(db, expense(a, '2010', '5070', '1000', '2026-10-04', 'Laptop'), 3);
    const rows = listTxRows(db, { from: '2026-01-01', to: '2027-12-31' }).reverse();
    expect(rows.map((r) => [r.date, r.amount, r.installment])).toEqual([
      ['2026-10-04', 33333, '1/3'],
      ['2026-11-04', 33333, '2/3'],
      ['2026-12-04', 33334, '3/3'],
    ]);
  });

  it('instalments are all-or-nothing', () => {
    const { db, a } = setup();
    db.execSync(`CREATE TRIGGER fail_dec BEFORE INSERT ON transactions WHEN NEW.date = '2026-12-04' BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    expect(() => createInstallments(db, expense(a, '2010', '5070', '1000', '2026-10-04', 'Laptop'), 3)).toThrow('boom');
    expect(listTxRows(db, { from: '2026-01-01', to: '2027-12-31' })).toHaveLength(0);
  });

  it('a repeating transaction that fails to post leaves no schedule behind', () => {
    const { db, a } = setup();
    db.execSync(`CREATE TRIGGER fail_first BEFORE INSERT ON transactions BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    expect(() => createRepeating(db, expense(a, '1110', '5030', '20', '2026-09-01'), 'monthly', null)).toThrow('boom');
    expect(listRecurrences(db)).toHaveLength(0);
  });
});
