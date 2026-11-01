// Friends ("People" accounts): what each owes you from split bills and loans, or you owe them.
// Each is an ordinary asset account (group `people`), so lending, paying back and splitting are plain postings.

import type { Db } from './client';
import { createMoneyAccount } from './moneyAccounts';

export interface Person {
  id: number;
  name: string;
  currency: string;
  /** In the person's currency: > 0 they owe you, < 0 you owe them. */
  balance: number;
}

export function listPeople(db: Db): Person[] {
  return db.getAllSync<Person>(
    `SELECT a.id, a.name, a.currency,
            COALESCE((SELECT SUM(CASE WHEN e.debit > 0 THEN e.fx_amount ELSE -e.fx_amount END)
                      FROM entries e JOIN transactions t ON t.id = e.transaction_id
                      WHERE e.account_id = a.id AND t.status = 'posted'), 0) AS balance
     FROM accounts a WHERE a.grp = 'people' AND a.is_active = 1
     ORDER BY a.name COLLATE NOCASE`,
    []
  );
}

/** The person with this name, created if new. */
export function addPerson(db: Db, name: string, currency: string): number {
  const existing = db.getFirstSync<{ id: number }>(
    `SELECT id FROM accounts WHERE grp = 'people' AND is_active = 1 AND name = ? COLLATE NOCASE`,
    [name.trim()]
  );
  return existing?.id ?? createMoneyAccount(db, { name: name.trim(), grp: 'people', currency, includeInTotals: true });
}

/** A person whose name appears in a bank's description of a payment, e.g. "ALEX TAN" for person "Alex". */
export function personInText(db: Db, text: string): number | null {
  const words = new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const match = listPeople(db).find((p) => {
    const name = p.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return name.length > 0 && name.every((w) => words.has(w));
  });
  return match?.id ?? null;
}
