// Snapshots used for cloud sync: the same data as a backup, plus the version it was made at.

import type { Db } from './client';
import { exportBackup, keepingDeviceSettings, resetAll, restoreBackup, type Backup } from './backup';
import { migrate } from './schema';

export { DEVICE_SETTINGS } from './backup';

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
  keepingDeviceSettings(db, () => restoreBackup(db, s.backup));
}

/** Erases the books for a Google account that has none yet (the app then shows onboarding). Keeps device settings. */
export function startEmptyBooks(db: Db): void {
  keepingDeviceSettings(db, () => {
    resetAll(db);
    migrate(db);
  });
}

export function hasLocalData(db: Db): boolean {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions', [])!.n > 0;
}
