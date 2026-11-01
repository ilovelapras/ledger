// Dates as banks write them: 01/11/26, 01-NOV-26, 01NOV26, 1 Nov 2026, 01 Nov (no year).

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const pad = (n: number) => String(n).padStart(2, '0');

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function fullYear(y: string): number {
  return y.length === 2 ? 2000 + Number(y) : Number(y);
}

/** A date without a year: the latest such date not after `today` (plus a day of slack for time zones). */
export function withYear(month: number, day: number, today: string): string | null {
  const y = Number(today.slice(0, 4));
  const thisYear = iso(y, month, day);
  if (!thisYear) return iso(y - 1, month, day);
  const limit = new Date(Date.UTC(y, Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)) + 1));
  return new Date(`${thisYear}T00:00:00Z`) > limit ? iso(y - 1, month, day) : thisYear;
}

export function monthNumber(name: string): number | null {
  const i = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return i < 0 ? null : i + 1;
}

/** The first date in `text`, as YYYY-MM-DD, or null. Numeric dates are day-first (Singapore). */
export function findDate(text: string, today: string): string | null {
  const isoDate = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (isoDate) return iso(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
  const numeric = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d:])/.exec(text);
  const named = /\b(\d{1,2})[\s-]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:[\s,-]{0,2}(\d{4}|\d{2})(?![\d:]))?/i.exec(text);
  // Whichever comes first in the text.
  if (numeric && (!named || numeric.index <= named.index)) {
    return iso(fullYear(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  }
  if (named) {
    const m = monthNumber(named[2])!;
    const d = Number(named[1]);
    return named[3] ? iso(fullYear(named[3]), m, d) : withYear(m, d, today);
  }
  return null;
}

/** The first clock time in `text`, as HH:MM, or null. */
export function findTime(text: string): string | null {
  // Colon only: "12.50" is an amount, not a time.
  const t = /\b(\d{1,2}):(\d{2})(?:\s?([ap])\.?m\.?)?(?!\d)/i.exec(text);
  if (!t) return null;
  let h = Number(t[1]);
  const min = Number(t[2]);
  if (t[3]) {
    const pm = t[3].toLowerCase() === 'p';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}
