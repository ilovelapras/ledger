// Read models for the Money Manager screens. Income/expense figures come from posted entries on
// income/expense accounts, so they always agree with the Profit & Loss.

import { toDecimalString } from '../domain/money';
import type { ExpenseScope, TxKind } from '../domain/types';
import { toCsv } from './backup';
import type { Db, Param } from './client';
import { getSettings } from './settings';

export interface DayTotals {
  date: string;
  income: number;
  expense: number;
}

/** Trans. tab filter: everything, or only household / personal expenses. */
export type ScopeFilter = 'all' | ExpenseScope;

/** SQL condition on transactions `t` for a scope filter (with its parameters). */
function scopeWhere(scope: ScopeFilter | undefined): { sql: string; params: Param[] } {
  if (!scope || scope === 'all') return { sql: '', params: [] };
  // Expenses, and refunds against expense categories (their scope is set; other money in has none).
  return { sql: ` AND (t.kind = 'payment' OR t.scope IS NOT NULL) AND COALESCE(t.scope, 'personal') = ?`, params: [scope] };
}

/** Income and expense per day (base currency) for days with activity. */
export function dailyTotals(db: Db, from: string, to: string, scope?: ScopeFilter): DayTotals[] {
  const s = scopeWhere(scope);
  return db.getAllSync<DayTotals>(
    `SELECT t.date AS date,
            SUM(CASE WHEN a.type = 'income' THEN e.credit - e.debit ELSE 0 END) AS income,
            SUM(CASE WHEN a.type = 'expense' THEN e.debit - e.credit ELSE 0 END) AS expense
     FROM entries e
     JOIN transactions t ON t.id = e.transaction_id
     JOIN accounts a ON a.id = e.account_id
     WHERE t.status = 'posted' AND a.type IN ('income','expense') AND t.date BETWEEN ? AND ?${s.sql}
     GROUP BY t.date ORDER BY t.date`,
    [from, to, ...s.params]
  );
}

export function sumTotals(days: DayTotals[], from: string, to: string): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const d of days) {
    if (d.date < from || d.date > to) continue;
    income += d.income;
    expense += d.expense;
  }
  return { income, expense };
}

export interface CategoryTotal {
  id: number;
  name: string;
  icon: string | null;
  amount: number;
}

/**
 * Totals per main category (subcategories rolled up), or per subcategory of `parentId`.
 * Natural sign: positive = spent (expense) / earned (income).
 */
export function categoryTotals(
  db: Db,
  type: 'income' | 'expense',
  from: string,
  to: string,
  parentId?: number,
  scope?: ScopeFilter
): CategoryTotal[] {
  const sign = type === 'expense' ? 'e.debit - e.credit' : 'e.credit - e.debit';
  const params: Param[] = [type, from, to];
  const groupCol = parentId == null ? 'COALESCE(a.parent_id, a.id)' : 'a.id';
  let filter = '';
  if (parentId != null) {
    filter = 'AND (a.parent_id = ? OR a.id = ?)';
    params.push(parentId, parentId);
  }
  const s = scopeWhere(scope);
  filter += s.sql;
  params.push(...s.params);
  return db.getAllSync<CategoryTotal>(
    `SELECT c.id, c.name, c.icon, x.amount FROM (
       SELECT ${groupCol} AS cid, SUM(${sign}) AS amount
       FROM entries e
       JOIN transactions t ON t.id = e.transaction_id
       JOIN accounts a ON a.id = e.account_id
       WHERE a.type = ? AND t.status = 'posted' AND t.date BETWEEN ? AND ? ${filter}
       GROUP BY cid
     ) x JOIN accounts c ON c.id = x.cid
     WHERE x.amount <> 0
     ORDER BY x.amount DESC`,
    params
  );
}

export interface NoteTotal {
  note: string;
  amount: number;
  count: number;
}

/** Money Manager "Note" tab: totals grouped by the note text. */
export function noteTotals(db: Db, type: 'income' | 'expense', from: string, to: string, scope?: ScopeFilter): NoteTotal[] {
  const sign = type === 'expense' ? 'e.debit - e.credit' : 'e.credit - e.debit';
  const s = scopeWhere(scope);
  return db.getAllSync<NoteTotal>(
    `SELECT COALESCE(NULLIF(TRIM(t.description), ''), '(no note)') AS note,
            SUM(${sign}) AS amount, COUNT(DISTINCT t.id) AS count
     FROM entries e
     JOIN transactions t ON t.id = e.transaction_id
     JOIN accounts a ON a.id = e.account_id
     WHERE a.type = ? AND t.status = 'posted' AND t.date BETWEEN ? AND ?${s.sql}
     GROUP BY note HAVING amount <> 0 ORDER BY amount DESC`,
    [type, from, to, ...s.params]
  );
}

