// Money Manager "Accounts": cash, bank, cards, loans… (asset/liability accounts with a group).
// Bank accounts (Personal Account, Joint Account, Savings) sit under a bank and can hold several currencies:
// the account is a header row (is_placeholder = 1) and each currency a postable row under it (see db/banks.ts).

import { buildOpeningBalance } from '../domain/posting';
import { investmentBrand } from '../domain/banks';
import { formatMoney } from '../domain/money';
import { nativeBalanceOf, type TotalsMap } from '../domain/reports';
import { cardStatus, lastStatementClose, type CardStatus } from '../domain/card';
import type { Account } from '../domain/types';
import { inTransaction, LedgerError, nowStamp, type Db } from './client';
import { getAccount, requireAccountByCode } from './accounts';
import { writeAudit } from './audit';
import { getBank, listBanks } from './banks';
import { nextFreeCode } from './categories';
import { accountTotals } from './reports';
import { ACCOUNT_GROUPS, BANK_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS, type AccountGroup } from '../domain/accountGroups';
import { isSystemAccount, SYSTEM_CODES } from './seed';
import { getSettings } from './settings';
import { createTransaction, getTransaction, updateTransaction, voidTransaction } from './transactions';

/** Initial balances are dated at the start of time so they apply before any transaction. */
export const INITIAL_BALANCE_DATE = '1970-01-01';
const INITIAL_BALANCE_DESC = 'Initial balance';

/** A money account with its bank's logo key (bank accounts only). */
export type MoneyAccount = Account & { bank_logo: string | null };

export const isBankGroup = (grp: string | null | undefined) => BANK_GROUPS.includes(grp ?? '');

const groupOrder = (g: string | null) => {
  const i = ACCOUNT_GROUPS.findIndex((x) => x.key === g);
  return i < 0 ? ACCOUNT_GROUPS.length : i;
};

/** Accounts that can be posted to: cash, cards, loans… and each currency of a bank account. */
export function listMoneyAccounts(db: Db, includeHidden = false): MoneyAccount[] {
  const rows = db
    .getAllSync<MoneyAccount>(
      `SELECT a.*, b.logo AS bank_logo FROM accounts a LEFT JOIN banks b ON b.id = a.bank_id
       WHERE a.type IN ('asset','liability') AND a.is_placeholder = 0
       ${includeHidden ? '' : 'AND a.is_active = 1'} ORDER BY a.sort_order, a.code`,
      []
    )
    .filter((a) => !isSystemAccount(a));
  return rows.sort((a, b) => groupOrder(a.grp) - groupOrder(b.grp));
}

/** Bank accounts as the user sees them: the header rows, each holding one or more currencies. */
export function listBankAccounts(db: Db, includeHidden = false): MoneyAccount[] {
  return db.getAllSync<MoneyAccount>(
    `SELECT a.*, b.logo AS bank_logo FROM accounts a LEFT JOIN banks b ON b.id = a.bank_id
     WHERE a.is_placeholder = 1 AND a.grp IN (${BANK_GROUPS.map(() => '?').join(', ')})
     ${includeHidden ? '' : 'AND a.is_active = 1'} ORDER BY a.sort_order, a.id`,
    [...BANK_GROUPS]
  );
}

/** The currency rows of a bank account, in the order they were added. */
export function listCurrencyRows(db: Db, headerId: number, includeHidden = false): Account[] {
  return db.getAllSync<Account>(
    `SELECT * FROM accounts WHERE parent_id = ? AND is_placeholder = 0 ${includeHidden ? '' : 'AND is_active = 1'} ORDER BY id`,
    [headerId]
  );
}

/**
 * The row a transaction posts to. A bank account posts to its row in `currency`, else its main currency;
 * any other account posts to itself.
 */
export function postingAccount(db: Db, id: number, currency?: string): Account | null {
  const a = getAccount(db, id);
  if (!a || !a.is_placeholder || !isBankGroup(a.grp)) return a;
  const rows = listCurrencyRows(db, a.id);
  return rows.find((r) => r.currency === currency) ?? rows.find((r) => r.currency === a.currency) ?? rows[0] ?? null;
}

/**
 * The account an entry posts to when `picked` is chosen in an account picker. A debit card is only a way to
 * spend from its bank account, so it resolves to that account's row in the card's currency (else its main one).
 */
