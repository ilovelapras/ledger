// Per-device sync settings, in two places:
// - which account, and this device's id, in SecureStore (localStorage on the web), so a restore or pull never
//   overwrites them;
// - where the books stand with the cloud (last version, unsent changes, an upload under way) in the books themselves
//   (db/deviceSync.ts), so they are always stored together with the data they describe. Kept apart, a browser killed
//   on an iPhone could keep a new transaction but lose the note that it was not uploaded yet, and the next start-up
//   took the cloud's older copy over it (docs/KNOWN_ISSUES.md).

import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import type { Db } from '../db/client';
import { readDeviceSync, writeDeviceSync, type DeviceSync } from '../db/deviceSync';
import { secureStorage } from './secureStorage';

export type StorageMode = 'device' | 'gdrive';

export interface SyncState extends DeviceSync {
  mode: StorageMode;
  deviceId: string;
  /** Google account the books are stored in. */
  email: string | null;
  lastSyncedAt: string | null;
}

const KEY = 'ledger.sync';

/** Bumped whenever the sync state changes, so what shows it (the cloud icon) can redraw. */
export const useSyncStateChanges = create<{ n: number }>(() => ({ n: 0 }));
const changed = () => useSyncStateChanges.setState((s) => ({ n: s.n + 1 }));

let books: Db | null = null;

function fresh(): SyncState {
  return { mode: 'device', deviceId: Crypto.randomUUID(), email: null, lastVersion: 0, dirty: false, pushing: 0, lastSyncedAt: null };
}

/** What SecureStore holds. Before the books are open (and in books from before 2026-12) it also stands in for their part. */
function readStored(): SyncState {
  try {
    const raw = secureStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...(JSON.parse(raw) as Partial<SyncState>) };
  } catch {
    // fall through to a fresh state
  }
  const s = fresh();
  secureStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

/**
 * Called once the books are open and migrated (app/_layout.tsx): from then on their part of the sync state is read
 * from and written to them. Books from before 2026-12 have none yet: they take what SecureStore held.
 */
export function bindSyncState(db: Db): void {
  books = db;
  if (readDeviceSync(db) == null) {
    const old = readStored();
    writeDeviceSync(db, { lastVersion: old.lastVersion, dirty: old.dirty, pushing: 0 });
  }
  changed();
}

export function loadSyncState(): SyncState {
  const stored = readStored();
  const own = books ? readDeviceSync(books) : null;
  return own ? { ...stored, ...own } : stored;
}

export function updateSyncState(patch: Partial<SyncState>): SyncState {
  const s = { ...loadSyncState(), ...patch };
  if (books) {
    const own: Partial<DeviceSync> = {};
    if (patch.lastVersion !== undefined) own.lastVersion = patch.lastVersion;
    if (patch.dirty !== undefined) own.dirty = patch.dirty;
    if (patch.pushing !== undefined) own.pushing = patch.pushing;
    if (Object.keys(own).length > 0) writeDeviceSync(books, own);
  }
  // SecureStore keeps a copy of all of it too (only read before the books are open, or by an older build of the app).
  secureStorage.setItem(KEY, JSON.stringify(s));
  changed();
  return s;
}