export interface NoteSuggestion {
  note: string;
  /** Category it was last saved under (null for transfers). */
  category_id: number | null;
}

/**
 * Notes typed before on the same kind of entry that match what is being typed: those starting with it first,
 * then the most used. Nothing until two letters are typed; the text itself is not suggested back.
 */
export function noteSuggestions(db: Db, kind: 'payment' | 'receipt' | 'transfer', text: string, limit = 4): NoteSuggestion[] {
  const q = text.trim().replace(/[%_]/g, '');
  if (q.length < 2) return [];
  return db.getAllSync<NoteSuggestion>(
    `SELECT t.description AS note,
            (SELECT c.account_id FROM transactions t2
               JOIN entries c ON c.transaction_id = t2.id AND c.line_no = 2
               JOIN accounts ca ON ca.id = c.account_id AND ca.type IN ('income', 'expense')
             WHERE t2.status = 'posted' AND t2.kind = t.kind AND t2.description = t.description COLLATE NOCASE
             ORDER BY t2.date DESC, t2.id DESC LIMIT 1) AS category_id
     FROM transactions t
     WHERE t.status = 'posted' AND t.kind = ? AND t.description LIKE ? AND t.description <> ? COLLATE NOCASE
     GROUP BY t.description COLLATE NOCASE
     ORDER BY (t.description LIKE ?) DESC, COUNT(*) DESC, MAX(t.date) DESC LIMIT ?`,
    [kind, `%${q}%`, text.trim(), `${q}%`, limit]
  );
}

export interface TxRow {
  id: number;
  date: string;
  time: string | null;
  kind: TxKind;
  description: string;
  memo: string | null;
  installment: string | null;
  recurrence_id: number | null;
  scope: ExpenseScope | null;
  /** Account money moved from (expense, transfer) or into (income). */
  account_id: number;
  account_name: string;
  account_currency: string;
  /** Amount in that account's currency. */
  native_amount: number;
  /** Base-currency amount. */
  amount: number;
  /** Category (income/expense) or destination account (transfer). */
  category_id: number | null;
  category_name: string | null;
  category_icon: string | null;
  /** Category's account type: 'expense' on money in = a refund. */
  category_type: string | null;
  /** Amount on the category line (base): less than `amount` when part of a bill was split with people. */
  category_amount: number | null;
  parent_category_name: string | null;
  line_count: number;
  photo_count: number;
  /** 1 when the user starred it (Favourites). */
  starred: number;
}

export interface TxFilter {
  from: string;
  to: string;
  /** Only starred transactions (Favourites). */
  starred?: boolean;
  /** Only transactions posted by a repeat schedule. */
  repeating?: boolean;
  /** Only expenses split with friends (part of the bill went to a People account). */
  split?: boolean;
  /** Only transactions touching this account. */
  accountId?: number;
  /** Only transactions in this category (or its subcategories). */
  categoryId?: number;
  search?: string;
  /** Cap the number of rows (open-ended searches). */
  limit?: number;
  scope?: ScopeFilter;
  /** Include the daily market gain/loss postings of investments (an investment account's own page shows them). */
  includeValuations?: boolean;
}

/** Not a market gain/loss posting (db/investments.ts): those are shown on the Investments screen, not in the lists. */
const NOT_VALUATION = 'NOT EXISTS (SELECT 1 FROM investment_values v WHERE v.transaction_id = t.id)';

// Each list row joins its money line `m` (line 1; a transfer's destination is line 2) and category / other line `c`.
const TX_FROM = `FROM transactions t
     JOIN entries m ON m.transaction_id = t.id AND m.line_no = CASE WHEN t.kind = 'transfer' THEN 2 ELSE 1 END
     JOIN accounts ma ON ma.id = m.account_id
     LEFT JOIN entries c ON c.transaction_id = t.id AND c.line_no = CASE WHEN t.kind = 'transfer' THEN 1 ELSE 2 END
     LEFT JOIN accounts ca ON ca.id = c.account_id
     LEFT JOIN accounts pa ON pa.id = ca.parent_id`;

