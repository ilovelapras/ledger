// Decides what a sync should do. Pure so it can be tested without a network.

/** What the cloud copy says about itself (kept in the Drive file's properties, so no download is needed). */
export interface CloudHead {
  version: number;
  deviceId: string;
  updatedAt: string;
}

export interface LocalSyncState {
  /** Changed since the last sync. */
  dirty: boolean;
  /** Cloud version this device last pushed or pulled for the connected account (0 = never). */
  lastVersion: number;
  /** Has transactions, i.e. would be lost if replaced. */
  hasData: boolean;
}

export type SyncAction = 'none' | 'push' | 'pull' | 'conflict';

/** `prefer` is the user's choice of copy (conflict prompt, account switch): it wins whenever there is something to do. */
export function decideSync(local: LocalSyncState, cloud: CloudHead | null, prefer?: 'local' | 'cloud'): SyncAction {
  const action = decide(local, cloud);
  if (!prefer || action === 'none') return action;
  if (prefer === 'local') return 'push';
  return cloud ? 'pull' : action;
}

function decide(local: LocalSyncState, cloud: CloudHead | null): SyncAction {
  if (!cloud) return local.hasData || local.dirty ? 'push' : 'none';
  if (cloud.version === local.lastVersion) return local.dirty ? 'push' : 'none';
  // The cloud has changes this device has not seen (or was reset).
  if (local.lastVersion === 0) return local.hasData ? 'conflict' : 'pull';
  if (cloud.version > local.lastVersion) return local.dirty ? 'conflict' : 'pull';
  return 'conflict';
}
