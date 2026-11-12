import type { Db } from './client';

// Payees are a v1 engine table with no screen: the app uses the note and import rules instead.
// What remains is what the posting engine and its tests still touch.

/** Find by name (case-insensitive) or create. Returns null for a blank name. */
export function ensurePayee(db: Db, name: string): number | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const existing = db.getFirstSync<{ id: number }>('SELECT id FROM payees WHERE name = ? COLLATE NOCASE', [trimmed]);
  if (existing) return existing.id;
  return db.runSync('INSERT INTO payees (name) VALUES (?)', [trimmed]).lastInsertRowId;
}

export function setPayeeDefaultAccount(db: Db, id: number, accountId: number): void {
  db.runSync('UPDATE payees SET default_account_id = ? WHERE id = ?', [accountId, id]);
}
