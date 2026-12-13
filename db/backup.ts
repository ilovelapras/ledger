import type { AccountSubtype, AccountType } from '../domain/types';
import { attachmentFileName } from './attachments';
import { getAllPaged, LedgerError, type Db } from './client';
import { groupBankAccounts } from './banks';
import { addInvestmentGainsAccount, addMainExpenseCategories, SCHEMA_VERSION, tagExpenses } from './schema';
import { groupForSubtype } from '../domain/accountGroups';
import { SYNC_SETTING_PREFIX } from './deviceSync';
import { removeRetiredSettings, setSetting } from './settings';

// Every table of the current schema (a test checks none is missing). Foreign keys are off during restore,
// so the order only matters for readability: parents before children.
export const TABLES = [
  'settings',
  'banks',
  'accounts',
  'payees',
  'recurrences',
  'transactions',
  'reconciliations',
  'entries',
  'budgets',
  'favorites',
  'attachments',
  'audit_log',
  'import_items',
  'import_rules',
  'import_links',
  'investment_values',
] as const;

export interface Backup {
  app: 'ledger';
  schemaVersion: number;
  exportedAt: string;
  tables: Record<(typeof TABLES)[number], Record<string, unknown>[]>;
}

export function exportBackup(db: Db): Backup {
  const tables = {} as Backup['tables'];
  for (const t of TABLES) tables[t] = getAllPaged<Record<string, unknown>>(db, `SELECT * FROM ${t} ORDER BY rowid`);
  // This device's sync state (db/deviceSync.ts) means nothing on another device or in a restored copy.
  tables.settings = tables.settings.filter((r) => !String(r.key).startsWith(SYNC_SETTING_PREFIX));
  return { app: 'ledger', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables };
}

/** Settings that belong to one device: import choices (`capture_*`, see services/capture.ts: notification access and
 *  the like) and its Google Drive sync state (`sync_*`, db/deviceSync.ts). */
export const DEVICE_SETTING_PREFIXES = ['capture_', SYNC_SETTING_PREFIX] as const;
const DEVICE_KEYS = DEVICE_SETTING_PREFIXES.map(() => 'key LIKE ?').join(' OR ');
const DEVICE_PATTERNS = DEVICE_SETTING_PREFIXES.map((p) => `${p}%`);

/** Runs `replace` (restore, pull, erase) and puts this device's own settings back afterwards. Settings of removed
 *  features that came in with the data (e.g. a backup from before the passcode was removed) are dropped. */
export function keepingDeviceSettings(db: Db, replace: () => void): void {
  const prefixed = db.getAllSync<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE ${DEVICE_KEYS}`, DEVICE_PATTERNS);
  replace();
  db.runSync(`DELETE FROM settings WHERE ${DEVICE_KEYS}`, DEVICE_PATTERNS);
  for (const r of prefixed) setSetting(db, r.key, r.value);
  removeRetiredSettings(db);
}

/** Parses the text of a backup file (as saved by Backup, possibly with a byte-order mark added by another app). */
export function parseBackupFile(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new LedgerError('This is not a Ledger backup file.');
  }
  const b = data as Backup;
  if (!b || b.app !== 'ledger' || typeof b.tables !== 'object') throw new LedgerError('This is not a Ledger backup file.');
  return b;
}

/** Restore from a backup file: replaces the books but keeps this device's own settings (import choices). */
export function restoreBackupOnDevice(db: Db, data: unknown): void {
  keepingDeviceSettings(db, () => restoreBackup(db, data));
}

/** Replace everything with the backup's contents, atomically. */
export function restoreBackup(db: Db, data: unknown): void {
  const b = data as Backup;
  if (!b || b.app !== 'ledger' || typeof b.tables !== 'object') throw new LedgerError('This is not a Ledger backup file.');
  if (b.schemaVersion > SCHEMA_VERSION) throw new LedgerError('This backup is from a newer version of the app.');
  const tables = { ...b.tables };
  for (const t of TABLES) {
    // Tables added after the backup was made are simply empty.
    if (tables[t] === undefined && b.schemaVersion < SCHEMA_VERSION) tables[t] = [];
    if (!Array.isArray(tables[t])) throw new LedgerError(`Backup is missing "${t}".`);
  }
  // A backup from an early development v8 starred transactions through favorites.transaction_id (see repairEarlyV8).
  const starred: number[] = [];
  tables.favorites = tables.favorites.map(({ transaction_id, ...f }) => {
    if (typeof transaction_id === 'number') starred.push(transaction_id);
    return f;
  });
  // Photos are stored by file name: keep only plain names (older rows hold a full URI), never a path out of the folder.
  tables.attachments = tables.attachments.flatMap((r) => {
    const name = typeof r.uri === 'string' ? attachmentFileName(r.uri) : null;
    return name ? [{ ...r, uri: name }] : [];
  });
  db.execSync('PRAGMA foreign_keys = OFF;');
  try {
    db.withTransactionSync(() => {
      for (const t of [...TABLES].reverse()) db.runSync(`DELETE FROM ${t}`, []);
      db.runSync(`DELETE FROM sqlite_sequence`, []);
      for (const t of TABLES) {
        for (const row of tables[t]) {
          const cols = Object.keys(row);
          if (cols.some((c) => !/^[a-z_]+$/.test(c))) throw new LedgerError('Backup contains invalid column names.');
          db.runSync(
            `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
            cols.map((c) => row[c] as string | number | null)
          );
        }
      }
      // Rows from before a migration lack the data that migration derives: do it here.
      if (b.schemaVersion < 2) {
        const rows = db.getAllSync<{ id: number; type: AccountType; subtype: AccountSubtype }>(
          `SELECT id, type, subtype FROM accounts WHERE type IN ('asset','liability') AND is_placeholder = 0 AND grp IS NULL`,
          []
        );
        for (const r of rows) db.runSync('UPDATE accounts SET grp = ? WHERE id = ?', [groupForSubtype(r.type, r.subtype), r.id]);
      }
      if (b.schemaVersion < 4) addMainExpenseCategories(db);
      if (b.schemaVersion < 5) groupBankAccounts(db);
      if (b.schemaVersion < 6) tagExpenses(db);
      if (b.schemaVersion < 10) addInvestmentGainsAccount(db);
      for (const id of starred) db.runSync('UPDATE transactions SET starred = 1 WHERE id = ?', [id]);
      const bad = db.getAllSync<Record<string, unknown>>('PRAGMA foreign_key_check', []);
      if (bad.length) throw new LedgerError('Backup failed integrity checks; nothing was changed.');
      const unbalanced = db.getFirstSync(
        'SELECT transaction_id FROM entries GROUP BY transaction_id HAVING SUM(debit) <> SUM(credit) LIMIT 1',
        []
      );
      if (unbalanced) throw new LedgerError('Backup contains an unbalanced transaction; nothing was changed.');
    });
  } finally {
    db.execSync('PRAGMA foreign_keys = ON;');
  }
}

/** Wipe all data and re-run first-time setup on next launch. */
export function resetAll(db: Db): void {
  db.execSync('PRAGMA foreign_keys = OFF;');
  try {
    db.withTransactionSync(() => {
      for (const t of [...TABLES].reverse()) db.execSync(`DROP TABLE IF EXISTS ${t}`);
      db.execSync('PRAGMA user_version = 0');
    });
  } finally {
    db.execSync('PRAGMA foreign_keys = ON;');
  }
}

function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  // Excel runs text starting with = + - @ as a formula: a note like "=HYPERLINK(...)" must stay text. Numbers are left alone.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

