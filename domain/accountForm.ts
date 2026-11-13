// The account form's initial balance and exchange rate, as typed. Used for a single account and for each
// currency of a bank account (app/account/edit.tsx).

import { parseMoney, parseRate } from './money';

export type Opening =
  | { ok: true; amount: number; rate: string | undefined }
  | { ok: false; title: string; message: string };

/**
 * Parse an initial balance in `currency` and, for a currency other than the main one, its rate (main-currency units
 * per 1 unit). Empty text is a zero balance. A non-zero foreign balance needs a rate; a zero one may leave it empty.
 */
export function parseOpening(text: string, rateText: string, currency: string, base: string): Opening {
  const amount = text.trim() ? parseMoney(text, currency) : 0;
  if (amount == null) return { ok: false, title: 'Initial balance', message: `Not a valid ${currency} amount.` };
  const rate = currency !== base ? parseRate(rateText) ?? undefined : undefined;
  if (currency !== base && amount !== 0 && !rate) {
    return { ok: false, title: 'Exchange rate', message: `Enter how many ${base} one ${currency} is worth.` };
  }
  return { ok: true, amount, rate };
}
