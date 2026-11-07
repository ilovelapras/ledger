// Receipt photos linked to transactions. The image files live in the app's document directory;
// this table stores only the file name: the folder's absolute path changes when the app is reinstalled or
// re-signed, and rows travel between devices in backups and sync (older rows hold a full URI; use the last segment).

import { LedgerError, nowStamp, type Db } from './client';

export interface Attachment {
  id: number;
  transaction_id: number;
  uri: string;
  created_at: string;
}

/** The file name a stored attachment refers to (older rows hold a full URI), or null when it is not a plain file name
 *  inside the receipts folder (e.g. ".." from an edited backup, which could point a delete at another folder). */
export function attachmentFileName(stored: string): string | null {
  const name = String(stored).split(/[\\/]/).pop() ?? '';
  return /^[A-Za-z0-9._-]+$/.test(name) && name !== '.' && name !== '..' ? name : null;
}

export function listAttachments(db: Db, transactionId: number): Attachment[] {
  return db.getAllSync<Attachment>('SELECT * FROM attachments WHERE transaction_id = ? ORDER BY id', [transactionId]);
}

export function addAttachment(db: Db, transactionId: number, uri: string): number {
  const name = attachmentFileName(uri);
  if (!name) throw new LedgerError('This photo has an unusual file name and cannot be attached.');
  return db.runSync('INSERT INTO attachments (transaction_id, uri, created_at) VALUES (?, ?, ?)', [transactionId, name, nowStamp()])
    .lastInsertRowId;
}

/** Removes the row and returns the URI so the caller can delete the file. */
export function removeAttachment(db: Db, id: number): string | null {
  const row = db.getFirstSync<{ uri: string }>('SELECT uri FROM attachments WHERE id = ?', [id]);
  db.runSync('DELETE FROM attachments WHERE id = ?', [id]);
  return row?.uri ?? null;
}