export function pickedAccountId(db: Db, picked: Pick<Account, 'id' | 'grp' | 'payment_account_id' | 'currency'>): number {
  const bank = groupInfo(picked.grp).mirrorsBank && picked.payment_account_id != null ? postingAccount(db, picked.payment_account_id, picked.currency) : null;
  return (bank ?? picked).id;
}

export interface CurrencyInput {
  currency: string;
  /** Initial balance in this currency (natural sign). */
  initial: number;
  rate?: string;
}

export interface MoneyAccountInput {
  name: string;
  grp: AccountGroup;
  currency: string;
  icon?: string | null;
  notes?: string | null;
  includeInTotals: boolean;
  statementDay?: number | null;
  paymentDay?: number | null;
  paymentAccountId?: number | null;
  /** Investments only. */
  maturityDate?: string | null;
  /** Bank accounts only. */
  bankId?: number | null;
  /** Investments only: platform key from SG_INVESTMENTS. */
  brand?: string | null;
}

function checkInput(db: Db, input: MoneyAccountInput): void {
  if (!input.name.trim()) throw new LedgerError('Enter a name.');
  if (!/^[A-Z]{3}$/.test(input.currency)) throw new LedgerError('Choose a currency.');
  for (const d of [input.statementDay, input.paymentDay]) {
    if (d != null && !(Number.isInteger(d) && d >= 1 && d <= 31)) throw new LedgerError('Days must be between 1 and 31.');
  }
  if (isBankGroup(input.grp) && (input.bankId == null || !getBank(db, input.bankId))) throw new LedgerError('Choose the bank.');
  if (BANK_LINKED_GROUPS.includes(input.grp)) {
    const bank = input.paymentAccountId != null ? getAccount(db, input.paymentAccountId) : null;
    if (!bank || !isBankGroup(bank.grp))
      throw new LedgerError(`Choose the bank account this ${input.grp === 'loan' ? 'loan is with' : 'card belongs to'}.`);
  }
  if (OPTIONAL_BANK_GROUPS.includes(input.grp) && input.paymentAccountId != null) {
    const bank = getAccount(db, input.paymentAccountId);
    if (!bank || !isBankGroup(bank.grp)) throw new LedgerError('Choose a bank account (Personal Account, Joint Account or Savings).');
  }
  if (input.maturityDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.maturityDate)) throw new LedgerError('Enter a valid maturity date.');
  if (input.brand && !investmentBrand(input.brand)) throw new LedgerError('Unknown investment platform.');
}

/** Which optional fields a group keeps: anything else is cleared, so switching groups leaves no stale data. */
function groupFields(input: MoneyAccountInput) {
  const isCard = groupInfo(input.grp).hasStatement;
  const banked = BANK_LINKED_GROUPS.includes(input.grp) || OPTIONAL_BANK_GROUPS.includes(input.grp);
  const investment = groupInfo(input.grp).hasMaturity;
  return {
    statementDay: isCard ? input.statementDay ?? null : null,
    paymentDay: isCard ? input.paymentDay ?? null : null,
    paymentAccountId: banked ? input.paymentAccountId ?? null : null,
    maturityDate: investment ? input.maturityDate || null : null,
    bankId: isBankGroup(input.grp) ? input.bankId ?? null : null,
    brand: investment ? input.brand || null : null,
  };
}

/** Cards, loans and investments link to a bank account as a whole: one of its currency rows stands for the account. */
function linkTarget(db: Db, id: number | null | undefined): number | null {
  if (id == null) return null;
  const a = getAccount(db, id);
  return a && !a.is_placeholder && a.parent_id != null && isBankGroup(a.grp) ? a.parent_id : id;
}