/** WHERE clause (on TX_FROM) for a list filter. */
function txWhere(f: TxFilter): { sql: string; params: Param[] } {
  const where = [`t.status = 'posted'`, `t.kind <> 'opening'`, 't.date BETWEEN ? AND ?'];
  const params: Param[] = [f.from, f.to];
  if (!f.includeValuations) where.push(NOT_VALUATION);
  if (f.starred) where.push('t.starred = 1');
  if (f.repeating) where.push('t.recurrence_id IS NOT NULL');
  if (f.split) {
    where.push(
      `t.kind = 'payment' AND EXISTS (SELECT 1 FROM entries x JOIN accounts xa ON xa.id = x.account_id
                                      WHERE x.transaction_id = t.id AND xa.grp = 'people' AND x.debit > 0)`
    );
  }
  if (f.accountId != null) {
    where.push('EXISTS (SELECT 1 FROM entries x WHERE x.transaction_id = t.id AND x.account_id = ?)');
    params.push(f.accountId);
  }
  if (f.categoryId != null) {
    where.push(
      `EXISTS (SELECT 1 FROM entries x JOIN accounts xa ON xa.id = x.account_id
               WHERE x.transaction_id = t.id AND (xa.id = ? OR xa.parent_id = ?))`
    );
    params.push(f.categoryId, f.categoryId);
  }
  const s = scopeWhere(f.scope);
  if (s.sql) {
    where.push(s.sql.replace(/^ AND /, ''));
    params.push(...s.params);
  }
  const q = f.search?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, '')}%`;
    where.push(`(t.description LIKE ? OR t.memo LIKE ? OR ma.name LIKE ? OR ca.name LIKE ? OR pa.name LIKE ?)`);
    params.push(like, like, like, like, like);
  }
  return { sql: where.join(' AND '), params };
}

/** Transactions for the Money Manager lists (opening balances, deleted items and market gain/loss postings excluded). */
export function listTxRows(db: Db, f: TxFilter): TxRow[] {
  const w = txWhere(f);
  return db.getAllSync<TxRow>(
    `SELECT t.id, t.date, t.time, t.kind, t.description, t.memo, t.installment, t.recurrence_id, t.scope, t.starred,
            m.account_id, ma.name AS account_name, ma.currency AS account_currency,
            m.fx_amount AS native_amount, m.debit + m.credit AS amount,
            c.account_id AS category_id, ca.name AS category_name, ca.icon AS category_icon, ca.type AS category_type,
            c.debit + c.credit AS category_amount,
            pa.name AS parent_category_name,
            (SELECT COUNT(*) FROM entries y WHERE y.transaction_id = t.id) AS line_count,
            (SELECT COUNT(*) FROM attachments z WHERE z.transaction_id = t.id) AS photo_count
     ${TX_FROM}
     WHERE ${w.sql}
     ORDER BY t.date DESC, COALESCE(t.time, '') DESC, t.id DESC${f.limit ? ' LIMIT ?' : ''}`,
    f.limit ? [...w.params, f.limit] : w.params
  );
}

/** Count, income and spending of everything a filter matches (ignoring `limit`), counted like `rowTotals`:
 *  a search shows at most a few hundred rows, but its totals cover all of them. */
export function txRowTotals(db: Db, f: TxFilter): { count: number; income: number; expense: number } {
  const w = txWhere(f);
  const r = db.getFirstSync<{ count: number; income: number | null; expense: number | null }>(
    `SELECT COUNT(*) AS count,
            SUM(CASE WHEN t.kind = 'receipt' AND COALESCE(ca.type, '') <> 'expense' THEN m.debit + m.credit ELSE 0 END) AS income,
            SUM(CASE WHEN t.kind = 'payment' THEN (CASE WHEN ca.type = 'expense' THEN c.debit + c.credit ELSE m.debit + m.credit END)
                     WHEN t.kind = 'receipt' AND ca.type = 'expense' THEN -(c.debit + c.credit)
                     ELSE 0 END) AS expense
     ${TX_FROM}
     WHERE ${w.sql}`,
    w.params
  );
  return { count: r?.count ?? 0, income: r?.income ?? 0, expense: r?.expense ?? 0 };
}

/** Income and spending of listed rows (search results), counted like the Trans. totals: a refund lowers spending
 *  instead of being income, and a split bill counts only your share. */
export function rowTotals(rows: TxRow[]): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const r of rows) {
    if (r.kind === 'receipt') {
      if (r.category_type === 'expense') expense -= r.category_amount ?? r.amount;
      else income += r.amount;
    } else if (r.kind === 'payment') {
      expense += r.category_type === 'expense' && r.category_amount != null ? r.category_amount : r.amount;
    }
  }
  return { income, expense };
}

const KIND_LABEL: Partial<Record<TxKind, string>> = { payment: 'Expense', receipt: 'Income', transfer: 'Transfer' };

export interface DateRange {
  from: string;
  to: string;
}

/** Transactions the list screens and the export show in a date range (opening balances and deleted items excluded). */
export function countTransactions(db: Db, range: DateRange): number {
  return (
    db.getFirstSync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM transactions t WHERE t.status = 'posted' AND t.kind <> 'opening' AND t.date BETWEEN ? AND ? AND ${NOT_VALUATION}`,
      [range.from, range.to]
    )?.n ?? 0
  );
}

