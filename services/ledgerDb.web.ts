// Web: the app works on a copy of the database held in memory on the page (sql.js), and stores it in the
// browser's database file in the background after each change.
//
// Why: expo-sqlite's web build runs SQLite in a worker, and its synchronous calls make the page spin until the
// worker answers. On Safari (every iPhone browser) that wait gives up after a few milliseconds, so a save on slow
// storage showed "Could not save — Sync operation timeout" although it went through; waiting longer froze the page
// white for a minute (docs/KNOWN_ISSUES.md). In memory, every read and write is an ordinary synchronous call, and
// only the background store talks to the worker, through its async calls, which never block the page.
//
// The file stays where it always was (expo-sqlite's OPFS file, opened by SQLiteProvider), so nothing moves: it
// is read once at start-up and written back with SQLite's backup, which replaces it in one transaction.
import { Alert } from 'react-native';
import { backupDatabaseAsync, deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm';
import type { Db } from '../db/client';
import { createSqlJsDb } from '../db/sqljs';
import { useDeviceSave } from './deviceSave';
import { logStorage, readStorageLog } from './storageLog';
import { loadSyncState } from './syncState';

/**
 * Store as soon as the code that made the change has finished. Writes are synchronous, so a burst of them (a save, an
 * import, a restore) all lands before this runs and is stored once; waiting longer only widens the moment in which
 * closing the app would lose the change.
 */
const STORE_DELAY_MS = 0;
const RETRY_MS = 3000;

// expo-sqlite makes one worker for the database and doesn't hand it out. Note each worker as it is made, so
// releaseDatabase() can end it: only then does the browser let go of the database files.
const workers: Worker[] = [];
if (typeof window !== 'undefined' && window.Worker) {
  const BrowserWorker = window.Worker;
  window.Worker = class extends BrowserWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      workers.push(this);
    }
  };
}

let released = false;
let file: SQLiteDatabase | null = null;
let raw: Database | null = null;
let db: Db | null = null;
let dirty = false;
let running: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

// Storage check (2026-12, while finding out why changes went missing on the iPhone): each store gives the file the
// next save number (in the SQLite header's application_id, which the app doesn't otherwise use), and once the store
// has finished, the number is noted in localStorage (and in the storage log, which IndexedDB keeps too). At start-up
// a file older than the last finished store means the browser lost a write it had confirmed.
const SAVED_KEY = 'ledger.storagelog.saved';
let saveNo = 0;

interface Saved {
  saveNo: number;
  at: string;
}

/** What the books hold, roughly: enough to tell two copies apart in the log. Counts only. */
function fingerprint(d: Database): Record<string, number> | null {
  try {
    const r = d.exec(
      'SELECT (SELECT count(*) FROM transactions), (SELECT coalesce(max(id), 0) FROM transactions), ' +
        '(SELECT count(*) FROM entries), (SELECT coalesce(sum(debit), 0) FROM entries)'
    )[0]?.values[0];
    return r ? { tx: Number(r[0]), maxTxId: Number(r[1]), entries: Number(r[2]), debitTotal: Number(r[3]) } : null;
  } catch {
    return null; // a new, empty database: no tables yet
  }
}

function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

/** The header of a file in WAL mode says so (bytes 18-19 = 2). The copies here are single files: mark them as such. */
function withoutWal(image: Uint8Array): Uint8Array {
  if (image.length >= 100) {
    image[18] = 1;
    image[19] = 1;
  }
  return image;
}

function schedule(ms: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void storeNow(), ms);
}

async function writeToFile(image: Uint8Array): Promise<void> {
  const copy = await deserializeDatabaseAsync(withoutWal(image));
  try {
    await backupDatabaseAsync({ sourceDatabase: copy, destDatabase: file! });
  } finally {
    await copy.closeAsync();
  }
}

