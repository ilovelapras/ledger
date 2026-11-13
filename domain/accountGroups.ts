// Money Manager account groups (Cash, Personal Account, Credit Card…) and what each one can do. Screens and the
// repositories ask these flags (`groupInfo(grp).needsBank`) instead of comparing group keys.

import type { AccountSubtype, AccountType } from './types';

export interface GroupFlags {
  /** Holds a bank balance and sits under a bank; may hold several currencies (Personal Account, Joint, Savings). */
  holdsBank: boolean;
  /** Must be linked to a bank account and is listed only under it (credit card, debit card, loan). */
  needsBank: boolean;
  /** May be linked to a bank account and is then listed under it as well as in its own group (investments). */
  mayLinkBank: boolean;
  /** Has no balance of its own: shows its bank account's balance and posts to it (debit card). */
  mirrorsBank: boolean;
  /** Has a statement day, a payment day and a bill to pay (credit card). */
  hasStatement: boolean;
  /** May have a maturity date and an investment platform. */
  hasMaturity: boolean;
  /** A friend: what they owe you, or you owe them (People). */
  isPerson: boolean;
}

const NONE: GroupFlags = {
  holdsBank: false,
  needsBank: false,
  mayLinkBank: false,
  mirrorsBank: false,
  hasStatement: false,
  hasMaturity: false,
  isPerson: false,
};

/** Card, overdraft and loan hold what you owe (liabilities). The last one (Others) is the fallback. */
const GROUPS = [
  { key: 'cash', label: 'Cash', type: 'asset', subtype: 'cash', icon: '💵' },
  { key: 'accounts', label: 'Personal Account', type: 'asset', subtype: 'bank', icon: '🏦', holdsBank: true },
  { key: 'joint', label: 'Joint Account', type: 'asset', subtype: 'bank', icon: '👫', holdsBank: true },
  { key: 'card', label: 'Credit Card', type: 'liability', subtype: 'credit_card', icon: '💳', needsBank: true, hasStatement: true },
  { key: 'debit_card', label: 'Debit Card', type: 'asset', subtype: 'bank', icon: '💳', needsBank: true, mirrorsBank: true },
  { key: 'savings', label: 'Savings', type: 'asset', subtype: 'bank', icon: '🐖', holdsBank: true },
  { key: 'prepaid', label: 'Top-Up/Prepaid', type: 'asset', subtype: 'cash', icon: '📱' },
  { key: 'investments', label: 'Investments', type: 'asset', subtype: 'investment', icon: '📈', mayLinkBank: true, hasMaturity: true },
  { key: 'overdraft', label: 'Overdrafts', type: 'liability', subtype: 'loan', icon: '🧾' },
  { key: 'loan', label: 'Loan', type: 'liability', subtype: 'loan', icon: '🏛️', needsBank: true },
  { key: 'insurance', label: 'Insurance', type: 'asset', subtype: 'general', icon: '🛡️' },
  // Friends: money they owe you (split bills, loans) is an asset; a negative balance is what you owe them.
  { key: 'people', label: 'People', type: 'asset', subtype: 'receivable', icon: '🧑', isPerson: true },
  { key: 'others', label: 'Others', type: 'asset', subtype: 'general', icon: '📁' },
] as const satisfies readonly ({ key: string; label: string; type: AccountType; subtype: AccountSubtype; icon: string } & Partial<GroupFlags>)[];

export type AccountGroup = (typeof GROUPS)[number]['key'];

export interface AccountGroupInfo extends GroupFlags {
  key: AccountGroup;
  label: string;
  type: AccountType;
  subtype: AccountSubtype;
  icon: string;
}

export const ACCOUNT_GROUPS: readonly AccountGroupInfo[] = GROUPS.map((g) => ({ ...NONE, ...g }));

const byKey = new Map<string, AccountGroupInfo>(ACCOUNT_GROUPS.map((g) => [g.key, g]));
const FALLBACK = ACCOUNT_GROUPS[ACCOUNT_GROUPS.length - 1];

/** The group of an account's `grp`; unknown or missing groups count as Others. */
export function groupInfo(key: string | null | undefined): AccountGroupInfo {
  return (key != null && byKey.get(key)) || FALLBACK;
}

const keysWhere = (flag: keyof GroupFlags): readonly string[] => ACCOUNT_GROUPS.filter((g) => g[flag]).map((g) => g.key);
/** Groups that hold a bank balance, and the card and loan groups that must be mapped to one of them. */
export const BANK_GROUPS = keysWhere('holdsBank');
export const BANK_LINKED_GROUPS = keysWhere('needsBank');
/** Groups that may optionally be linked to a bank account (e.g. the account an investment pays out to). */
export const OPTIONAL_BANK_GROUPS = keysWhere('mayLinkBank');

/** Map a v1 subtype to a Money Manager group (used when upgrading books that already have transactions). */
export function groupForSubtype(type: AccountType, subtype: AccountSubtype): AccountGroup {
  if (type === 'liability') return subtype === 'credit_card' ? 'card' : 'loan';
  switch (subtype) {
    case 'cash': return 'cash';
    case 'bank': return 'accounts';
    case 'investment': return 'investments';
    default: return 'others';
  }
}
