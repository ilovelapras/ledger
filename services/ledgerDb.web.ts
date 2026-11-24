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
  }
  return db;
}
let listening = false;

export function ledgerDb(): Db | null {
  return db;
}
