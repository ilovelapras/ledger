// Banks (and bank-like money apps) in Singapore that have a logo in assets/banks/<key>.png.

export interface BankBrand {
  key: string;
  name: string;
  /** Recognises the bank in an existing account's name (used when upgrading older books). */
  match: RegExp;
}

export const SG_BANKS: readonly BankBrand[] = [
  { key: 'dbs', name: 'DBS', match: /\bdbs\b/i },
  { key: 'posb', name: 'POSB', match: /\bposb\b/i },
  { key: 'ocbc', name: 'OCBC', match: /\bocbc\b/i },
  { key: 'uob', name: 'UOB', match: /\buob\b/i },
  { key: 'sc', name: 'Standard Chartered', match: /standard chartered|\bstanchart\b/i },
  { key: 'hsbc', name: 'HSBC', match: /\bhsbc\b/i },
  { key: 'citi', name: 'Citibank', match: /\bciti(bank)?\b/i },
  { key: 'maybank', name: 'Maybank', match: /\bmaybank\b/i },
  { key: 'cimb', name: 'CIMB', match: /\bcimb\b/i },
  { key: 'boc', name: 'Bank of China', match: /bank of china|\bboc\b/i },
  { key: 'icbc', name: 'ICBC', match: /\bicbc\b/i },
  { key: 'rhb', name: 'RHB', match: /\brhb\b/i },
  { key: 'trust', name: 'Trust Bank', match: /\btrust bank\b|^trust\b/i },
  { key: 'gxs', name: 'GXS Bank', match: /\bgxs\b/i },
  { key: 'maribank', name: 'MariBank', match: /\bmari ?bank\b/i },
  { key: 'revolut', name: 'Revolut', match: /\brevolut\b/i },
  { key: 'wise', name: 'Wise', match: /\bwise\b/i },
  { key: 'youtrip', name: 'YouTrip', match: /\byoutrip\b/i },
];

export function bankBrand(key: string | null | undefined): BankBrand | undefined {
  return key ? SG_BANKS.find((b) => b.key === key) : undefined;
}

/** The catalogue bank an account name refers to, e.g. "DBS Multiplier" → DBS. */
export function brandForName(name: string): BankBrand | undefined {
  return SG_BANKS.find((b) => b.match.test(name));
}

/** Investment platforms in Singapore (brokers, robo-advisers, crypto exchanges, the CDP). Logos as for banks. */
export const SG_INVESTMENTS: readonly BankBrand[] = [
  { key: 'cdp', name: 'CDP (SGX)', match: /\bcdp\b|\bsgx\b/i },
  { key: 'coinhako', name: 'Coinhako', match: /\bcoinhako\b/i },
  { key: 'chocolate', name: 'Chocolate Finance', match: /\bchocolate\b/i },
  { key: 'gxs', name: 'GXS Bank', match: /\bgxs\b/i },
  { key: 'syfe', name: 'Syfe', match: /\bsyfe\b/i },
  { key: 'stashaway', name: 'StashAway', match: /\bstash ?away\b/i },
  { key: 'endowus', name: 'Endowus', match: /\bendowus\b/i },
  { key: 'moneyowl', name: 'MoneyOwl', match: /\bmoney ?owl\b/i },
  { key: 'kristal', name: 'Kristal.AI', match: /\bkristal\b/i },
  { key: 'tiger', name: 'Tiger Brokers', match: /\btiger\b/i },
  { key: 'moomoo', name: 'moomoo', match: /\bmoomoo\b/i },
  { key: 'ibkr', name: 'Interactive Brokers', match: /interactive brokers|\bibkr\b/i },
  { key: 'saxo', name: 'Saxo', match: /\bsaxo\b/i },
  { key: 'webull', name: 'Webull', match: /\bwebull\b/i },
  { key: 'longbridge', name: 'Longbridge', match: /\blongbridge\b/i },
  { key: 'poems', name: 'POEMS (Phillip)', match: /\bpoems\b|\bphillip\b/i },
  { key: 'fsmone', name: 'FSMOne', match: /\bfsm ?one\b|fundsupermart/i },
  { key: 'dbs', name: 'DBS Vickers', match: /\bvickers\b|digiportfolio/i },
  { key: 'ocbc', name: 'OCBC Securities', match: /ocbc securities/i },
  { key: 'uobkh', name: 'UOB Kay Hian', match: /kay hian|\buobkh\b/i },
  { key: 'cryptocom', name: 'Crypto.com', match: /crypto\.com/i },
  { key: 'gemini', name: 'Gemini', match: /\bgemini\b/i },
  { key: 'ir', name: 'Independent Reserve', match: /independent reserve/i },
];

export function investmentBrand(key: string | null | undefined): BankBrand | undefined {
  return key ? SG_INVESTMENTS.find((b) => b.key === key) : undefined;
}
