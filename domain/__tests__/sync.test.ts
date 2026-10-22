import { decideSync, type CloudHead, type LocalSyncState } from '../sync';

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
