// Phones: the storage log is a web-app diagnostic (services/storageLog.web.ts). Nothing is recorded here.

export interface StorageLogEntry {
  id: string;
  /** ISO time. */
  at: string;
  /** Which page load wrote it (a few letters, new each time the app opens). */
  page: string;
  event: string;
  details?: Record<string, unknown>;
  /** Where the entry was found when the log was read: localStorage, IndexedDB or both. */
  foundIn?: 'local' | 'idb' | 'both';
}

export const STORAGE_LOG_SUPPORTED = false;

export function logStorage(_event: string, _details?: Record<string, unknown>): void {}

export async function readStorageLog(): Promise<StorageLogEntry[]> {
  return [];
}
