// Investments: what each investment account is worth on a day (typed in by the user, or fetched from a broker),
// and the market gain or loss that follows. Market results post to the hidden equity account "Investment gains",
// never to an income or expense category, so they stay out of Stats and the Trans. totals; net worth still moves
// with them because the investment account's balance does.
//
// One posting per account per day: fetching again the same day updates that day's posting instead of adding one.

import { buildRevaluation } from '../domain/posting';
import { toBase } from '../domain/money';
import { nativeBalanceOf } from '../domain/reports';
import type { Account } from '../domain/types';
import { inTransaction, LedgerError, nowStamp, type Db } from './client';
import { getAccount, requireAccountByCode } from './accounts';
import { getInitialBalance, setInitialBalance } from './moneyAccounts';
import { accountTotals, bookRate } from './reports';
import { addInvestmentGainsAccount } from './schema';
import { SYSTEM_CODES } from './seed';
import { getSettings } from './settings';
import { createTransaction, getTransaction, updateTransaction, voidTransaction } from './transactions';

/** Where a value came from: typed in, or the broker that reported it. */
export type ValuationSource = 'manual' | 'moomoo' | 'longbridge' | 'ibkr';

export interface InvestmentValue {
  account_id: number;
  date: string;
  /** Account currency, minor units. */
  value: number;
  source: ValuationSource;
  transaction_id: number | null;
  fetched_at: string;
}

/** The equity account market results post to (created if an old backup or chart lacks it). */
export function investmentGainsAccount(db: Db): Account {
  addInvestmentGainsAccount(db);
  return requireAccountByCode(db, SYSTEM_CODES.investmentGains);
}

/** Any investment account (visible or hidden)? The with/without-investments switch only shows when there is one. */
export function hasInvestmentAccounts(db: Db): boolean {
  return !!db.getFirstSync(`SELECT 1 FROM accounts WHERE grp = 'investments' AND is_placeholder = 0 LIMIT 1`, []);
}

/** The latest value recorded for an account, or null if none yet. */
export function latestValue(db: Db, accountId: number): InvestmentValue | null {
  return db.getFirstSync<InvestmentValue>(`SELECT * FROM investment_values WHERE account_id = ? ORDER BY date DESC LIMIT 1`, [accountId]);
}

function valueOn(db: Db, accountId: number, date: string): InvestmentValue | null {
  return db.getFirstSync<InvestmentValue>(`SELECT * FROM investment_values WHERE account_id = ? AND date = ?`, [accountId, date]);
}

/** Signed amount (account currency, + = more value) a posted transaction put on the account; 0 if it is void or gone. */
function postedOnAccount(db: Db, txId: number | null, account: Account): number {
  if (txId == null) return 0;
  const tx = getTransaction(db, txId);
  if (!tx || tx.status !== 'posted') return 0;
  return tx.entries.filter((e) => e.account_id === account.id).reduce((s, e) => s + (e.debit > 0 ? e.fx_amount : -e.fx_amount), 0);
}

function investmentAccount(db: Db, accountId: number): Account {
  const a = getAccount(db, accountId);
  if (!a || a.is_placeholder || a.type !== 'asset') throw new LedgerError('Account not found.');
  if (a.grp !== 'investments') throw new LedgerError(`"${a.name}" is not an investment account.`);
  if (!a.is_active) throw new LedgerError(`"${a.name}" is hidden.`);
  return a;
}

/** Rate for a foreign-currency investment: its book rate, else the last rate it was posted at. */
function rateFor(db: Db, a: Account, date: string): string | undefined {
  if (a.currency === getSettings(db).baseCurrency) return undefined;
  const rate =
    bookRate(db, a.id, date) ??
    db.getFirstSync<{ r: string }>(
      `SELECT e.fx_rate AS r FROM entries e JOIN transactions t ON t.id = e.transaction_id
       WHERE e.account_id = ? AND t.status = 'posted' ORDER BY t.date DESC, e.id DESC LIMIT 1`,
      [a.id]
    )?.r;
  if (!rate) throw new LedgerError(`Record a transfer into "${a.name}" first, so the app knows its ${a.currency} rate.`);
  return rate;
}

export interface ValuationInput {
  accountId: number;
  date: string;
  /** What the investment is worth that day, in its currency (minor units). */
  value: number;
  /** Money moved in (+) or out (−) at the broker that isn't recorded in the books yet: not a gain or loss. */
  unrecorded?: number;
}

export interface ValuationPreview {
  /** The books' balance that day, before that day's own market posting. */
  book: number;
  /** The market gain (+) or loss (−) the value means. */
  change: number;
  /** No value was recorded for this account before: the difference may be from the past, not today's market. */
  first: boolean;
}

