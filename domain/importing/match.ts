// Same transaction seen twice (a push alert and its email, or an alert and the statement line) must reach the
// inbox once. Exact repeats share a fingerprint; near repeats (dates a few days apart) are matched in the db layer.

import { merchantKey } from './merchant';
import type { Candidate } from './types';

/** Card statements date a purchase when it posts, a day or three after the alert. */
export const MATCH_DAYS = 3;

/**
 * Identity of a candidate. `occurrence` tells apart identical lines within one statement (two $2.10 bus rides
 * on the same day): the first is 0, the next 1, …
 */
export function fingerprint(c: Candidate, occurrence = 0): string {
  return [
    c.bank ?? '',
    c.accountHint ?? '',
    c.date,
    c.direction,
    c.currency,
    c.amount,
    merchantKey(c.description),
    occurrence,
  ].join('|');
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
