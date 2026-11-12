// Import inbox: transactions found in bank alerts, emails and statements wait here until the user adds or
// dismisses them. Adding goes through the same form → posting path as the entry form, so every entry balances.

import { SG_BANKS, SG_INVESTMENTS } from '../domain/banks';
import { LIVE_MATCH_DAYS, MATCH_DAYS, fingerprints, sameMerchant, shiftDate } from '../domain/importing/match';
import { knownCategory, looksLikeTransfer, merchantKey, merchantLabel } from '../domain/importing/merchant';
import type { Candidate, ImportSource } from '../domain/importing/types';
import { toDecimalString } from '../domain/money';
import { emptyForm, formToEntries, MODE_TO_KIND, type TxFormValues } from '../domain/txForm';
import type { ExpenseScope } from '../domain/types';
import { inTransaction, LedgerError, nowStamp, type Db } from './client';
import { buildFormContext } from './formContext';
import { listBankAccounts, postingAccount } from './moneyAccounts';
import { personInText } from './people';
import { bookRate } from './reports';
import { createTransaction, getTransaction, voidTransaction } from './transactions';

/** Added and dismissed items are kept this long (so the same alert isn't offered again), then deleted. */
const KEEP_DAYS = 90;

export interface ImportItem {
  id: number;
  source: ImportSource;
  bank: string | null;
  account_hint: string | null;
  date: string;
  time: string | null;
  amount: number;
  currency: string;
  direction: 'out' | 'in';
  description: string;
  raw: string | null;
  status: 'pending' | 'added' | 'dismissed';
  transaction_id: number | null;
}

/** refund = money in against an expense category (a shop refund, a friend's share of a bill). */
export type ImportMode = 'payment' | 'receipt' | 'refund' | 'transfer';

/** Entry-form mode of an import mode (a refund is money in). */
export const formMode = (m: ImportMode) => (m === 'refund' ? 'receipt' : m);

/** What the inbox proposes for an item; the user can change any of it before adding. */
export interface ImportChoice {
  mode: ImportMode;
  /** Money account (posting row) the bank text refers to. */
  accountId: number | null;
  categoryId: number | null;
  /** Transfers: the other account (paid from, for money in, e.g. a friend paying back; paid to, for money out). */
  otherAccountId: number | null;
  scope: ExpenseScope;
  note: string;
}

export interface InboxItem extends ImportItem {
  suggestion: ImportChoice;
  /** A transaction already in the books that looks like this one (same account, amount, a few days apart). */
  matchId: number | null;
}

