// Bank transaction alerts (push notifications, SMS, emails) → one candidate each.
// Banks word them differently, so this looks for the parts every alert has rather than one template per bank:
// an amount with its currency, the merchant ("at …" / "To: …"), the card or account ending, and the date.

import { parseMoney } from '../money';
import { SG_BANKS } from '../banks';
import { findDate, findTime } from './dates';
import type { Candidate, ImportSource } from './types';

/** Sender → bank: app package names (Android), email addresses and SMS sender names. */
const SENDERS: { key: string; match: RegExp }[] = [
  { key: 'posb', match: /posb/i },
  { key: 'dbs', match: /\bdbs|com\.dbs\.|paylah|digibank/i },
  { key: 'ocbc', match: /ocbc/i },
  { key: 'uob', match: /\buob|tmrw|com\.uob\./i },
  { key: 'citi', match: /citi/i },
  { key: 'hsbc', match: /hsbc/i },
  { key: 'sc', match: /standard ?chartered|\bsc\.com|com\.sc\.|\bscb\b|stanchart/i },
  { key: 'maybank', match: /maybank/i },
  { key: 'cimb', match: /cimb/i },
  { key: 'trust', match: /trustbank|trust\.com|\btrust bank/i },
  { key: 'gxs', match: /gxs/i },
  { key: 'maribank', match: /maribank/i },
];

export function bankFromText(text: string): string | null {
  return SENDERS.find((s) => s.match.test(text))?.key ?? SG_BANKS.find((b) => b.match.test(text))?.key ?? null;
}

/** Not a transaction that happened: codes, failures, bills and reminders. (Kept narrow: alert emails end with
 *  boilerplate like "we will never ask for your OTP", which must not hide the alert.) */
const IGNORE =
  /\b(?:otp|one[- ]time (?:password|pin)|verification code)\s*(?:is|:|for)|\b(?:otp|verification code)\b[^\n]{0,30}\b\d{6}\b|\b(declined|unsuccessful|not successful|was not completed|transaction failed|is due|due date|statement is (?:now )?(?:ready|available)|will be (?:debited|deducted|charged))\b|\blimit\b[^.\n]{0,60}\b(?:increased|decreased|reduced|changed|updated)\b|\b(?:increase|decrease|change) in (?:\w+ )*limit\b|\bcooling period\b/i;

const CURRENCY = /(SGD|USD|EUR|GBP|AUD|NZD|JPY|MYR|HKD|CNY|RMB|THB|IDR|KRW|TWD|PHP|VND|INR|CHF|CAD|S\$|US\$|\$)\s?(\d[\d,]*(?:\.\d{1,2})?)(?![\d,])/i;

function currencyCode(symbol: string): string {
  const s = symbol.toUpperCase();
  if (s === 'S$' || s === '$') return 'SGD';
  if (s === 'US$') return 'USD';
  if (s === 'RMB') return 'CNY';
  return s;
}

/** Text after a label up to where the merchant name clearly ends. */
const END = String.raw`(?=\s+on\s+(?:\d|your|the|\w{3}\s\d)|\s+via\s|\s+using\s|\s+with\s+your|\s+from\s+your|\s+into\s|\s+if\s|\s+at\s+\d|\s+(?:was|were|has|have|is)\s|\s*\(|[.;](?:\s|$)|,\s|\s{2,}|\n|$)`;

const NOT_A_PARTY = /^(your|yr|my|the|a\/c|account|card|dbs|posb|ocbc|uob|citi|hsbc|bank|ending)\b/i;

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/[\s.,:;-]+$/, '').trim().slice(0, 80);
}

