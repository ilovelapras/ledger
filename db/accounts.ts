import { getAccountTypeFromCode, isBalanceSheetType } from '../domain/accounting';
import type { Account, AccountSubtype, AccountType } from '../domain/types';
import { inTransaction, LedgerError, nowStamp, type Db } from './client';
import { getSettings } from './settings';
import { writeAudit } from './audit';

export function listAccounts(db: Db, includeInactive = true): Account[] {
  return db.getAllSync<Account>(
    `SELECT * FROM accounts ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY code`,
    []
  );
}

export function getAccount(db: Db, id: number): Account | null {
  return db.getFirstSync<Account>('SELECT * FROM accounts WHERE id = ?', [id]);
}

export function getAccountByCode(db: Db, code: string): Account | null {
  return db.getFirstSync<Account>('SELECT * FROM accounts WHERE code = ?', [code]);
}

export function requireAccountByCode(db: Db, code: string): Account {
  const a = getAccountByCode(db, code);
  if (!a) throw new LedgerError(`System account ${code} is missing. Restore it in Accounts.`);
  return a;
}

export interface AccountInput {
  code: string;
  name: string;
  type: AccountType;
  subtype: AccountSubtype;
  parent_id: number | null;
  currency: string;
  is_placeholder: boolean;
  institution?: string | null;
  account_no?: string | null;
  notes?: string | null;
}

function validate(db: Db, input: AccountInput, id?: number): void {
  if (!/^\d{4,6}$/.test(input.code)) throw new LedgerError('Code must be 4–6 digits.');
  const fromCode = getAccountTypeFromCode(input.code);
  if (fromCode !== input.type)
    throw new LedgerError('Code range must match the type: 1 assets, 2 liabilities, 3 equity, 4 income, 5 expenses.');
  if (!input.name.trim()) throw new LedgerError('Name is required.');
  const dup = getAccountByCode(db, input.code);
  if (dup && dup.id !== id) throw new LedgerError(`Code ${input.code} is already used by "${dup.name}".`);
  const base = getSettings(db).baseCurrency;
  if (!isBalanceSheetType(input.type) || input.type === 'equity') {
    if (input.currency !== base) throw new LedgerError('Income, expense and equity accounts use the base currency.');
  }
  if (input.parent_id != null) {
    const parent = getAccount(db, input.parent_id);
    if (!parent) throw new LedgerError('Parent account not found.');
    if (parent.type !== input.type) throw new LedgerError('Parent must be the same type.');
    if (id != null) {
      // Prevent cycles.
      let p: Account | null = parent;
      let guard = 0;
      while (p && guard++ < 20) {
        if (p.id === id) throw new LedgerError('An account cannot be its own parent.');
        p = p.parent_id != null ? getAccount(db, p.parent_id) : null;
      }
    }
  }
}

export function createAccount(db: Db, input: AccountInput): number {
  validate(db, input);
  let id = 0;
  inTransaction(db, () => {
    id = db.runSync(
      `INSERT INTO accounts (code, name, type, subtype, parent_id, currency, is_placeholder, institution, account_no, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.code,
        input.name.trim(),
        input.type,
        input.subtype,
        input.parent_id,
        input.currency,
        input.is_placeholder ? 1 : 0,
        input.institution?.trim() || null,
        input.account_no?.trim() || null,
        input.notes?.trim() || null,
        nowStamp(),
      ]
    ).lastInsertRowId;
    writeAudit(db, 'create', 'account', id, null, getAccount(db, id));
  });
  return id;
}

