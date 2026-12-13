import { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { create } from 'zustand';
import { syncNow, type Resolution, type SyncResult } from '../services/sync';
import { loadSyncState, useSyncStateChanges } from '../services/syncState';
import type { Db } from '../db/client';
import { errorMessage, useDb } from './useLedger';

interface SyncStatus {
  busy: boolean;
  /** Last failure, cleared by the next success. */
  error: string | null;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
}

export const useSyncStatus = create<SyncStatus>((set) => ({
  busy: false,
  error: null,
  setBusy: (busy) => set({ busy }),
  setError: (error) => set({ error }),
}));

/**
 * How the cloud copy stands, for the icon on the Trans. tab; null while the books are kept on this device only.
 * 'uploading', 'pending' and 'unsent-failed': changes here are not in the cloud yet (being sent / waiting to be / the
 * last try failed); 'syncing' and 'failed': the same with nothing of this device's to send.
 */
export type SyncIndicator = 'syncing' | 'uploading' | 'failed' | 'unsent-failed' | 'pending' | 'synced' | null;

/** Re-read when a sync starts or ends and whenever the screen showing it comes back into view. */
export function useSyncIndicator(): SyncIndicator {
  const busy = useSyncStatus((s) => s.busy);
  const error = useSyncStatus((s) => s.error);
  const changes = useSyncStateChanges((s) => s.n);
  const [focus, setFocus] = useState(0);
  useFocusEffect(useCallback(() => setFocus((n) => n + 1), []));
  // busy, error, changes and focus are not read inside: they are the moments the stored state may have changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => loadSyncState(), [busy, error, changes, focus]);
  if (state.mode !== 'gdrive') return null;
  const unsent = state.dirty || state.pushing > 0;
  if (busy) return unsent ? 'uploading' : 'syncing';
  if (error) return unsent ? 'unsent-failed' : 'failed';
  return unsent ? 'pending' : 'synced';
}

let asking = false;

/** One sync; when both sides changed, asks which copy to keep and runs again with the answer. Never throws. */
async function runSync(db: Db, resolve?: Resolution): Promise<SyncResult | 'error'> {
  const { setBusy, setError } = useSyncStatus.getState();
  setBusy(true);
  try {
    const result = await syncNow(db, resolve);
    setError(result === 'signed-out' ? 'Signed out of Google. Sign in again under Data storage.' : null);
    if (result === 'conflict' && !asking) {
      asking = true;
      const email = loadSyncState().email ?? 'Google Drive';
      Alert.alert(
        'Which copy do you want to keep?',
        `${email} already has different data from this device. The copy you don't keep is replaced.`,
        [
          {
            text: 'Use the Google Drive copy',
            onPress: () => {
              asking = false;
              void runSync(db, 'cloud');
            },
          },
          {
            text: "Keep this device's data",
            onPress: () => {
              asking = false;
              void runSync(db, 'local');
            },
          },
          { text: 'Decide later', style: 'cancel', onPress: () => (asking = false) },
        ],
        { cancelable: false }
      );
    }
    return result;
  } catch (e) {
    setError(errorMessage(e));
    return 'error';
  } finally {
    setBusy(false);
  }
}

/** Sync now; when both sides changed, ask which copy to keep. Never throws. */
export function useSync() {
  const db = useDb();
  return useCallback((resolve?: Resolution) => runSync(db, resolve), [db]);
}
