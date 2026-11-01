// Favourites: past transactions the user starred (☆ on a transaction's page) so they can find them again.
// The v2 `favorites` table (entry templates) is no longer used by the app; its rows are kept, untouched, in backups.

import type { Db } from './client';
import { listTxRows, type TxRow } from './stats';

export function isStarred(db: Db, transactionId: number): boolean {
  return db.getFirstSync<{ starred: number }>('SELECT starred FROM transactions WHERE id = ?', [transactionId])?.starred === 1;
}

export function setStarred(db: Db, transactionId: number, starred: boolean): void {
  db.runSync('UPDATE transactions SET starred = ? WHERE id = ?', [starred ? 1 : 0, transactionId]);
}

/** Starred transactions that still exist (not deleted), newest first. */
export function listStarred(db: Db): TxRow[] {
  return listTxRows(db, { from: '0000-01-01', to: '9999-12-31', starred: true });
}
