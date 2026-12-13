import { decideSync, settleInterruptedPush, type CloudHead, type LocalSyncState } from '../sync';

const head = (version: number): CloudHead => ({ version, deviceId: 'other', updatedAt: '2026-10-20T00:00:00Z' });
const local = (o: Partial<LocalSyncState> = {}): LocalSyncState => ({ dirty: false, lastVersion: 0, hasData: false, ...o });

describe('decideSync', () => {
  it('uploads when the account has no copy yet', () => {
    expect(decideSync(local({ hasData: true }), null)).toBe('push');
    expect(decideSync(local(), null)).toBe('none');
  });

  it('does nothing when in step, pushes local changes', () => {
    expect(decideSync(local({ lastVersion: 3 }), head(3))).toBe('none');
    expect(decideSync(local({ lastVersion: 3, dirty: true }), head(3))).toBe('push');
  });

  it('pulls when only the cloud changed', () => {
    expect(decideSync(local({ lastVersion: 3 }), head(5))).toBe('pull');
  });

  it('asks when both sides changed', () => {
    expect(decideSync(local({ lastVersion: 3, dirty: true }), head(5))).toBe('conflict');
  });

  it('first connection: restores into an empty book, asks if this device has data', () => {
    expect(decideSync(local(), head(2))).toBe('pull');
    expect(decideSync(local({ hasData: true }), head(2))).toBe('conflict');
  });

  it('asks when the cloud copy is older than what this device last saw (reset)', () => {
    expect(decideSync(local({ lastVersion: 5 }), head(2))).toBe('conflict');
  });

  it('follows the copy the user chose', () => {
    expect(decideSync(local({ hasData: true }), head(2), 'cloud')).toBe('pull');
    expect(decideSync(local({ hasData: true }), head(2), 'local')).toBe('push');
    // Overwriting an account from a phone with no transactions still uploads.
    expect(decideSync(local(), head(2), 'local')).toBe('push');
    expect(decideSync(local({ hasData: true }), null, 'cloud')).toBe('push');
    expect(decideSync(local({ lastVersion: 3 }), head(3), 'local')).toBe('none');
  });
});

describe('settleInterruptedPush', () => {
  const mine = (version: number): CloudHead => ({ version, deviceId: 'me', updatedAt: '2026-12-13T00:00:00Z' });
  const state = (o: { lastVersion?: number; dirty?: boolean; pushing?: number } = {}) => ({ lastVersion: 3, dirty: false, pushing: 0, ...o });

  it('leaves the state alone when no upload was cut off', () => {
    expect(settleInterruptedPush(state({ dirty: true }), mine(9), 'me')).toEqual(state({ dirty: true }));
  });

  it('the upload reached the cloud: counts it as sent, keeps edits made after it', () => {
    expect(settleInterruptedPush(state({ pushing: 4 }), mine(4), 'me')).toEqual(state({ lastVersion: 4 }));
    expect(settleInterruptedPush(state({ pushing: 4, dirty: true }), mine(4), 'me')).toEqual(state({ lastVersion: 4, dirty: true }));
  });

  it('the upload did not arrive: the changes are still to send', () => {
    expect(settleInterruptedPush(state({ pushing: 4 }), mine(3), 'me')).toEqual(state({ dirty: true }));
    expect(settleInterruptedPush(state({ pushing: 4 }), null, 'me')).toEqual(state({ dirty: true }));
    // Another device saved that version number: ours did not land.
    expect(settleInterruptedPush(state({ pushing: 4 }), { ...mine(4), deviceId: 'other' }, 'me')).toEqual(state({ dirty: true }));
  });

  it('with the changes still to send, a newer cloud copy is never pulled over them', () => {
    const settled = settleInterruptedPush(state({ pushing: 4 }), { ...mine(4), deviceId: 'other' }, 'me');
    expect(decideSync({ ...settled, hasData: true }, { ...mine(4), deviceId: 'other' })).toBe('conflict');
  });
});
