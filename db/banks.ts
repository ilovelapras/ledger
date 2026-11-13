// Banks: the header that bank accounts (Personal Account, Joint Account, Savings) sit under.
// A bank account is a header row (is_placeholder = 1) with one postable child row per currency it holds,
// so one account can hold SGD, USD, … while every ledger line stays in a single currency.

import { bankBrand, brandForName } from '../domain/banks';
import type { Account } from '../domain/types';
import { LedgerError, nowStamp, type Db } from './client';
import { nextFreeCode } from './categories';
import { BANK_GROUPS } from '../domain/accountGroups';

export interface Bank {
  id: number;
  name: string;
  /** Key of a logo in the catalogue (domain/banks.ts); null = generic bank icon. */
  logo: string | null;
  sort_order: number;
  created_at: string;
}

/** Name used for bank accounts whose bank isn't known (upgraded books, default chart). */
export const UNKNOWN_BANK_NAME = 'My Bank';

export function listBanks(db: Db): Bank[] {
  return db.getAllSync<Bank>('SELECT * FROM banks ORDER BY sort_order, id', []);
}

export function getBank(db: Db, id: number): Bank | null {
  return db.getFirstSync<Bank>('SELECT * FROM banks WHERE id = ?', [id]);
}

export function createBank(db: Db, input: { name: string; logo: string | null }): number {
  const name = input.name.trim();
  if (!name) throw new LedgerError('Enter the bank name.');
  if (input.logo && !bankBrand(input.logo)) throw new LedgerError('Unknown bank logo.');
  const order = (db.getFirstSync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM banks', [])?.m ?? 0) + 1;
  return db.runSync('INSERT INTO banks (name, logo, sort_order, created_at) VALUES (?, ?, ?, ?)', [name, input.logo, order, nowStamp()])
    .lastInsertRowId;
}

export function updateBank(db: Db, id: number, input: { name: string; logo: string | null }): void {
  const name = input.name.trim();
  if (!name) throw new LedgerError('Enter the bank name.');
  if (input.logo && !bankBrand(input.logo)) throw new LedgerError('Unknown bank logo.');
  db.runSync('UPDATE banks SET name = ?, logo = ? WHERE id = ?', [name, input.logo, id]);
}

/** Only a bank without accounts (hidden ones included) can be removed. */
export function removeBank(db: Db, id: number): void {
  const n = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM accounts WHERE bank_id = ?', [id])!.n;
  if (n > 0) throw new LedgerError('Move or delete the accounts under this bank first.');
  db.runSync('DELETE FROM banks WHERE id = ?', [id]);
}

/**
 * Upgrade bank accounts kept as single rows (books from before schema v5, older backups) to bank › account › currency:
 * each gets a header row under a bank recognised from its name (or "My Bank"), and becomes the header's currency row,
 * keeping its id so entries, repeats and favourites still point at it. Accounts with the same name, group and bank
 * but different currencies (how multi-currency accounts had to be entered before) are merged under one header.
 * Callers (migration, restore) already run inside a transaction.
 */
export function groupBankAccounts(db: Db): void {
  const legacy = db.getAllSync<Account>(
    `SELECT * FROM accounts WHERE type IN ('asset','liability') AND is_placeholder = 0 AND parent_id IS NULL
       AND grp IN (${BANK_GROUPS.map(() => '?').join(', ')}) ORDER BY sort_order, code`,
    [...BANK_GROUPS]
  );
  if (!legacy.length) return;
  const banks = listBanks(db);
  const bankFor = (accountName: string): number => {
    const brand = brandForName(accountName);
    const found = brand ? banks.find((b) => b.logo === brand.key) : banks.find((b) => b.logo == null && b.name === UNKNOWN_BANK_NAME);
    if (found) return found.id;
    const id = createBank(db, brand ? { name: brand.name, logo: brand.key } : { name: UNKNOWN_BANK_NAME, logo: null });
    banks.push(getBank(db, id)!);
    return id;
  };
  const headers = new Map<string, { id: number; currencies: Set<string> }>();
  for (const a of legacy) {
    const bankId = bankFor(a.name);
    const key = `${bankId}|${a.grp}|${a.name.trim().toLowerCase()}`;
    let header = headers.get(key);
    if (!header || header.currencies.has(a.currency)) {
      const id = db.runSync(
        `INSERT INTO accounts (code, name, type, subtype, currency, is_placeholder, grp, bank_id, sort_order, notes,
           include_in_totals, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
        [nextFreeCode(db, a.type), a.name, a.type, a.subtype, a.currency, a.grp, bankId, a.sort_order, a.notes, a.include_in_totals, a.is_active, nowStamp()]
      ).lastInsertRowId;
      header = { id, currencies: new Set() };
      headers.set(key, header);
    }
    header.currencies.add(a.currency);
    db.runSync('UPDATE accounts SET parent_id = ?, bank_id = ?, icon = NULL WHERE id = ?', [header.id, bankId, a.id]);
    // Cards and investments are linked to the account as a whole.
    db.runSync('UPDATE accounts SET payment_account_id = ? WHERE payment_account_id = ?', [header.id, a.id]);
  }
  // A merged account is visible while any of its currencies is.
  for (const h of headers.values()) {
    db.runSync('UPDATE accounts SET is_active = (SELECT MAX(is_active) FROM accounts WHERE parent_id = ?) WHERE id = ?', [h.id, h.id]);
  }
}
