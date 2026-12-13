// Cloud sync: keeps the books in the connected Google account's hidden Drive folder.
// The whole database travels as one snapshot; see domain/sync.ts for when each side wins.

import type { Db } from '../db/client';
import { applySnapshot, buildSnapshot, hasLocalData } from '../db/sync';
import { decideSync, settleInterruptedPush } from '../domain/sync';
import { useLedgerStore } from '../hooks/useLedger';
import { getAccessToken, isCompletingSignIn } from './googleAuth';
import { downloadSnapshot, getCloudHead, uploadSnapshot } from './googleDrive';
import { logStorage } from './storageLog';
import { loadSyncState, updateSyncState } from './syncState';

/** For the storage log (web): how many transactions a copy of the books holds. */
const txCount = (db: Db) => db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions', [])?.n ?? 0;
const snapshotTx = (snap: unknown) =>
  (snap as { backup?: { tables?: { transactions?: unknown[] } } } | null)?.backup?.tables?.transactions?.length ?? null;

export type SyncResult = 'off' | 'signed-out' | 'in-sync' | 'pushed' | 'pulled' | 'conflict';

/** Which copy wins when this device and the cloud both changed. */
export type Resolution = 'local' | 'cloud';

let applyingRemote = false;
/** True while a pulled snapshot is being applied, so it is not mistaken for a local edit. */
export const isApplyingRemote = () => applyingRemote;

let edits = 0;
/** Called for every local edit; a sync that sees this change while it runs must not mark the books clean. */
export const noteLocalEdit = () => void edits++;

let running: Promise<SyncResult> | null = null;

export function syncNow(db: Db, resolve?: Resolution): Promise<SyncResult> {
  if (running) {
    // A chosen resolution must not be swallowed by a sync that is already in flight: run again after it.
    if (!resolve) return running;
    const after = running.then(() => run(db, resolve), () => run(db, resolve));
    running = after.finally(() => {
      if (running === after) running = null;
    });
    return running;
  }
  const current: Promise<SyncResult> = run(db, resolve).finally(() => {
    if (running === current) running = null;
  });
  running = current;
  return current;
}

/** Whether the connected Google account already holds a copy of the books. */
export async function cloudHasBooks(): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) throw new Error('Signed out of Google.');
  return (await getCloudHead(token)) != null;
}

async function run(db: Db, resolve?: Resolution): Promise<SyncResult> {
  const state = loadSyncState();
  if (state.mode !== 'gdrive') return 'off';
  // Web: Google just sent the user back from signing in (maybe to another account). Data storage finishes that and
  // then syncs; a sync now could still save the previous account's version under the new one.
  if (isCompletingSignIn()) return 'off';
  const editsAtStart = edits;
  const token = await getAccessToken();
  if (!token) return 'signed-out';

  const head = await getCloudHead(token);
  // The app was closed during an upload: did it arrive? (Until settled, its changes count as not sent.)
  const settled = settleInterruptedPush(state, head, state.deviceId);
  if (settled !== state) {
    updateSyncState(settled);
    logStorage('upload was cut off', { version: state.pushing, arrived: settled.lastVersion === state.pushing, cloudVersion: head?.version ?? null });
  }
  const action = decideSync({ dirty: settled.dirty, lastVersion: settled.lastVersion, hasData: hasLocalData(db) }, head, resolve);
  logStorage('sync', {
    action,
    ...(resolve ? { resolve } : {}),
    dirty: settled.dirty,
    lastVersion: settled.lastVersion,
    cloudVersion: head?.version ?? null,
    tx: txCount(db),
  });

  if (action === 'conflict') return 'conflict';
  if (action === 'none') {
    updateSyncState({ lastSyncedAt: new Date().toISOString() });
    return 'in-sync';
  }
  if (action === 'push') {
    const version = Math.max(head?.version ?? 0, settled.lastVersion) + 1;
    const snapshot = buildSnapshot(db, version, state.deviceId);
    // Noted in the books with the snapshot (nothing can change them in between): `dirty` is cleared now, so an edit made
    // during the upload, which the snapshot doesn't have, sets it again; `pushing` tells the next start-up, if the app
    // is closed before the upload finishes, to check whether it arrived (settleInterruptedPush).
    updateSyncState({ pushing: version, dirty: false });
    try {
      await uploadSnapshot(token, head?.fileId ?? null, snapshot);
    } catch (e) {
      updateSyncState({ pushing: 0, dirty: true });
      throw e;
    }
    const editedMeanwhile = loadSyncState().dirty;
    updateSyncState({ lastVersion: version, pushing: 0, lastSyncedAt: new Date().toISOString() });
    logStorage('pushed', { version, tx: snapshotTx(snapshot), editedMeanwhile });
    return 'pushed';
  }
  // pull
  if (!head) return 'in-sync';
  const snapshot = await downloadSnapshot(token, head.fileId);
  // Applying would silently discard an edit made while downloading: let the user choose instead.
  if (edits !== editsAtStart) return 'conflict';
  const txBefore = txCount(db);
  applySnapshot(db, snapshot);
  logStorage('pulled', { version: head.version, txBefore, txAfter: txCount(db) });
  updateSyncState({ lastVersion: head.version, dirty: false, pushing: 0, lastSyncedAt: new Date().toISOString() });
  applyingRemote = true;
  try {
    useLedgerStore.getState().bump();
  } finally {
    applyingRemote = false;
  }
  return 'pulled';
}
