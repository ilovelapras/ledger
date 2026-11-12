// Which categories get their own slice of the Stats chart, and which colour each one has.

export interface ChartItem {
  /** Category id. */
  id: number;
  label: string;
  icon?: string | null;
  value: number;
}

export interface ChartSlice {
  label: string;
  icon: string | null;
  value: number;
  /** Part of the whole, 0–1. */
  share: number;
  /** Index into the chart palette; OTHER_COLOR for the "Other" slice. */
  color: number;
}

/** Colours a chart can tell apart; the palette's last entry (index 9, grey) is kept for "Other". */
export const SLICE_COLORS = 9;
export const OTHER_COLOR = 9;
/** A category smaller than this share of the total has no slice of its own. */
export const MIN_SLICE_SHARE = 0.03;

/**
 * Slices for a pie / donut, largest first. Categories under 3% of the total, and any beyond the nine colours,
 * are drawn together as "Other". `colorOf` gives each category's palette index (OTHER_COLOR for those folded
 * into "Other"), so the list under the chart can show the same colour beside each name.
 * Zero and negative values (a category refunded more than was spent) have no slice.
 */
export function chartSlices(items: ChartItem[]): { slices: ChartSlice[]; total: number; colorOf: Map<number, number> } {
  const positive = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = positive.reduce((s, i) => s + i.value, 0);
  const colorOf = new Map<number, number>(items.map((i) => [i.id, OTHER_COLOR]));
  const slices: ChartSlice[] = [];
  let other = 0;
  let folded = 0;
  for (const item of positive) {
    const share = item.value / total;
    if (slices.length < SLICE_COLORS && share >= MIN_SLICE_SHARE) {
      colorOf.set(item.id, slices.length);
      slices.push({ label: item.label, icon: item.icon ?? null, value: item.value, share, color: slices.length });
    } else {
      other += item.value;
      folded++;
    }
  }
  // One small category alone is still itself, not "Other".
  if (folded === 1 && slices.length < SLICE_COLORS) {
    const only = positive.find((i) => colorOf.get(i.id) === OTHER_COLOR)!;
    colorOf.set(only.id, slices.length);
    slices.push({ label: only.label, icon: only.icon ?? null, value: only.value, share: only.value / total, color: slices.length });
  } else if (other > 0) {
    slices.push({ label: 'Other', icon: null, value: other, share: other / total, color: OTHER_COLOR });
  }
  return { slices, total, colorOf };
}
