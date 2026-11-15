// The Accounts tab as data: totals, banks with their accounts, the groups below them, and what is listed under each
// bank account. Pure (no database access), so the rules are tested in db/__tests__/accountsView.test.ts.

import type { Bank } from './banks';
import { isBankGroup, type MoneyAccount, type MoneyAccountBalance } from './moneyAccounts';
import { ACCOUNT_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS, type AccountGroupInfo } from '../domain/accountGroups';

/** A bank account with its currencies (each a balance row). */
export interface BankAccountView {
  header: MoneyAccount;
  rows: MoneyAccountBalance[];
  /** Sum of the currencies in the main currency. */
  base: number;
}

export interface AccountsView {
  /** Assets and liabilities in the main currency, from accounts included in totals. Liabilities keep their sign. */
  assets: number;
  liabilities: number;
  /** Cards, loans and bank-linked investments, by the bank account they are listed under. */
  linked: Map<number, MoneyAccountBalance[]>;
  banks: { bank: Bank; accounts: BankAccountView[]; base: number }[];
  groups: { group: AccountGroupInfo; items: MoneyAccountBalance[] }[];
  /** Groups with nothing in them yet, offered at the bottom (bank groups, cards and loans are added under a bank). */
  empty: AccountGroupInfo[];
}

/** Which accounts count in the totals. `investments: false` leaves investments out (they are still listed). */
export interface TotalsOptions {
  investments?: boolean;
}

/** Counted in Assets / Liabilities / Net worth: included in totals, not a debit card (it repeats its bank), and not an
 *  investment when investments are switched off. */
export function countsInTotals(b: MoneyAccountBalance, opts: TotalsOptions = {}): boolean {
  return !!b.account.include_in_totals && b.mirrorOf == null && !(opts.investments === false && b.account.grp === 'investments');
}

export function accountsView(balances: MoneyAccountBalance[], headers: MoneyAccount[], banks: Bank[], opts: TotalsOptions = {}): AccountsView {
  let assets = 0;
  let liabilities = 0;
  const headerIds = new Set(headers.map((h) => h.id));
  const rowsOf = new Map<number, MoneyAccountBalance[]>();
  // Listing only: the bank account's own balance never includes a card's bill, a loan or an investment.
  const linked = new Map<number, MoneyAccountBalance[]>();
  const byGroup = new Map<string, MoneyAccountBalance[]>();
  const add = <K>(m: Map<K, MoneyAccountBalance[]>, k: K, b: MoneyAccountBalance) => m.set(k, [...(m.get(k) ?? []), b]);
  for (const b of balances) {
    // A debit card repeats its bank's balance, so it must not be counted twice.
    if (countsInTotals(b, opts)) {
      if (b.account.type === 'asset') assets += b.base;
      else liabilities += b.base;
    }
    const parent = b.account.parent_id;
    if (parent != null && headerIds.has(parent)) {
      add(rowsOf, parent, b);
      continue;
    }
    const grp = b.account.grp ?? '';
    const link = BANK_LINKED_GROUPS.includes(grp) || OPTIONAL_BANK_GROUPS.includes(grp) ? b.account.payment_account_id : null;
    if (link != null && headerIds.has(link)) {
      add(linked, link, b);
      // Cards and loans always belong to a bank, so they are only listed there; investments also keep their own group.
      if (BANK_LINKED_GROUPS.includes(grp)) continue;
    }
    add(byGroup, groupInfo(b.account.grp).key, b);
  }
  const accountView = (h: MoneyAccount): BankAccountView => {
    const rows = rowsOf.get(h.id) ?? [];
    return { header: h, rows, base: rows.reduce((s, r) => s + r.base, 0) };
  };
  return {
    assets,
    liabilities,
    linked,
    banks: banks.map((bank) => {
      const accounts = headers.filter((h) => h.bank_id === bank.id).map(accountView);
      return { bank, accounts, base: accounts.reduce((s, a) => s + a.base, 0) };
    }),
    groups: ACCOUNT_GROUPS.filter((g) => byGroup.has(g.key)).map((g) => ({ group: g, items: byGroup.get(g.key)! })),
    empty: ACCOUNT_GROUPS.filter((g) => !byGroup.has(g.key) && !isBankGroup(g.key) && !BANK_LINKED_GROUPS.includes(g.key)),
  };
}
