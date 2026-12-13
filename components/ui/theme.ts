import tokens from './colors.json';

/**
 * The app's colours, by what they mean. `colors.json` is the one list: `tailwind.config.js` turns it into classes
 * (`text-ink`, `bg-surface`, `border-line`…) and this file hands the same values to style props, icons and charts.
 * Screens use these names only, never a hex value or a `gray-…` class, so a dark theme can swap the list later.
 * The theme comes from the app icon (a dark ink coin on butter yellow): light warm neutrals, ink for text and
 * structure, yellow as the accent.
 *
 * Text:      ink (main), ink2 (secondary), muted (labels, hints: the lightest text that carries information),
 *            faint (placeholders, disabled, decoration only: too light to read comfortably).
 * Surfaces:  surface (rows, cards, sheets), surface2 (pressed row, quiet box), surface3 (input, tag, track),
 *            canvas (page behind the rows).
 * Lines:     hairline (between rows), line (section edge), lineStrong (input and button outlines, disabled text).
 * Brand:     brand (yellow: fills only, i.e. primary button, +, selected chip, toggle, indicators, budget fill),
 *            brandSoft (its tint), brandText (the brand as text or a small icon on a light background: links,
 *            header actions, ticks; yellow itself is unreadable there), onBrand (ink: text on yellow; never white).
 *            onDark (white: text on ink, income, expense or danger fills), scrim (behind dialogs and sheets).
 * Money:     income green, expense coral, transfer grey. incomeSoft is the green tint.
 * Status:    danger (delete, errors, something missing) and warning, each with a soft tint; star (favourites).
 */
export const colors = {
  ink: tokens.ink,
  ink2: tokens['ink-2'],
  muted: tokens.muted,
  faint: tokens.faint,
  surface: tokens.surface,
  surface2: tokens['surface-2'],
  surface3: tokens['surface-3'],
  canvas: tokens.canvas,
  hairline: tokens.hairline,
  line: tokens.line,
  lineStrong: tokens['line-strong'],
  brand: tokens.brand,
  brandSoft: tokens['brand-soft'],
  brandText: tokens['brand-text'],
  onBrand: tokens['on-brand'],
  onDark: tokens['on-dark'],
  scrim: tokens.scrim,
  income: tokens.income,
  incomeSoft: tokens['income-soft'],
  expense: tokens.expense,
  transfer: tokens.transfer,
  danger: tokens.danger,
  dangerSoft: tokens['danger-soft'],
  warning: tokens.warning,
  warningSoft: tokens['warning-soft'],
  star: tokens.star,
} as const;

/** Chart and category colours, in order (pie slices, category badges). */
export const chartColors: readonly string[] = Object.values(tokens.chart);
/** Text on each chart colour: ink on the light ones, white on the dark ones (all at least 4.5:1). */
export const onChartColors: readonly string[] = chartColors.map((c) =>
  [tokens.chart['2'], tokens.chart['3'], tokens.chart['5'], tokens.chart['6']].includes(c) ? colors.onDark : colors.ink
);

/** Text and icon colour on a filled colour: ink on yellow and the light fills, white on everything darker. */
export const onFill = (fill: string): string =>
  fill === colors.brand || fill === colors.brandSoft || fill === colors.lineStrong ? colors.onBrand : colors.onDark;

/** Colour of a transaction's amount: money in green, money out coral, transfers grey. */
export const kindColor = (kind: string) =>
  kind === 'receipt' ? colors.income : kind === 'payment' ? colors.expense : colors.transfer;
