// Merchant names as banks print them ("GRAB*FOOD 1234 SINGAPORE SG") vary from alert to statement;
// the key keeps just the words that identify the merchant, so a learned category applies next time.

const NOISE = new Set([
  'singapore', 'sg', 'sgp', 'sgd', 'pte', 'ltd', 'llp', 'the', 'co', 'inc', 'com', 'www', 'pay', 'payment', 'paynow',
  'nets', 'visa', 'mastercard', 'debit', 'credit', 'card', 'pos', 'purchase', 'txn', 'transaction', 'ref', 'trf', 'sin',
]);

/** The words of a merchant name that identify it (no numbers, no "PTE LTD SINGAPORE SG"). */
export function merchantWords(description: string): string[] {
  return description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !/\d/.test(w) && !NOISE.has(w));
}

export function merchantKey(description: string): string {
  return merchantWords(description).slice(0, 3).join(' ');
}

/** Shorter, nicer note for the transaction: "GRAB*FOOD 1234 SINGAPORE SG" → "Grab Food". */
export function merchantLabel(description: string): string {
  const key = merchantKey(description);
  if (!key) return description.trim();
  return key.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Common Singapore merchants → a category name from the default chart (used only when that category exists). */
const KNOWN: { match: RegExp; category: string }[] = [
  { match: /\b(grab ?food|foodpanda|deliveroo|mcdonald|kfc|starbucks|toast box|ya kun|kopitiam|koufu|food ?republic)\b/, category: 'Eating Out' },
  { match: /\b(ntuc|fairprice|cold storage|sheng siong|giant|don don donki|redmart|prime supermarket)\b/, category: 'Groceries' },
  { match: /\b(grab|gojek|tada|comfort|cdg|zig|ryde)\b/, category: 'Taxi' },
  { match: /\b(simplygo|transitlink|ez ?link|bus mrt|smrt|sbs transit)\b/, category: 'Public Transport' },
  { match: /\b(shell|esso|caltex|spc|sinopec)\b/, category: 'Fuel' },
  { match: /\b(sp services|sp group|sp digital|city energy)\b/, category: 'Utilities' },
  { match: /\b(shopee|lazada|amazon|taobao|qoo ?ten|uniqlo|ikea)\b/, category: 'Shopping' },
  { match: /\b(fwd|aia|prudential|great eastern|singlife|manulife|ntuc income|income insurance|tokio marine|hsbc life)\b/, category: 'Insurance' },
];

export function knownCategory(description: string): string | null {
  const text = description.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  return KNOWN.find((k) => k.match.test(text))?.category ?? null;
}

/** Statement / alert lines that are money moving between your own accounts, not spending. */
export function looksLikeTransfer(description: string): boolean {
  return /\b(payment\s*-?\s*thank you|thank you for (your )?payment|bill payment.*card|card payment|giro.*(card|credit)|fast payment to own|own account|transfer to own|autopay|auto payment)\b/i.test(
    description
  );
}
