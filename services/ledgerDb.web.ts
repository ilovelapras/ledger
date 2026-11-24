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
import { backupDatabaseAsync, deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm';
import type { Db } from '../db/client';
import { createSqlJsDb } from '../db/sqljs';
import { useDeviceSave } from './deviceSave';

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
        await writeToFile(raw.export());
      }
      if (useDeviceSave.getState().failing) useDeviceSave.setState({ failing: false, error: undefined });
    } catch (e) {
      dirty = true;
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
  db = createSqlJsDb(raw, () => {
    dirty = true;
    schedule(STORE_DELAY_MS);
  });
  if (!listening) {
    listening = true;
    // The last chance to store a change before the app is closed or the phone locks.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void storeNow();
    });
    window.addEventListener('pagehide', () => void storeNow());
    // Safari can keep a page frozen when it is left (Back brings it back as it was). A frozen page that is shown
    // again may have released its database (releaseDatabase) or be out of date: start afresh.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) window.location.reload();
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
  clearTimeout(timer);
  for (const w of workers) w.terminate();
  return true;
}

export function ledgerDb(): Db | null {
  return db;
}