function party(text: string, direction: 'out' | 'in'): string {
  const tries: RegExp[] =
    direction === 'out'
      ? [
          /\bTo:\s*([^\n]+)/i,
          new RegExp(String.raw`\bat\s+(?!\d)(.+?)${END}`, 'i'),
          new RegExp(String.raw`\b(?:sent|transferred|paid|payment|transfer|paynow)\b[^\n]*?\bto\s+(.+?)${END}`, 'i'),
          /\bMerchant(?: name)?:\s*([^\n]+)/i,
          /\bDescription:\s*([^\n]+)/i,
        ]
      : [
          /\bFrom:\s*([^\n]+)/i,
          new RegExp(String.raw`\bfrom\s+(.+?)${END}`, 'i'),
          new RegExp(String.raw`\bat\s+(?!\d)(.+?)${END}`, 'i'),
          /\bDescription:\s*([^\n]+)/i,
        ];
  for (const re of tries) {
    const m = re.exec(text);
    const name = m ? clean(m[1]) : '';
    if (name && !NOT_A_PARTY.test(name) && !CURRENCY.test(name.slice(0, 8))) return name;
  }
  return '';
}

function accountHint(text: string): string | null {
  const m =
    /\bending(?:\s+(?:with|in))?[\s:]*(?:[x*•]+\s*)?(\d{4})\b/i.exec(text) ??
    /[x*•]{2,}[\s-]*(\d{4})\b/i.exec(text) ??
    /\b(?:a\/c|acct|account)\s*\(\s*-?\s*\d*(\d{4})\s*\)/i.exec(text) ??
    /\b(?:a\/c|acct|account|card)\s*(?:no\.?|number)?[\s:]*\d*[x*•-]*(\d{4})\b/i.exec(text);
  return m ? m[1] : null;
}

function direction(text: string): 'out' | 'in' {
  const incoming = /\b(received|receive|credited|incoming|refund(ed)?|deposit(ed)?|reversal|reversed|(?:cashback|cash rebate) (?:of|credited|has been|was)|interest (credited|paid))\b|\binto your\b/i;
  const outgoing = /\b(spent|charged|charging|debited|made a|purchase|paid|sent|transferred|withdrawn|withdrawal|transaction of|has been used|was used|used for)\b/i;
  const i = incoming.exec(text);
  const o = outgoing.exec(text);
  if (i && (!o || i.index < o.index)) return 'in';
  return 'out';
}

/** Wallet apps put the merchant in the notification title (first line) and "SGD10.71 with <card> ••1234" below. */
const WALLET_APP = /walletnfcrel|google ?wallet|google ?pay|samsung ?(?:pay|wallet)/i;

/** "12-Nov-2601:49 AM" (Standard Chartered) → "12-Nov-26 01:49 AM". */
function unglue(text: string): string {
  return text.replace(/(\b\d{1,2}-[a-z]{3}-\d{2})(?=\d{1,2}:\d{2})/gi, '$1 ');
}

function walletMerchant(text: string, sender: string | null | undefined): string {
  const [title, ...rest] = text.split('\n');
  return sender && WALLET_APP.test(sender) && rest.length > 0 && !CURRENCY.test(title) ? clean(title) : '';
}

export interface AlertOptions {
  source: ImportSource;
  /** App package, email sender or SMS sender name; helps tell the bank. */
  sender?: string | null;
  /** YYYY-MM-DD; alerts without a date are dated today. */
  today: string;
}

/** One alert's text → a candidate, or null when it isn't a completed transaction. */
export function parseAlert(text: string, opts: AlertOptions): Candidate | null {
  const raw = unglue(text.trim());
  if (!raw || IGNORE.test(raw)) return null;
  const amountMatch = CURRENCY.exec(raw);
  if (!amountMatch) return null;
  const currency = currencyCode(amountMatch[1]);
  const amount = parseMoney(amountMatch[2], currency);
  if (amount == null || amount <= 0) return null;
  const dir = direction(raw);
  const date = findDate(raw, opts.today) ?? opts.today;
  return {
    source: opts.source,
    bank: (opts.sender ? bankFromText(opts.sender) : null) ?? bankFromText(raw),
    accountHint: accountHint(raw),
    date: date > opts.today ? opts.today : date,
    time: findTime(raw),
    amount,
    currency,
    direction: dir,
    description: party(raw, dir) || walletMerchant(raw, opts.sender),
    raw,
  };
}
