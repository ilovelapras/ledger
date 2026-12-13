// This device's Google Drive sync state, kept in the books themselves (settings `sync_*`).
//
// Why here and not beside the sign-in details (services/syncState.ts): the books and the note of what in them is not
// in the cloud yet must be stored together. The web app keeps them in two places otherwise, and when an iPhone closes
// it the browser can keep the new transaction but lose the note (docs/KNOWN_ISSUES.md); the next start-up then took
// the cloud's older copy over the new transaction. Restore, pull and new books keep these settings
// (keepingDeviceSettings), and backups and snapshots leave them out: they belong to this device.

import { inTransaction, type Db } from './client';
import { getSetting, setSetting } from './settings';

export const SYNC_SETTING_PREFIX = 'sync_';

export interface DeviceSync {
  /** Cloud version last pushed or pulled for the connected account (0 = never). */
  lastVersion: number;
  /** Changed since the last sync. */
  dirty: boolean;
  /** Version of an upload that has started and not finished (0 = none). Left set if the app closed during it. */
  pushing: number;
}

const KEYS = { lastVersion: 'sync_last_version', dirty: 'sync_dirty', pushing: 'sync_pushing' } as const;

/** Null when it was never stored here (books from before 2026-12: the state is still where it was kept then). */
export function readDeviceSync(db: Db): DeviceSync | null {
  const last = getSetting(db, KEYS.lastVersion);
  const dirty = getSetting(db, KEYS.dirty);
  const pushing = getSetting(db, KEYS.pushing);
  if (last == null && dirty == null && pushing == null) return null;
  return { lastVersion: Number(last ?? 0) || 0, dirty: dirty === '1', pushing: Number(pushing ?? 0) || 0 };
}

export function writeDeviceSync(db: Db, patch: Partial<DeviceSync>): void {
  const now = readDeviceSync(db) ?? { lastVersion: 0, dirty: false, pushing: 0 };
  const next = { ...now, ...patch };
  inTransaction(db, () => {
    setSetting(db, KEYS.lastVersion, String(next.lastVersion));
    setSetting(db, KEYS.dirty, next.dirty ? '1' : '0');
    setSetting(db, KEYS.pushing, String(next.pushing));
  });
}
