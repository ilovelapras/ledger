// Net worth over time: the Accounts tab's "Net worth" (assets − liabilities) as it stood on given dates, counted by the
// same rules as the tab (accounts in totals only; a debit card counted once), so the chart and the tab always agree.

import type { Db } from './client';
import { accountsView } from './accountsView';
import { listBanks } from './banks';
import { listBankAccounts, moneyAccountBalances } from './moneyAccounts';

export interface NetWorthPoint {
  date: string;
  assets: number;
  /** What is owed, as a positive amount (as the tab shows it). */
  liabilities: number;
  net: number;
}

/** Net worth on each date (YYYY-MM-DD), in the main currency at book value. */
export function netWorthOn(db: Db, dates: string[]): NetWorthPoint[] {
  const headers = listBankAccounts(db);
  const banks = listBanks(db);
  return dates.map((date) => {
    const v = accountsView(moneyAccountBalances(db, date), headers, banks);
    return { date, assets: v.assets, liabilities: v.liabilities, net: v.assets - v.liabilities };
  });
}
