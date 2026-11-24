import type { SQLiteDatabase } from 'expo-sqlite';
import type { Db } from '../db/client';

/** Phones: the database file is used directly. (Web: ledgerDb.web.ts keeps a copy in memory.) */
export async function openLedgerDb(file: SQLiteDatabase): Promise<Db> {
  return file;
}

/** Web only: free the database files before the page leaves for another site. Nothing to do on the phones. */
export async function releaseDatabase(): Promise<boolean> {
  return true;
}

/** The database the app works on when it isn't the provider's own (web); null on the phones. */
export function ledgerDb(): Db | null {
  return null;
}