/** "Export to spreadsheet": one row per transaction, like Money Manager's Excel export (oldest first). No range = all time. */
export function transactionsCsv(db: Db, range?: DateRange): string {
  const base = getSettings(db).baseCurrency;
  const span = db.getFirstSync<{ first: string | null; last: string | null }>(
    `SELECT MIN(t.date) AS first, MAX(t.date) AS last FROM transactions t
     WHERE t.status = 'posted' AND t.kind <> 'opening' AND t.date BETWEEN ? AND ? AND ${NOT_VALUATION}`,
    [range?.from ?? '0000-01-01', range?.to ?? '9999-12-31']
  );
  const rows: TxRow[] = [];
  // A year at a time: each query result must stay small on the web build (1 MB per result).
  if (span?.first && span.last) {
    for (let y = Number(span.first.slice(0, 4)); y <= Number(span.last.slice(0, 4)); y++) {
      const from = `${y}-01-01` < span.first ? span.first : `${y}-01-01`;
      const to = `${y}-12-31` > span.last ? span.last : `${y}-12-31`;
      rows.push(...listTxRows(db, { from, to }).reverse());
    }
  }
  return toCsv([
    ['Date', 'Time', 'Type', 'Account', 'Category', 'Subcategory', 'To account', 'Amount', 'Currency', `Amount (${base})`, 'Note', 'Description', 'For'],
    ...rows.map((r) => {
      const transfer = r.kind === 'transfer';
      const sub = !transfer && r.parent_category_name != null;
      return [
        r.date,
        r.time ?? '',
        KIND_LABEL[r.kind] ?? r.kind,
        r.account_name,
        transfer ? '' : sub ? r.parent_category_name : r.category_name,
        sub ? r.category_name : '',
        transfer ? r.category_name : '',
        toDecimalString(Math.abs(r.native_amount), r.account_currency),
        r.account_currency,
        toDecimalString(r.amount, base),
        r.description,
        r.memo ?? '',
        r.kind === 'payment' ? (r.scope === 'household' ? 'Household' : 'Personal') : '',
      ];
    }),
  ]);
}

/** Spending per money account in a period (Summary tab); a bank account's currencies count as one account. */
export function spendingByAccount(db: Db, from: string, to: string, scope?: ScopeFilter): { id: number; name: string; amount: number }[] {
  const s = scopeWhere(scope);
  return db.getAllSync(
    `SELECT COALESCE(h.id, ma.id) AS id, COALESCE(h.name, ma.name) AS name, SUM(m.debit + m.credit) AS amount
     FROM transactions t
     JOIN entries m ON m.transaction_id = t.id AND m.line_no = 1
     JOIN accounts ma ON ma.id = m.account_id
     LEFT JOIN accounts h ON h.id = ma.parent_id AND h.is_placeholder = 1 AND h.type IN ('asset', 'liability')
     WHERE t.status = 'posted' AND t.kind = 'payment' AND t.date BETWEEN ? AND ?${s.sql}
     GROUP BY COALESCE(h.id, ma.id) ORDER BY amount DESC`,
    [from, to, ...s.params]
  );
}

/** The category column of a transaction row: its main category, or Transfer / Adjustment. */
export function categoryLabel(r: Pick<TxRow, 'kind' | 'category_name' | 'parent_category_name'>): string {
  if (r.kind === 'transfer') return 'Transfer';
  if (r.kind === 'reversal' || r.kind === 'journal') return 'Adjustment';
  return r.parent_category_name ?? r.category_name ?? '—';
}