function insertAccount(db: Db, input: MoneyAccountInput, extra: { placeholder: boolean; parentId: number | null; icon: string | null }): number {
  const g = groupInfo(input.grp);
  const f = groupFields(input);
  const maxOrder = db.getFirstSync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM accounts', [])?.m ?? 0;
  const id = db.runSync(
    `INSERT INTO accounts (code, name, type, subtype, parent_id, currency, is_placeholder, icon, grp, sort_order, notes,
       include_in_totals, statement_day, payment_day, payment_account_id, maturity_date, bank_id, brand, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      nextFreeCode(db, g.type),
      input.name.trim(),
      g.type,
      g.subtype,
      extra.parentId,
      input.currency,
      extra.placeholder ? 1 : 0,
      extra.icon,
      g.key,
      maxOrder + 1,
      input.notes?.trim() || null,
      input.includeInTotals ? 1 : 0,
      f.statementDay,
      f.paymentDay,
      f.paymentAccountId,
      f.maturityDate,
      f.bankId,
      f.brand,
      nowStamp(),
    ]
  ).lastInsertRowId;
  writeAudit(db, 'create', 'account', id, null, getAccount(db, id));
  return id;
}

/**
 * Create an account. A bank account starts with one currency (`input.currency`); `setAccountCurrencies` adds more.
 * Returns the id the user sees (for a bank account, its header row).
 */
export function createMoneyAccount(db: Db, input: MoneyAccountInput): number {
  input = { ...input, paymentAccountId: linkTarget(db, input.paymentAccountId) };
  checkInput(db, input);
  const bank = isBankGroup(input.grp);
  let id = 0;
  inTransaction(db, () => {
    id = insertAccount(db, input, { placeholder: bank, parentId: null, icon: bank ? null : input.icon ?? groupInfo(input.grp).icon });
    if (bank) insertAccount(db, input, { placeholder: false, parentId: id, icon: null });
  });
  return id;
}

function hasEntries(db: Db, id: number): boolean {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM entries WHERE account_id = ?', [id])!.n > 0;
}

/** The account and, for a bank account, its currency rows. */
function familyIds(db: Db, id: number): number[] {
  return [id, ...db.getAllSync<{ id: number }>('SELECT id FROM accounts WHERE parent_id = ? AND is_placeholder = 0', [id]).map((r) => r.id)];
}

export function updateMoneyAccount(db: Db, id: number, input: MoneyAccountInput): void {
  const before = getAccount(db, id);
  if (!before) throw new LedgerError('Account not found.');
  input = { ...input, paymentAccountId: linkTarget(db, input.paymentAccountId) };
  checkInput(db, input);
  const g = groupInfo(input.grp);
  const bank = isBankGroup(before.grp) && !!before.is_placeholder;
  if (bank !== isBankGroup(input.grp))
    throw new LedgerError(
      bank
        ? 'A bank account can only move to another bank group (Personal Account, Joint Account or Savings).'
        : 'Only a new account can be a bank account: add one under its bank instead.'
    );
  const used = familyIds(db, id).some((x) => hasEntries(db, x));
  if (used && g.type !== before.type)
    throw new LedgerError(`This account has transactions, so it can't move between money you have and money you owe.`);
  if (!bank && used && input.currency !== before.currency) throw new LedgerError("Currency can't change once the account has transactions.");
  const f = groupFields(input);
  inTransaction(db, () => {
    db.runSync(
      `UPDATE accounts SET name = ?, type = ?, subtype = ?, currency = ?, icon = ?, grp = ?, notes = ?, include_in_totals = ?,
         statement_day = ?, payment_day = ?, payment_account_id = ?, maturity_date = ?, bank_id = ?, brand = ? WHERE id = ?`,
      [
        input.name.trim(),
        g.type,
        g.subtype,
        bank ? before.currency : input.currency,
        bank ? null : input.icon ?? before.icon ?? g.icon,
        g.key,
        input.notes?.trim() || null,
        input.includeInTotals ? 1 : 0,
        f.statementDay,
        f.paymentDay,
        f.paymentAccountId,
        f.maturityDate,
        f.bankId,
        f.brand,
        id,
      ]
    );
    if (bank) {
      // Currency rows share the account's name, group, bank and totals setting.
      db.runSync(
        `UPDATE accounts SET name = ?, type = ?, subtype = ?, grp = ?, include_in_totals = ?, bank_id = ? WHERE parent_id = ? AND is_placeholder = 0`,
        [input.name.trim(), g.type, g.subtype, g.key, input.includeInTotals ? 1 : 0, f.bankId, id]
      );
    }
    writeAudit(db, 'update', 'account', id, before, getAccount(db, id));
  });
}

/**
 * Make a bank account hold exactly `currencies` (the first is its main one), with their initial balances.
 * A currency taken away is deleted if never used, hidden if it has history, and refused while it still holds money.
 */
export function setAccountCurrencies(db: Db, headerId: number, currencies: CurrencyInput[], today: string): void {
  const header = getAccount(db, headerId);
  if (!header || !header.is_placeholder || !isBankGroup(header.grp)) throw new LedgerError('Not a bank account.');
  if (currencies.length === 0) throw new LedgerError('Add at least one currency.');
  const codes = currencies.map((c) => c.currency);
  if (new Set(codes).size !== codes.length) throw new LedgerError('Each currency can only be added once.');
  if (codes.some((c) => !/^[A-Z]{3}$/.test(c))) throw new LedgerError('Choose a currency.');
  const existing = listCurrencyRows(db, headerId, true);
  inTransaction(db, () => {
    for (const row of existing.filter((r) => !codes.includes(r.currency))) {
      if (!isAccountUsed(db, row.id)) {
        deleteUnused(db, row);
        continue;
      }
      const left = nativeBalanceOf(row, accountTotals(db, { to: today, accountId: row.id }));
      if (left !== 0)
        throw new LedgerError(`${row.currency} still holds ${formatMoney(left, row.currency)}. Move it to another account before removing the currency.`);
      db.runSync('UPDATE accounts SET is_active = 0 WHERE id = ?', [row.id]);
    }
    for (const c of currencies) {
      let row = existing.find((r) => r.currency === c.currency);
      if (row) {
        if (!row.is_active) db.runSync('UPDATE accounts SET is_active = 1 WHERE id = ?', [row.id]);
      } else {
        const input: MoneyAccountInput = {
          name: header.name,
          grp: header.grp as AccountGroup,
          currency: c.currency,
          notes: null,
          includeInTotals: !!header.include_in_totals,
          bankId: header.bank_id,
        };
        row = getAccount(db, insertAccount(db, input, { placeholder: false, parentId: headerId, icon: null }))!;
      }
      setInitialBalance(db, row.id, c.initial, c.rate);
    }
    db.runSync('UPDATE accounts SET currency = ? WHERE id = ?', [codes[0], headerId]);
  });
}

/** Has real activity? An account whose only entry is its initial balance counts as unused (and can be deleted). */
export function isAccountUsed(db: Db, id: number): boolean {
  return familyIds(db, id).some(
    (x) =>
      db.getFirstSync<{ n: number }>(
        `SELECT COUNT(*) AS n FROM entries e JOIN transactions t ON t.id = e.transaction_id
         WHERE e.account_id = ? AND NOT (t.kind = 'opening' AND t.description = ?)`,
        [x, INITIAL_BALANCE_DESC]
      )!.n > 0
  );
}

function deleteUnused(db: Db, a: Account): void {
  const opening = db.getAllSync<{ id: number }>(
    `SELECT DISTINCT t.id FROM transactions t JOIN entries e ON e.transaction_id = t.id
     WHERE e.account_id = ? AND t.kind = 'opening' AND t.description = ?`,
    [a.id, INITIAL_BALANCE_DESC]
  );
  for (const t of opening) db.runSync('DELETE FROM transactions WHERE id = ?', [t.id]);
  // Values typed in that never changed the books (no posting) don't make the account used.
  db.runSync('DELETE FROM investment_values WHERE account_id = ?', [a.id]);
  db.runSync('UPDATE accounts SET payment_account_id = NULL WHERE payment_account_id = ?', [a.id]);
  db.runSync('DELETE FROM accounts WHERE id = ?', [a.id]);
  writeAudit(db, 'delete', 'account', a.id, a, null);
}

/**
 * What is still in an account (or owed on it), counting every posted entry: for a bank account, its first currency
 * with money left. Null at zero. An account is only hidden once this is null.
 */
export function balanceLeft(db: Db, id: number): { amount: number; currency: string } | null {
  for (const x of familyIds(db, id)) {
    const a = getAccount(db, x);
    if (!a || a.is_placeholder) continue;
    const amount = nativeBalanceOf(a, accountTotals(db, { accountId: x }));
    if (amount !== 0) return { amount, currency: a.currency };
  }
  return null;
}

/** Why an account can't be hidden yet (it still has a balance), or null. */
export function hideBlocker(db: Db, id: number): string | null {
  const left = balanceLeft(db, id);
  if (!left) return null;
  const name = getAccount(db, id)?.name ?? 'This account';
  return `"${name}" still has a balance of ${formatMoney(left.amount, left.currency, { parens: false })}. Bring it to zero first (move or settle it), then hide it.`;
}

/**
 * Hide (keeps history) or delete (only if never used). A bank account goes with all its currencies.
 * A used account is only hidden at zero, so hiding never takes money out of today's net worth.
 */
export function removeMoneyAccount(db: Db, id: number): 'deleted' | 'hidden' {
  const a = getAccount(db, id);
  if (!a) return 'deleted';
  const ids = familyIds(db, id);
  if (isAccountUsed(db, id)) {
    const blocker = hideBlocker(db, id);
    if (blocker) throw new LedgerError(blocker);
    db.runSync(`UPDATE accounts SET is_active = 0 WHERE id IN (${ids.map(() => '?').join(', ')})`, ids);
    return 'hidden';
  }
  inTransaction(db, () => {
    for (const x of ids.slice(1)) deleteUnused(db, getAccount(db, x)!);
    deleteUnused(db, a);
  });
  return 'deleted';
}

/** Current initial balance (natural sign, account currency). */
export function getInitialBalance(db: Db, accountId: number): { amount: number; rate: string | null } {
  const a = getAccount(db, accountId);
  if (!a) return { amount: 0, rate: null };
  const row = db.getFirstSync<{ v: number | null; rate: string | null }>(
    `SELECT SUM(CASE WHEN e.debit > 0 THEN e.fx_amount ELSE -e.fx_amount END) AS v,
            (SELECT e2.fx_rate FROM entries e2 JOIN transactions t2 ON t2.id = e2.transaction_id
             WHERE e2.account_id = ? AND t2.kind = 'opening' AND t2.status = 'posted' ORDER BY e2.id DESC LIMIT 1) AS rate
     FROM entries e JOIN transactions t ON t.id = e.transaction_id
     WHERE e.account_id = ? AND t.kind = 'opening' AND t.status = 'posted'`,
    [accountId, accountId]
  );
  const sign = a.type === 'asset' ? 1 : -1;
  return { amount: sign * (row?.v ?? 0), rate: row?.rate ?? null };
}

/**
 * Set the starting balance (what the account held / owed before the first transaction).
 * Posted against Opening Balance Equity, so it never shows up as income or expense.
 */
export function setInitialBalance(db: Db, accountId: number, amount: number, rate?: string): void {
  const a = getAccount(db, accountId);
  if (!a) throw new LedgerError('Account not found.');
  const base = getSettings(db).baseCurrency;
  const existing = db.getFirstSync<{ id: number }>(
    `SELECT t.id FROM transactions t JOIN entries e ON e.transaction_id = t.id
     WHERE e.account_id = ? AND t.kind = 'opening' AND t.status = 'posted' AND t.description = ? LIMIT 1`,
    [accountId, INITIAL_BALANCE_DESC]
  );
  const current = getInitialBalance(db, accountId).amount;
  const dedicated = existing
    ? (() => {
        const tx = getTransaction(db, existing.id)!;
        const line = tx.entries.find((e) => e.account_id === accountId)!;
        return (a.type === 'asset') === line.debit > 0 ? line.fx_amount : -line.fx_amount;
      })()
    : 0;
  const target = amount - (current - dedicated); // other opening entries (e.g. older opening screen) stay as they are
  if (existing && target === 0) {
    voidTransaction(db, existing.id, 'Initial balance cleared');
    return;
  }
  if (target === 0) return;
  if (a.currency !== base && !rate) throw new LedgerError(`Enter the ${a.currency} → ${base} rate for the initial balance.`);
  const entries = buildOpeningBalance({
    baseCurrency: base,
    account: a,
    amount: target,
    rate,
    openingEquity: requireAccountByCode(db, SYSTEM_CODES.openingEquity),
  });
  const input = { date: INITIAL_BALANCE_DATE, kind: 'opening' as const, description: INITIAL_BALANCE_DESC, entries };
  if (existing) updateTransaction(db, existing.id, input);
  else createTransaction(db, input);
}

export interface MoneyAccountBalance {
  account: MoneyAccount;
  /** Natural sign in the account's currency: positive = you have it (assets) / you owe it (liabilities). */
  native: number;
  /** Same in base currency. */
  base: number;
  /** Debit cards mirror their bank account: the bank account's id, otherwise null. */
  mirrorOf: number | null;
}

export function moneyAccountBalances(db: Db, asOf: string, includeHidden = false): MoneyAccountBalance[] {
  return balancesFrom(listMoneyAccounts(db, true), listBankAccounts(db, true), accountTotals(db, { to: asOf }), includeHidden);
}

/**
 * The balances from accounts and totals already read (`listMoneyAccounts(db, true)`, `listBankAccounts(db, true)`),
 * so several dates can share one read (db/netWorth.ts).
 */
export function balancesFrom(accounts: MoneyAccount[], bankAccounts: MoneyAccount[], totals: TotalsMap, includeHidden: boolean): MoneyAccountBalance[] {
  const own = accounts.map((account): MoneyAccountBalance => {
    const t = totals.get(account.id);
    const debitMinusCredit = t ? t.debit - t.credit : 0;
    return {
      account,
      native: nativeBalanceOf(account, totals),
      base: account.type === 'asset' ? debitMinusCredit : -debitMinusCredit,
      mirrorOf: null,
    };
  });
  const headers = new Map(bankAccounts.map((h) => [h.id, h]));
  return own
    .filter((b) => includeHidden || b.account.is_active)
    .map((b) => {
      const bankId = b.account.payment_account_id;
      if (!groupInfo(b.account.grp).mirrorsBank || bankId == null) return b;
      // The card's currency at its bank account, else the account's main currency.
      const rows = own.filter((x) => x.account.parent_id === bankId && x.account.is_active);
      const bank =
        rows.find((x) => x.account.currency === b.account.currency) ??
        rows.find((x) => x.account.currency === headers.get(bankId)?.currency) ??
        rows[0] ??
        own.find((x) => x.account.id === bankId);
      return bank ? { ...b, native: bank.native, base: bank.base, mirrorOf: bankId } : b;
    });
}

/** One heading of the account picker with the accounts under it. */
export interface AccountPickSection {
  key: string;
  title: string;
  /** Set for a bank's section (null: a bank without a logo); undefined for the other groups. */
  logo?: string | null;
  rows: MoneyAccountBalance[];
}

/**
 * The accounts an entry can use, grouped as on the Accounts tab: cash first, then each bank with its accounts
 * (one row per currency) followed by the cards and loans that belong to them, then the remaining groups.
 */
export function accountPickSections(db: Db, asOf: string): AccountPickSection[] {
  const balances = moneyAccountBalances(db, asOf);
  const headers = new Map(listBankAccounts(db).map((h) => [h.id, h]));
  const sections = new Map<string, AccountPickSection>();
  const add = (key: string, title: string, logo: string | null | undefined, b: MoneyAccountBalance) => {
    const s = sections.get(key) ?? { key, title, logo, rows: [] };
    s.rows.push(b);
    sections.set(key, s);
  };
  const banks = new Map(listBanks(db).map((b) => [b.id, b]));
  const bankOf = (headerId: number | null) => {
    const h = headerId != null ? headers.get(headerId) : undefined;
    return h?.bank_id != null ? banks.get(h.bank_id) : undefined;
  };
  for (const b of balances) {
    const grp = b.account.grp ?? '';
    const bank = isBankGroup(grp) ? bankOf(b.account.parent_id) : BANK_LINKED_GROUPS.includes(grp) ? bankOf(b.account.payment_account_id) : undefined;
    if (bank) add(`bank-${bank.id}`, bank.name, bank.logo, b);
    else add(`grp-${groupInfo(grp).key}`, groupInfo(grp).label, undefined, b);
  }
  const order = (s: AccountPickSection) => (s.key === 'grp-cash' ? 0 : s.key.startsWith('bank-') ? 1 : 2);
  const list = [...sections.values()].sort((x, y) => order(x) - order(y));
  // Within a bank: its accounts first, then cards and loans.
  for (const s of list) if (s.key.startsWith('bank-')) s.rows.sort((x, y) => Number(!isBankGroup(x.account.grp)) - Number(!isBankGroup(y.account.grp)));
  return list;
}

/** Statement position of a credit card (amounts in the card's currency). */
export function getCardStatus(db: Db, accountId: number, today: string): CardStatus | null {
  const a = getAccount(db, accountId);
  if (!a || !groupInfo(a.grp).hasStatement || !a.statement_day) return null;
  const close = lastStatementClose(today, a.statement_day);
  const owed = (to: string) => nativeBalanceOf(a, accountTotals(db, { to, accountId }));
  const paid =
    db.getFirstSync<{ v: number | null }>(
      `SELECT SUM(e.fx_amount) AS v FROM entries e JOIN transactions t ON t.id = e.transaction_id
       WHERE e.account_id = ? AND e.debit > 0 AND t.status = 'posted' AND t.date > ? AND t.date <= ?`,
      [accountId, close, today]
    )?.v ?? 0;
  return cardStatus(today, a.statement_day, a.payment_day, owed(close), paid, owed(today));
}