/** Put found transactions in the inbox. Returns how many are new (repeats of items already seen are skipped). */
export function addCandidates(db: Db, candidates: Candidate[]): number {
  const keys = fingerprints(candidates);
  let added = 0;
  inTransaction(db, () => {
    candidates.forEach((c, i) => {
      if (db.getFirstSync('SELECT 1 FROM import_items WHERE fingerprint = ?', [keys[i]])) return;
      const twin = nearTwin(db, c);
      if (twin) {
        // e.g. the push alert came first and the email adds what it lacked.
        db.runSync(
          `UPDATE import_items SET description = CASE WHEN description = '' THEN ? ELSE description END,
             account_hint = COALESCE(account_hint, ?), time = COALESCE(time, ?) WHERE id = ? AND status = 'pending'`,
          [c.description, c.accountHint, c.time, twin]
        );
        return;
      }
      db.runSync(
        `INSERT INTO import_items (source, bank, account_hint, date, time, amount, currency, direction, description, raw,
           fingerprint, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [c.source, c.bank, c.accountHint, c.date, c.time, c.amount, c.currency, c.direction, c.description, c.raw, keys[i], nowStamp()]
      );
      added++;
    });
  });
  return added;
}

/**
 * The same transaction already reported another way: another source (alert vs email vs statement), or another app on
 * the phone (a Google Wallet tap, which names no bank, vs the bank's own alert). Two reports from one source and bank
 * are two purchases. Live reports match within a day, a statement line within a few (it posts later). The merchant
 * names must look alike: two S$5 lunches at different stalls stay two items.
 */
function nearTwin(db: Db, c: Candidate): number | null {
  const rows = db.getAllSync<{ id: number; description: string }>(
    `SELECT id, description FROM import_items
     WHERE (source <> ? OR bank IS NOT ?) AND amount = ? AND currency = ? AND direction = ? AND date BETWEEN ? AND ?
       AND ABS(julianday(date) - julianday(?)) <= CASE WHEN source = 'pdf' OR ? = 'pdf' THEN ? ELSE ? END
       AND (bank IS NULL OR ? IS NULL OR bank = ?)
       AND (account_hint IS NULL OR ? IS NULL OR account_hint = ?)
     ORDER BY ABS(julianday(date) - julianday(?)), id`,
    [
      c.source, c.bank, c.amount, c.currency, c.direction, shiftDate(c.date, -MATCH_DAYS), shiftDate(c.date, MATCH_DAYS),
      c.date, c.source, MATCH_DAYS, LIVE_MATCH_DAYS,
      c.bank, c.bank, c.accountHint, c.accountHint, c.date,
    ]
  );
  return rows.find((r) => sameMerchant(r.description, c.description))?.id ?? null;
}

export function countPending(db: Db): number {
  return db.getFirstSync<{ n: number }>(`SELECT COUNT(*) AS n FROM import_items WHERE status = 'pending'`, [])?.n ?? 0;
}

export function getImportItem(db: Db, id: number): ImportItem | null {
  return db.getFirstSync<ImportItem>('SELECT * FROM import_items WHERE id = ?', [id]);
}

/** Pending items, newest first, each with a suggestion and any matching transaction already in the books. */
export function listPending(db: Db): InboxItem[] {
  const items = db.getAllSync<ImportItem>(`SELECT * FROM import_items WHERE status = 'pending' ORDER BY date DESC, id DESC`, []);
  const used = new Set<number>();
  return items.map((it) => {
    const suggestion = suggest(db, it);
    const matchId = suggestion.accountId != null ? findMatch(db, it, suggestion.accountId, used) : null;
    if (matchId != null) used.add(matchId);
    return { ...it, suggestion, matchId };
  });
}

function activeAccount(db: Db, id: number | null | undefined): number | null {
  if (id == null) return null;
  return db.getFirstSync<{ id: number }>('SELECT id FROM accounts WHERE id = ? AND is_active = 1 AND is_placeholder = 0', [id])?.id ?? null;
}

/** Money moving to or from a bank or platform by name ("PayNow … to MariBank Singapore", "Funds Transfer … to ibkr wire
 *  account"): the user's own account there, if they have exactly one. Only for transfer wording, so a shop that happens
 *  to share a name ("Wise Owl Cafe") stays a purchase. */
function ownAccountNamed(db: Db, it: Pick<ImportItem, 'description' | 'raw' | 'currency'>, notId: number | null): number | null {
  if (!/\b(?:transfer|paynow|fast|giro|wire|sent|top[- ]?up)\b/i.test(it.raw || it.description)) return null;
  const bank = SG_BANKS.find((b) => b.match.test(it.description));
  const platform = SG_INVESTMENTS.find((b) => b.match.test(it.description));
  const ids = new Set<number>();
  if (bank) {
    for (const h of listBankAccounts(db).filter((h) => h.bank_logo === bank.key)) {
      const row = postingAccount(db, h.id, it.currency);
      if (row) ids.add(row.id);
    }
  }
  if (platform) {
    for (const r of db.getAllSync<{ id: number }>(
      `SELECT id FROM accounts WHERE brand = ? AND is_active = 1 AND is_placeholder = 0`, [platform.key])) ids.add(r.id);
  }
  ids.delete(notId ?? -1);
  return ids.size === 1 ? [...ids][0] : null;
}

export function suggest(
  db: Db,
  it: Pick<ImportItem, 'bank' | 'account_hint' | 'direction' | 'description' | 'raw' | 'currency'>
): ImportChoice {
  const link = (hint: string) =>
    db.getFirstSync<{ account_id: number }>('SELECT account_id FROM import_links WHERE bank = ? AND account_hint = ?', [it.bank ?? '', hint])
      ?.account_id;
  const accountId = activeAccount(db, (it.account_hint ? link(it.account_hint) : undefined) ?? link(''));
  const note = merchantLabel(it.description);
  if (looksLikeTransfer(it.description)) {
    // A card's "PAYMENT - THANK YOU" usually comes from the bank account the card belongs to.
    const card = accountId != null ? db.getFirstSync<{ payment_account_id: number | null; currency: string }>(
      `SELECT payment_account_id, currency FROM accounts WHERE id = ? AND grp = 'card'`, [accountId]) : null;
    const otherAccountId = card?.payment_account_id != null ? postingAccount(db, card.payment_account_id, card.currency)?.id ?? null : null;
    return { mode: 'transfer', accountId, categoryId: null, otherAccountId, scope: 'personal', note };
  }
  const key = merchantKey(it.description);
  const rule = key
    ? db.getFirstSync<{ category_id: number | null; other_account_id: number | null; scope: ExpenseScope | null }>(
        'SELECT category_id, other_account_id, scope FROM import_rules WHERE merchant_key = ? AND direction = ?',
        [key, it.direction]
      )
    : null;
  const own = rule ? null : ownAccountNamed(db, it, accountId);
  if (own != null) return { mode: 'transfer', accountId, categoryId: null, otherAccountId: own, scope: 'personal', note };
  // Money from a friend: learned before, or their name is in the alert ("from ALEX TAN" → Alex) → they're paying back.
  const friend = activeAccount(db, rule?.other_account_id) ?? (it.direction === 'in' ? personInText(db, it.description) : null);
  if (friend != null) return { mode: 'transfer', accountId, categoryId: null, otherAccountId: friend, scope: 'personal', note };
  let categoryId = activeAccount(db, rule?.category_id);
  const categoryType = categoryId != null ? db.getFirstSync<{ type: string }>('SELECT type FROM accounts WHERE id = ?', [categoryId])?.type : null;
  if (categoryId == null && it.direction === 'out') {
    const name = knownCategory(it.description);
    if (name) {
      categoryId =
        db.getFirstSync<{ id: number }>(
          `SELECT id FROM accounts WHERE type = 'expense' AND name = ? COLLATE NOCASE AND is_active = 1 AND is_placeholder = 0 LIMIT 1`,
          [name]
        )?.id ?? null;
    }
  }
  return {
    mode: it.direction === 'out' ? 'payment' : categoryType === 'expense' ? 'refund' : 'receipt',
    accountId,
    categoryId,
    otherAccountId: null,
    scope: rule?.scope ?? 'personal',
    note,
  };
}

/** A posted transaction on `accountId` moving the same amount the same way, within a few days. */
function findMatch(db: Db, it: ImportItem, accountId: number, used: Set<number>): number | null {
  const rows = db.getAllSync<{ id: number }>(
    `SELECT t.id FROM transactions t JOIN entries e ON e.transaction_id = t.id
     JOIN accounts a ON a.id = e.account_id
     WHERE t.status = 'posted' AND t.kind <> 'opening' AND e.account_id = ? AND a.currency = ? AND e.fx_amount = ?
       AND ${it.direction === 'out' ? 'e.credit > 0' : 'e.debit > 0'}
       AND t.date BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM import_items i WHERE i.transaction_id = t.id)
     ORDER BY ABS(julianday(t.date) - julianday(?)), t.id`,
    [accountId, it.currency, it.amount, shiftDate(it.date, -MATCH_DAYS), shiftDate(it.date, MATCH_DAYS), it.date]
  );
  return rows.find((r) => !used.has(r.id))?.id ?? null;
}

/** Why an item can't be added straight from the inbox (it then opens in the entry form), or null. */
export function cannotAddReason(db: Db, it: ImportItem, c: ImportChoice): string | null {
  if (c.accountId == null) return 'Choose the account';
  const account = db.getFirstSync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [c.accountId]);
  if (!account) return 'Choose the account';
  if (account.currency !== it.currency) return `Enter the ${account.currency} amount`;
  if (c.mode === 'transfer') {
    if (c.otherAccountId == null) return 'Choose the other account';
    const other = db.getFirstSync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [c.otherAccountId]);
    if (other?.currency !== account.currency) return 'Open to enter both amounts';
  } else if (c.categoryId == null) return 'Choose a category';
  return null;
}

/** Entry-form values for an item, so it can also be opened in the normal entry form. */
export function importFormValues(db: Db, it: ImportItem, c: ImportChoice): TxFormValues {
  const v = emptyForm(formMode(c.mode), it.date);
  v.description = c.note;
  v.scope = c.scope;
  const account = c.accountId != null ? db.getFirstSync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [c.accountId]) : null;
  const amount = account && account.currency === it.currency ? toDecimalString(it.amount, it.currency) : '';
  if (c.mode === 'transfer') {
    const [from, to] = it.direction === 'out' ? [c.accountId, c.otherAccountId] : [c.otherAccountId, c.accountId];
    v.fromId = from;
    v.toId = to;
    // Money in: the amount is what arrived; between same-currency accounts it is also what was sent.
    const other = c.otherAccountId != null ? db.getFirstSync<{ currency: string }>('SELECT currency FROM accounts WHERE id = ?', [c.otherAccountId]) : null;
    if (it.direction === 'out' || other?.currency === it.currency) v.sent = amount;
    if (it.direction === 'in') v.received = amount;
  } else {
    v.moneyAccountId = c.accountId;
    v.lines[0].accountId = c.categoryId;
    v.lines[0].amount = amount;
    v.lines[0].side = c.mode === 'payment' ? 'dr' : 'cr';
  }
  const base = buildFormContext(db).baseCurrency;
  const rateFrom = c.mode === 'transfer' ? v.fromId : c.accountId;
  if (rateFrom != null && account && it.currency !== base) {
    const r = bookRate(db, rateFrom, it.date);
    if (r) {
      if (c.mode === 'transfer') v.fromRate = r;
      else v.rate = r;
    }
  }
  return v;
}

/** Add items to the books in one go. Every item must pass `cannotAddReason`; nothing is saved if one fails. */
export function confirmItems(db: Db, picks: { id: number; choice: ImportChoice }[]): number[] {
  const ids: number[] = [];
  inTransaction(db, () => {
    const ctx = buildFormContext(db);
    for (const { id, choice } of picks) {
      const it = getImportItem(db, id);
      if (!it || it.status !== 'pending') continue;
      const reason = cannotAddReason(db, it, choice);
      if (reason) throw new LedgerError(`${choice.note || it.description}: ${reason}.`);
      const v = importFormValues(db, it, choice);
      const txId = createTransaction(db, {
        date: it.date,
        time: it.time,
        kind: MODE_TO_KIND[formMode(choice.mode)],
        description: choice.note,
        memo: null,
        scope: choice.mode === 'payment' || choice.mode === 'refund' ? choice.scope : null,
        entries: formToEntries(v, ctx),
      });
      markAdded(db, id, txId);
      ids.push(txId);
    }
  });
  return ids;
}

/** Link an item to the transaction made from it, and learn its account, category and scope for next time. */
export function markAdded(db: Db, importId: number, txId: number): void {
  const it = getImportItem(db, importId);
  const tx = getTransaction(db, txId);
  // "Save & add another" from the form calls this again: the item stays with its first transaction.
  if (!it || !tx || it.status !== 'pending') return;
  inTransaction(db, () => {
    db.runSync(`UPDATE import_items SET status = 'added', transaction_id = ?, raw = NULL WHERE id = ?`, [txId, importId]);
    const now = nowStamp();
    const lines = tx.entries;
    const money = lines.find((e) => ['asset', 'liability'].includes(e.account_type) && (it.direction === 'out' ? e.credit > 0 : e.debit > 0));
    // Bank + card/account ending; an alert that doesn't name its bank still links by the ending.
    if (money && (it.bank || it.account_hint)) {
      db.runSync(
        `INSERT INTO import_links (bank, account_hint, account_id, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (bank, account_hint) DO UPDATE SET account_id = excluded.account_id, updated_at = excluded.updated_at`,
        [it.bank ?? '', it.account_hint ?? '', money.account_id, now]
      );
    }
    const category = lines.find((e) => e.account_type === 'income' || e.account_type === 'expense');
    const key = merchantKey(it.description);
    const other = tx.kind === 'transfer' ? lines.find((e) => e.account_id !== money?.account_id && e.account_type === 'asset') : undefined;
    if (other && key && db.getFirstSync(`SELECT 1 FROM accounts WHERE id = ? AND grp = 'people'`, [other.account_id])) {
      // Learn who this is: the next payment from them is suggested as paying back again.
      db.runSync(
        `INSERT INTO import_rules (merchant_key, direction, category_id, other_account_id, scope, updated_at) VALUES (?, ?, NULL, ?, NULL, ?)
         ON CONFLICT (merchant_key, direction) DO UPDATE SET category_id = NULL, other_account_id = excluded.other_account_id,
           updated_at = excluded.updated_at`,
        [key, it.direction, other.account_id, now]
      );
    }
    if (category && key && tx.kind !== 'transfer') {
      db.runSync(
        `INSERT INTO import_rules (merchant_key, direction, category_id, scope, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (merchant_key, direction) DO UPDATE SET category_id = excluded.category_id, other_account_id = NULL,
           scope = excluded.scope, updated_at = excluded.updated_at`,
        [key, it.direction, category.account_id, tx.scope ?? null, now]
      );
    }
  });
}

/** "Already in my books": link the item to the existing transaction instead of adding it again. */
export function markMatched(db: Db, importId: number, txId: number): void {
  db.runSync(`UPDATE import_items SET status = 'added', transaction_id = ?, raw = NULL WHERE id = ? AND status = 'pending'`, [txId, importId]);
}

export function dismissItems(db: Db, ids: number[]): void {
  inTransaction(db, () => {
    for (const id of ids) db.runSync(`UPDATE import_items SET status = 'dismissed', raw = NULL WHERE id = ? AND status = 'pending'`, [id]);
  });
}

/** What Undo needs to put a handled item back: its id and the bank text it had (cleared once an item is handled). */
export interface HandledItem {
  id: number;
  raw: string | null;
}

/**
 * Undo for Dismiss, "Same" and Add: the items wait in the inbox again, with their bank text.
 * `removeTransactions` (undoing Add) also deletes the transactions that were made from them; leave it off for
 * "Same", where the transaction is the user's own.
 */
export function reopenItems(db: Db, items: HandledItem[], opts: { removeTransactions?: boolean } = {}): void {
  inTransaction(db, () => {
    for (const { id, raw } of items) {
      const it = getImportItem(db, id);
      if (!it || it.status === 'pending') continue;
      if (opts.removeTransactions && it.status === 'added' && it.transaction_id != null) {
        if (getTransaction(db, it.transaction_id)?.status === 'posted') voidTransaction(db, it.transaction_id, 'Import undone');
      }
      db.runSync(`UPDATE import_items SET status = 'pending', transaction_id = NULL, raw = ? WHERE id = ?`, [raw, id]);
    }
  });
}

/** Forget old added/dismissed items. Run on launch. */
export function purgeOldImports(db: Db, today: string): void {
  db.runSync(`DELETE FROM import_items WHERE status <> 'pending' AND substr(created_at, 1, 10) < ?`, [shiftDate(today, -KEEP_DAYS)]);
}
