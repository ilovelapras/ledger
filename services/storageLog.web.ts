// Web: a diagnostic log of how the books are stored (saves to the database file, the app being hidden or shown,
// sync decisions), kept to find out why changes went missing after the iPhone web app was closed (2026-12).
//
// Every entry goes to two places, localStorage and IndexedDB, because one of the questions is which of the
// browser's stores keeps the latest writes when the app is killed: the log shows where each entry survived.
// It holds counts and versions only, never amounts, notes or names.
import type { StorageLogEntry } from './storageLog';

export type { StorageLogEntry } from './storageLog';

export const STORAGE_LOG_SUPPORTED = typeof window !== 'undefined';

const LOCAL_KEY = 'ledger.storagelog';
const LOCAL_MAX = 300;
const IDB_NAME = 'ledger-diagnostics';
const IDB_STORE = 'log';
const IDB_MAX = 1000;

const page = Math.random().toString(36).slice(2, 6);
let seq = 0;

let idb: Promise<IDBDatabase> | null = null;
function openIdb(): Promise<IDBDatabase> {
  idb ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the storage log.'));
  });
  return idb;
}

function readLocal(): StorageLogEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as StorageLogEntry[]) : [];
  } catch {
    return [];
  }
}

/** Record one event. Never throws: the log must not get in the way of the app. */
export function logStorage(event: string, details?: Record<string, unknown>): void {
  if (!STORAGE_LOG_SUPPORTED) return;
  const at = new Date().toISOString();
  // Sorts by time, then by order within the page.
  const id = `${at}~${page}~${String(seq++).padStart(4, '0')}`;
  const entry: StorageLogEntry = { id, at, page, event, ...(details ? { details } : {}) };
  try {
    const list = readLocal();
    list.push(entry);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(-LOCAL_MAX)));
  } catch {
    // localStorage full or unavailable: IndexedDB still gets it.
  }
  if (typeof indexedDB === 'undefined') return;
  void openIdb()
    .then((db) => {
      db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).put(entry, id);
    })
    .catch(() => undefined);
}

async function readIdb(): Promise<StorageLogEntry[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve(req.result as StorageLogEntry[]);
    req.onerror = () => reject(req.error);
  });
}

/** Keep the IndexedDB copy from growing without end: drop the oldest entries beyond IDB_MAX. */
async function pruneIdb(): Promise<void> {
  const db = await openIdb();
  const store = db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE);
  const countReq = store.count();
  countReq.onsuccess = () => {
    let extra = countReq.result - IDB_MAX;
    if (extra <= 0) return;
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c || extra-- <= 0) return;
      c.delete();
      c.continue();
    };
  };
}

/** Both copies merged, oldest first, each marked with where it was found. */
export async function readStorageLog(): Promise<StorageLogEntry[]> {
  const local = readLocal();
  const fromIdb = await readIdb().catch(() => [] as StorageLogEntry[]);
  const byId = new Map<string, StorageLogEntry>();
  for (const e of local) byId.set(e.id, { ...e, foundIn: 'local' });
  for (const e of fromIdb) byId.set(e.id, { ...e, foundIn: byId.has(e.id) ? 'both' : 'idb' });
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

if (STORAGE_LOG_SUPPORTED && typeof indexedDB !== 'undefined') void pruneIdb().catch(() => undefined);
