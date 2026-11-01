// Transactions found outside the app (bank alerts, emails, statements) waiting in the import inbox.

export type ImportSource = 'pdf' | 'notification' | 'email' | 'shortcut';

/** What every source produces. Nothing is booked until the user confirms it in the inbox. */
export interface Candidate {
  source: ImportSource;
  /** Bank key from SG_BANKS, or null when the text doesn't say. */
  bank: string | null;
  /** Last digits of the card / account number, e.g. "1234". */
  accountHint: string | null;
  date: string;
  time: string | null;
  /** Positive, in minor units of `currency`. */
  amount: number;
  currency: string;
  /** out = spent / paid, in = received / refunded. */
  direction: 'out' | 'in';
  /** Merchant or payee as the bank wrote it. */
  description: string;
  /** The original text, kept until the item is added or dismissed. */
  raw: string;
}
