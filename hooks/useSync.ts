import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { create } from 'zustand';
import { syncNow, type Resolution, type SyncResult } from '../utils/sync';
import { loadSyncState } from '../utils/syncState';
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

/** How the cloud copy stands, for the icon on the Trans. tab; null while the books are kept on this device only. */
export type SyncIndicator = 'syncing' | 'failed' | 'pending' | 'synced' | null;

/** Re-read when a sync starts or ends and whenever the screen showing it comes back into view. */
export function useSyncIndicator(): SyncIndicator {
  const busy = useSyncStatus((s) => s.busy);
  const error = useSyncStatus((s) => s.error);
  const [state, setState] = useState(loadSyncState);
  useEffect(() => setState(loadSyncState()), [busy, error]);
  useFocusEffect(useCallback(() => setState(loadSyncState()), []));
  if (state.mode !== 'gdrive') return null;
  return busy ? 'syncing' : error ? 'failed' : state.dirty ? 'pending' : 'synced';
}

let asking = false;

/** Sync now; when both sides changed, ask which copy to keep. Never throws. */
export function useSync() {
  const db = useDb();
  const run = useCallback(
    async (resolve?: Resolution): Promise<SyncResult | 'error'> => {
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
                  void run('cloud');
                },
              },
              {
                text: "Keep this device's data",
                onPress: () => {
                  asking = false;
                  void run('local');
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
    },
    [db]
  );
  return run;
}
