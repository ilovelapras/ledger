// Snapshots used for cloud sync: the same data as a backup, plus the version it was made at.

import type { Db } from './client';
import { exportBackup, resetAll, restoreBackup, type Backup } from './backup';
import { migrate } from './schema';
import { getSetting, setSetting } from './settings';

/** Settings that belong to one device and must survive a pull (the PIN itself lives in SecureStore). */
export const DEVICE_SETTINGS = ['passcode_enabled', 'biometric_enabled'] as const;

export interface Snapshot {
  app: 'ledger-sync';
  version: number;
  deviceId: string;
  updatedAt: string;
  backup: Backup;
}

export function buildSnapshot(db: Db, version: number, deviceId: string): Snapshot {
  return { app: 'ledger-sync', version, deviceId, updatedAt: new Date().toISOString(), backup: exportBackup(db) };
}

/** Replace local data with the snapshot, keeping this device's own lock settings. */
export function applySnapshot(db: Db, snap: unknown): void {
  const s = snap as Snapshot;
  if (!s || s.app !== 'ledger-sync' || !s.backup) throw new Error('This is not a Ledger sync file.');
  const keep = DEVICE_SETTINGS.map((k) => [k, getSetting(db, k)] as const);
  restoreBackup(db, s.backup);
  for (const [k, v] of keep) {
    if (v == null) db.runSync('DELETE FROM settings WHERE key = ?', [k]);
    else setSetting(db, k, v);
  }
}

/** Erases the books for a Google account that has none yet (the app then shows onboarding). Keeps device settings. */
export function startEmptyBooks(db: Db): void {
  const keep = DEVICE_SETTINGS.map((k) => [k, getSetting(db, k)] as const);
  resetAll(db);
  migrate(db);
  for (const [k, v] of keep) if (v != null) setSetting(db, k, v);
}

export function hasLocalData(db: Db): boolean {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions', [])!.n > 0;
}
