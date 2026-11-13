// Cloud sync snapshots. Real (in-memory) SQLite.
import { buildPayment } from '../../domain/posting';
import { getAccountByCode } from '../accounts';
import { getSetting, setSetting } from '../settings';
import { applySnapshot, buildSnapshot, hasLocalData, startEmptyBooks } from '../sync';
import { createTransaction } from '../transactions';
import { createTestDb, setup } from './testDb';

describe('cloud sync snapshots', () => {
  it('applies a snapshot, keeps this device’s import choices and drops old passcode settings', () => {
    const { db: src, a } = setup();
    createTransaction(src, {
      date: '2026-10-01',
      kind: 'payment',
      description: 'Lunch',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5012'), amount: 1250 }] }),
    });
    const snap = buildSnapshot(src, 4, 'phone-a');

    // The other phone still runs an older build with the passcode on.
    setSetting(src, 'passcode_enabled', '1');
    const fromOlderPhone = buildSnapshot(src, 5, 'phone-a');

    const dst = createTestDb();
    setSetting(dst, 'capture_paste', '1');
    expect(hasLocalData(dst)).toBe(false);
    applySnapshot(dst, JSON.parse(JSON.stringify(snap)));
    expect(hasLocalData(dst)).toBe(true);
    expect(getSetting(dst, 'capture_paste')).toBe('1');
    applySnapshot(dst, JSON.parse(JSON.stringify(fromOlderPhone)));
    expect(getSetting(dst, 'passcode_enabled')).toBeNull();
    expect(getSetting(dst, 'capture_paste')).toBe('1');
    expect(snap.version).toBe(4);
  });

  it('rejects files that are not sync snapshots', () => {
    expect(() => applySnapshot(createTestDb(), { app: 'other' })).toThrow();
  });

  it('starts empty books for a new account but keeps this device’s import choices', () => {
    const { db, a } = setup();
    createTransaction(db, {
      date: '2026-10-01',
      kind: 'payment',
      description: 'Lunch',
      entries: buildPayment({ baseCurrency: 'SGD', money: a('1010'), lines: [{ account: a('5012'), amount: 1250 }] }),
    });
    setSetting(db, 'capture_paste', '1');
    startEmptyBooks(db);
    expect(hasLocalData(db)).toBe(false);
    expect(getSetting(db, 'onboarded')).toBeNull();
    expect(getSetting(db, 'capture_paste')).toBe('1');
    // Fresh books are seeded with passcode_enabled = '0' by an old migration; it is removed too.
    expect(getSetting(db, 'passcode_enabled')).toBeNull();
    expect(getAccountByCode(db, '1010')).toBeTruthy();
  });
});
