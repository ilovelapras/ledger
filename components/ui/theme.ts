import tokens from './colors.json';

/**
 * The app's colours, by what they mean. `colors.json` is the one list: `tailwind.config.js` turns it into classes
 * (`text-ink`, `bg-surface`, `border-line`…) and this file hands the same values to style props, icons and charts.
 * Screens use these names only, never a hex value or a `gray-…` class, so a dark theme can swap the list later.
 *
 * Text:      ink (main), ink2 (secondary), muted (labels, hints: the lightest text that carries information),
 *            faint (placeholders, disabled, decoration only: too light to read comfortably).
 * Surfaces:  surface (rows, cards, sheets), surface2 (pressed row, quiet box), surface3 (input, tag, track),
 *            canvas (page behind the rows).
 * Lines:     hairline (between rows), line (section edge), lineStrong (input and button outlines, disabled text).
 * Brand:     brand (selected, primary button, +, links), brandSoft (its tint), onBrand (text on a filled colour).
 * Money:     income blue, expense red, transfer grey: Money Manager's colour language. incomeSoft is the blue tint.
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
  onBrand: tokens['on-brand'],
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

/** Colour of a transaction's amount: money in blue, money out red, transfers grey. */
export const kindColor = (kind: string) =>
  kind === 'receipt' ? colors.income : kind === 'payment' ? colors.expense : colors.transfer;