/** What recording a value would do, for the confirmation shown before saving it. */
export function previewValuation(db: Db, input: ValuationInput): ValuationPreview {
  const a = investmentAccount(db, input.accountId);
  if (!Number.isSafeInteger(input.value)) throw new LedgerError('Enter the value.');
  const latest = latestValue(db, a.id);
  if (latest && latest.date > input.date) throw new LedgerError('A value for a later date is already recorded for this account.');
  const sameDay = valueOn(db, a.id, input.date);
  const book = nativeBalanceOf(a, accountTotals(db, { to: input.date, accountId: a.id })) - postedOnAccount(db, sameDay?.transaction_id ?? null, a);
  return { book, change: input.value - book - (input.unrecorded ?? 0), first: latest == null };
}

export interface RecordValuationInput extends ValuationInput {
  source: ValuationSource;
  /**
   * For the first value only: 'gain' books the whole difference as a market result (the default); 'opening' treats
   * it as a correction of the starting balance instead (the books were behind before the app tracked the value).
   */
  firstAs?: 'gain' | 'opening';
}

/**
 * Record what an investment is worth on a day. The difference from the books, less money moved that isn't recorded
 * yet, is that day's market gain or loss: posted against Investment gains, one posting per account per day.
 * Returns the change booked (account currency) and the posting, if any.
 */
export function recordValuation(db: Db, input: RecordValuationInput): { change: number; transactionId: number | null } {
  const a = investmentAccount(db, input.accountId);
  const preview = previewValuation(db, input);
  const sameDay = valueOn(db, a.id, input.date);
  let txId = sameDay?.transaction_id ?? null;
  if (txId != null && getTransaction(db, txId)?.status !== 'posted') txId = null;
  inTransaction(db, () => {
    const base = getSettings(db).baseCurrency;
    const change = preview.change;
    if (preview.first && input.firstAs === 'opening') {
      if (change !== 0) setInitialBalance(db, a.id, getInitialBalance(db, a.id).amount + change, rateFor(db, a, input.date));
    } else {
      const rate = change === 0 ? undefined : rateFor(db, a, input.date);
      const tooSmall = change === 0 || toBase(change, a.currency, rate ?? '1', base) === 0;
      if (tooSmall) {
        if (txId != null) voidTransaction(db, txId, 'Market value unchanged');
        txId = null;
      } else {
        const tx = {
          date: input.date,
          kind: 'journal' as const,
          description: change > 0 ? 'Investment gain' : 'Investment loss',
          entries: buildRevaluation({ baseCurrency: base, account: a, amount: change, rate, gains: investmentGainsAccount(db) }),
        };
        if (txId != null) updateTransaction(db, txId, tx);
        else txId = createTransaction(db, tx);
      }
    }
    db.runSync(
      `INSERT INTO investment_values (account_id, date, value, source, transaction_id, fetched_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, date) DO UPDATE SET value = excluded.value, source = excluded.source,
         transaction_id = excluded.transaction_id, fetched_at = excluded.fetched_at`,
      [a.id, input.date, input.value, input.source, txId, nowStamp()]
    );
  });
  return { change: preview.first && input.firstAs === 'opening' ? 0 : preview.change, transactionId: txId };
}

/** One account's market result on one day. */
export interface InvestmentDay {
  date: string;
  account_id: number;
  /** Main currency: + gain, − loss. */
  base: number;
  /** Account currency. */
  native: number;
}

/** Market results per account per day in [from, to] (deleted postings left out), oldest first. */
export function investmentDays(db: Db, from: string, to: string): InvestmentDay[] {
  return db.getAllSync<InvestmentDay>(
    `SELECT v.date AS date, v.account_id AS account_id,
            SUM(e.debit - e.credit) AS base,
            SUM(CASE WHEN e.debit > 0 THEN e.fx_amount ELSE -e.fx_amount END) AS native
     FROM investment_values v
     JOIN transactions t ON t.id = v.transaction_id AND t.status = 'posted'
     JOIN entries e ON e.transaction_id = t.id AND e.account_id = v.account_id
     WHERE v.date BETWEEN ? AND ?
     GROUP BY v.date, v.account_id
     ORDER BY v.date, v.account_id`,
    [from, to]
  );
}

/** Market result per day across all investments (main currency), for the Trans. tab's daily line. */
export function investmentTotalsByDay(db: Db, from: string, to: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of investmentDays(db, from, to)) out.set(d.date, (out.get(d.date) ?? 0) + d.base);
  return out;
}
