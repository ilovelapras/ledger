import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useLedgerStore } from '../hooks/useLedger';
import { useSync } from '../hooks/useSync';
import { isApplyingRemote, noteLocalEdit } from '../utils/sync';
import { loadSyncState, updateSyncState } from '../utils/syncState';

const PUSH_DELAY_MS = 4000;

/** Renders nothing. Syncs on launch and when the app returns to the foreground, and shortly after every edit. */
export function SyncRunner() {
  const sync = useSync();
  const syncRef = useRef(sync);
  syncRef.current = sync;

  useEffect(() => {
    void syncRef.current();
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncRef.current();
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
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
