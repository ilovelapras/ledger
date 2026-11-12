// Same transaction seen twice (a push alert and its email, or an alert and the statement line) must reach the
// inbox once. Exact repeats share a fingerprint; near repeats (dates a few days apart) are matched in the db layer.

import { merchantKey, merchantWords } from './merchant';
import type { Candidate } from './types';

/** Card statements date a purchase when it posts, a day or three after the alert. Live alerts (push, email, Wallet)
 *  of one purchase arrive within a day of each other, so they are matched within LIVE_MATCH_DAYS. */
export const MATCH_DAYS = 3;
export const LIVE_MATCH_DAYS = 1;

/**
 * Identity of a candidate. The time tells apart two purchases of the same amount at the same shop on one day (the same
 * alert seen twice has the same time). `occurrence` does that for identical lines within one statement, which have no
 * time (two $2.10 bus rides on the same day): the first is 0, the next 1, …
 */
export function fingerprint(c: Candidate, occurrence = 0): string {
  return [
    c.bank ?? '',
    c.accountHint ?? '',
    c.date,
    c.time ?? '',
    c.direction,
    c.currency,
    c.amount,
    merchantKey(c.description),
    occurrence,
  ].join('|');
}

/**
 * Could two descriptions be the same merchant? Sources print names differently ("SINKEECHICKENRICE-PGP" in a push,
 * "SIN KEE CHICKEN RICE" in an email), so: a shared word, one name inside the other with the spaces removed, or the same
 * first 6 letters. An empty one could be anything.
 * Used before merging two reports of one purchase: when unsure the inbox keeps both (the user can dismiss one), because
 * a wrong merge would lose a transaction without anyone seeing it.
 */
export function sameMerchant(a: string, b: string): boolean {
  const wa = merchantWords(a);
  const wb = merchantWords(b);
  if (wa.length === 0 || wb.length === 0) return true;
  if (wa.some((w) => w.length >= 3 && wb.includes(w))) return true;
  const [shorter, longer] = [wa.join(''), wb.join('')].sort((x, y) => x.length - y.length);
  if (shorter.length < 6) return false;
  return longer.includes(shorter) || longer.slice(0, 6) === shorter.slice(0, 6);
}

/** Fingerprints for a batch, numbering identical candidates in order. */
export function fingerprints(cs: Candidate[]): string[] {
  const seen = new Map<string, number>();
  return cs.map((c) => {
    const base = fingerprint(c);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return fingerprint(c, n);
  });
}

export function daysBetween(a: string, b: string): number {
  return Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
