import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useLedgerStore } from '../hooks/useLedger';
import { useSync } from '../hooks/useSync';
import { isApplyingRemote, noteLocalEdit } from '../services/sync';
import { loadSyncState, updateSyncState } from '../services/syncState';

const PUSH_DELAY_MS = 4000;

/** Renders nothing. Syncs on launch and when the app returns to the foreground, shortly after every edit, and when
 *  the app is left with changes not uploaded yet. */
export function SyncRunner() {
  const sync = useSync();
  // The listeners below are set up once; they call the latest sync() through this ref.
  const syncRef = useRef(sync);
  useEffect(() => {
    syncRef.current = sync;
  }, [sync]);

  useEffect(() => {
    void syncRef.current();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void syncRef.current();
        return;
      }
      // Leaving the app (home screen, app switcher, lock): upload unsent changes now rather than after the delay, as
      // the app may be closed next. Best effort: the phone may pause the page before the upload finishes; if so, the
      // next start-up finds the upload under way and checks whether it arrived (services/sync.ts).
      const state = loadSyncState();
      if (state.mode !== 'gdrive' || !state.dirty) return;
      clearTimeout(timer);
      void syncRef.current();
    });

    const unsubscribe = useLedgerStore.subscribe((state, prev) => {
      if (state.version === prev.version || isApplyingRemote()) return;
      if (loadSyncState().mode !== 'gdrive') return;
      noteLocalEdit();
      updateSyncState({ dirty: true });
      clearTimeout(timer);
      timer = setTimeout(() => void syncRef.current(), PUSH_DELAY_MS);
    });
    return () => {
      appState.remove();
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  return null;
}
