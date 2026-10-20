// Per-device sync settings. Kept in SecureStore, not the database, so a restore or pull never overwrites them.

import { secureStorage } from './secureStorage';
import * as Crypto from 'expo-crypto';

export type StorageMode = 'device' | 'gdrive';

export interface SyncState {
  mode: StorageMode;
  deviceId: string;
  /** Google account the books are stored in. */
  email: string | null;
  /** Cloud version last pushed or pulled for that account (0 = never). */
  lastVersion: number;
  /** Changed since the last sync. */
  dirty: boolean;
  lastSyncedAt: string | null;
}

const KEY = 'ledger.sync';

function fresh(): SyncState {
  return { mode: 'device', deviceId: Crypto.randomUUID(), email: null, lastVersion: 0, dirty: false, lastSyncedAt: null };
}

export function saveSyncState(s: SyncState): void {
  secureStorage.setItem(KEY, JSON.stringify(s));
}

export function loadSyncState(): SyncState {
  try {
    const raw = secureStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...(JSON.parse(raw) as Partial<SyncState>) };
  } catch {
    // fall through to a fresh state
  }
  const s = fresh();
  saveSyncState(s);
  return s;
}

export function updateSyncState(patch: Partial<SyncState>): SyncState {
  const s = { ...loadSyncState(), ...patch };
  saveSyncState(s);
  return s;
}
