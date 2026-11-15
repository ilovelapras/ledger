// Net worth over time: the Accounts tab's "Net worth" (assets − liabilities) as it stood on given dates, counted by the
// same rules as the tab (accounts in totals only; a debit card counted once), so the chart and the tab always agree.
// A hidden account is kept in past months (it held that money then); today, as on the tab, it isn't counted.

import type { Db } from './client';
import { accountsView, type TotalsOptions } from './accountsView';
import { listBanks } from './banks';
import { balancesFrom, listBankAccounts, listMoneyAccounts } from './moneyAccounts';
import { accountTotalsAt } from './reports';

export interface NetWorthPoint {
  date: string;
  assets: number;
  /** What is owed, as a positive amount (as the tab shows it). */
  liabilities: number;
  net: number;
}

/**
 * Net worth on each date (YYYY-MM-DD), in the main currency at book value. Dates before `today` include hidden accounts.
 * The accounts and the totals for every date are read once (not once per date).
 */
export function netWorthOn(db: Db, dates: string[], today: string, opts: TotalsOptions = {}): NetWorthPoint[] {
  const accounts = listMoneyAccounts(db, true);
  const headers = listBankAccounts(db, true);
  const banks = listBanks(db);
  const totals = accountTotalsAt(db, dates);
  return dates.map((date, i) => {
    const v = accountsView(balancesFrom(accounts, headers, totals[i], date < today), headers, banks, opts);
    return { date, assets: v.assets, liabilities: v.liabilities, net: v.assets - v.liabilities };
  });
}