/** Store the latest changes now (also when the app goes to the background). Resolves once they are stored or failed. */
export function storeNow(): Promise<void> {
  clearTimeout(timer);
  if (released) {
    // Only if the page didn't leave after all: say so rather than drop the change quietly.
    if (dirty) useDeviceSave.setState({ failing: true, error: 'Reload Ledger to store it' });
    return Promise.resolve();
  }
  running ??= (async () => {
    try {
      // A change made while one copy is being written is picked up by the next round.
      while (dirty && raw) {
        dirty = false;
        // Numbered, counted and copied in one go: nothing can change the books in between.
        const no = saveNo + 1;
        raw.exec(`PRAGMA application_id = ${no | 0}`);
        const fp = fingerprint(raw);
        const started = Date.now();
        const image = raw.export();
        await writeToFile(image);
        saveNo = no;
        const at = new Date().toISOString();
        try {
          localStorage.setItem(SAVED_KEY, JSON.stringify({ saveNo: no, at } satisfies Saved));
        } catch {}
        logStorage('stored', { saveNo: no, ...fp, ms: Date.now() - started, kb: Math.round(image.length / 1024) });
      }
      if (useDeviceSave.getState().failing) useDeviceSave.setState({ failing: false, error: undefined });
    } catch (e) {
      dirty = true;
      logStorage('store failed', { error: e instanceof Error ? e.message : String(e) });
      useDeviceSave.setState({ failing: true, error: e instanceof Error ? e.message : String(e) });
      schedule(RETRY_MS);
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Read the database file into memory. Called once, from SQLiteProvider's onInit (app/_layout.tsx). */
export async function openLedgerDb(fileDb: SQLiteDatabase): Promise<Db> {
  if (db && file === fileDb) return db;
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const image = await fileDb.serializeAsync();
  raw?.close();
  raw = new SQL.Database(image.length > 0 ? withoutWal(image) : undefined);
  file = fileDb;
  checkLastSave(raw, image.length);
  db = createSqlJsDb(raw, () => {
    dirty = true;
    schedule(STORE_DELAY_MS);
  });
  if (!listening) {
    listening = true;
    // The last chance to store a change before the app is closed or the phone locks.
    document.addEventListener('visibilitychange', () => {
      logStorage(document.visibilityState === 'hidden' ? 'hidden' : 'shown', { unsaved: dirty, storing: running != null });
      if (document.visibilityState === 'hidden') void storeNow();
    });
    window.addEventListener('pagehide', (e) => {
      logStorage('pagehide', { persisted: e.persisted, unsaved: dirty, storing: running != null });
      void storeNow();
    });
    // Safari can keep a page frozen when it is left (Back brings it back as it was). A frozen page that is shown
    // again may have released its database (releaseDatabase) or be out of date: start afresh.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        logStorage('restored from back/forward cache: reloading');
        window.location.reload();
      }
    });
  }
  return db;
}
let listening = false;

/**
 * Before the page leaves for another site (Google sign-in): store the latest changes, then end the database worker
 * so the browser frees the database files. Safari may keep this page frozen while the user is away, and a frozen
 * page that still held the files kept the page Google sends the user back to from opening the database (a white
 * screen). False (and nothing released) if the latest changes couldn't be stored.
 */
export async function releaseDatabase(): Promise<boolean> {
  if (released) return true;
  await storeNow();
  if (dirty) return false;
  released = true;
  logStorage('released for Google sign-in', { saveNo });
  clearTimeout(timer);
  for (const w of workers) w.terminate();
  return true;
}

/**
 * Start-up: compare the file just read with the last store that finished. Older means the browser lost a write it
 * had confirmed: say so, and with Google Drive on, make the next sync ask which copy to keep instead of uploading
 * this older one over the cloud's.
 */
function checkLastSave(d: Database, bytes: number): void {
  try {
    saveNo = Number(d.exec('PRAGMA application_id')[0]?.values[0]?.[0] ?? 0);
  } catch {
    saveNo = 0;
  }
  const opened = saveNo;
  const last = readSaved();
  logStorage('opened', {
    saveNo: opened,
    ...fingerprint(d),
    kb: Math.round(bytes / 1024),
    lastStoredNo: last?.saveNo ?? null,
    lastStoredAt: last?.at ?? null,
    sync: { mode: loadSyncState().mode, ...syncSettings(d) },
  });
  // The file carries its own sync state (db/deviceSync.ts), so an older file also knows what of it is not in Google
  // Drive yet: the sync handles it as it is (pulls Drive's copy if that is newer and nothing here is unsent, else asks).
  const behindLocal = last != null && last.saveNo > opened;
  if (behindLocal) {
    reportOlderFile(last.saveNo - opened, last.at);
  } else if (last != null && last.saveNo < opened) {
    logStorage('note: file is newer than the last store noted in localStorage (the page closed while storing, or localStorage lost a write)');
  }
  // IndexedDB keeps its own record of the stores: check it too (it arrives a moment later).
  void readStorageLog().then((log) => {
    const lastIdb = [...log].reverse().find((e) => e.event === 'stored' && e.foundIn !== 'local');
    const idbNo = Number(lastIdb?.details?.saveNo ?? 0);
    if (lastIdb && idbNo > opened && !behindLocal) reportOlderFile(idbNo - opened, lastIdb.at);
  });
}

/** The sync state stored in the file (db/deviceSync.ts), for the log. */
function syncSettings(d: Database): Record<string, string> | null {
  try {
    const rows = d.exec("SELECT key, value FROM settings WHERE key LIKE 'sync\\_%' ESCAPE '\\'")[0]?.values ?? [];
    return Object.fromEntries(rows.map(([k, v]) => [String(k), String(v)]));
  } catch {
    return null; // a new, empty database: no tables yet
  }
}

function reportOlderFile(missing: number, lastAt: string): void {
  logStorage('FILE IS OLDER than the last finished store', { missing, lastAt });
  const time = new Date(lastAt).toLocaleString();
  setTimeout(
    () =>
      Alert.alert(
        'Some changes may be missing',
        `Ledger opened an older copy of your data than the one it last saved on this device (${missing} save${missing === 1 ? '' : 's'} missing, the last one at ${time}).` +
          '\n\nPlease send the storage log: More → Data storage → Storage log → Share.'
      ),
    1500
  );
}

export function ledgerDb(): Db | null {
  return db;
}
