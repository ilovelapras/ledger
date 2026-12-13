import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { ChartSlice } from '../../domain/chart';
import { chartColors, colors, onChartColors } from '../ui/theme';

// Category colours, from the theme (components/ui/colors.json "chart"). The last one (grey) is "Other": see
// domain/chart.ts.
export const PALETTE = chartColors;
export const colorAt = (i: number) => PALETTE[i % PALETTE.length];
/** Readable text on `colorAt(i)`: ink on the light colours, white on the dark ones. */
const textOn = (i: number) => onChartColors[i % onChartColors.length];

const point = (cx: number, cy: number, r: number, a: number) => [cx + r * Math.cos(a - Math.PI / 2), cy + r * Math.sin(a - Math.PI / 2)];

/** One piece of the ring between two angles (radians, clockwise from 12 o'clock). */
function ringPiece(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
  const [x1, y1] = point(cx, cy, outer, start);
  const [x2, y2] = point(cx, cy, outer, end);
  const [x3, y3] = point(cx, cy, inner, end);
  const [x4, y4] = point(cx, cy, inner, start);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${outer} ${outer} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z`;
}

/** A slice this large or larger shows its category's emoji on the ring. */
const ICON_SHARE = 0.07;

/**
 * Donut chart: one ring piece per slice (from `chartSlices`), the total in the middle. The list under the chart
 * is its legend (same colours, same order), so the ring carries only each larger slice's emoji.
 */
export function DonutChart({
  slices,
  label,
  value,
  size = 220,
}: {
  slices: ChartSlice[];
  /** Small caption in the middle, e.g. "Expenses". */
  label: string;
  /** The total, already formatted. */
  value: string;
  size?: number;
}) {
  const c = size / 2;
  const outer = size / 2 - 4;
  const inner = outer * 0.62;
  const mid = (outer + inner) / 2;
  const pieces: (ChartSlice & { start: number; end: number })[] = [];
  for (const s of slices) {
    const start = pieces.length ? pieces[pieces.length - 1].end : 0;
    pieces.push({ ...s, start, end: start + s.share * Math.PI * 2 });
  }
  const summary = slices.length
    ? `${label} ${value}: ${slices.map((s) => `${s.label} ${Math.round(s.share * 100)}%`).join(', ')}`
    : `${label} ${value}`;
  return (
    <View className="items-center">
      <View style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel={summary}>
        <Svg width={size} height={size}>
          {pieces.length <= 1 ? (
            // A full ring cannot be drawn as one arc: stroke a circle instead.
            <Circle cx={c} cy={c} r={mid} fill="none" stroke={pieces.length ? colorAt(pieces[0].color) : colors.surface3} strokeWidth={outer - inner} />
          ) : (
            <G>
              {pieces.map((s, i) => (
                <Path key={i} d={ringPiece(c, c, outer, inner, s.start, s.end)} fill={colorAt(s.color)} stroke={colors.surface} strokeWidth={1.5} />
              ))}
            </G>
          )}
        </Svg>
        {pieces.map((s, i) => {
          if (!s.icon || s.share < ICON_SHARE) return null;
          const [x, y] = point(c, c, mid, (s.start + s.end) / 2);
          return (
            <Text key={i} style={{ position: 'absolute', left: x - 14, top: y - 12, width: 28, lineHeight: 24, fontSize: 16, textAlign: 'center' }}>
              {s.icon}
            </Text>
          );
        })}
        <View style={{ position: 'absolute', left: c - inner + 8, top: 0, width: (inner - 8) * 2, height: size }} className="items-center justify-center">
          <Text className="text-xs text-muted">{label}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} className="text-lg font-semibold text-ink" style={{ fontVariant: ['tabular-nums'] }}>
            {value}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Simple vertical bars for a monthly trend; the last bar (the current month) is solid. Values below zero (net worth)
 * hang under a zero line in `negativeColor`.
 */
export function BarChart({
  data,
  color,
  negativeColor = color,
  height = 140,
  width = 320,
  format,
}: {
  data: { label: string; value: number }[];
  color: string;
  negativeColor?: string;
  height?: number;
  width?: number;
  format: (v: number) => string;
}) {
  const hi = Math.max(1, ...data.map((d) => d.value));
  const lo = Math.min(0, ...data.map((d) => d.value));
  const slot = width / Math.max(1, data.length);
  const barW = Math.min(28, slot * 0.6);
  const chartH = height - 34;
  // Room for the value labels: above the bars, and below them too when some hang under zero.
  const top = 16;
  const bottom = lo < 0 ? chartH - 16 : chartH;
  const yOf = (v: number) => top + ((hi - v) / (hi - lo)) * (bottom - top);
  const zero = yOf(0);
  // Narrow slots (12 bars on a phone): a "123k" label is about as wide as the slot, so neighbours run together. Then
  // only the first, last, highest and lowest bars get one; the spoken label (and the screen's list) has every value.
  const values = data.map((d) => d.value);
  const marked = new Set([0, data.length - 1, values.indexOf(Math.max(...values)), values.indexOf(Math.min(...values))]);
  const labelled = (i: number) => slot >= 36 || marked.has(i);
  return (
    <View className="items-center" accessible accessibilityRole="image" accessibilityLabel={data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}>
      <Svg width={width} height={height}>
        {lo < 0 ? <Line x1={0} x2={width} y1={zero} y2={zero} stroke={colors.line} strokeWidth={1} /> : null}
        {data.map((d, i) => {
          const h = Math.max(d.value !== 0 ? 2 : 0, Math.abs(yOf(d.value) - zero));
          const x = i * slot + (slot - barW) / 2;
          const y = d.value >= 0 ? zero - h : zero;
          const fill = d.value < 0 ? negativeColor : color;
          return (
            <G key={i}>
              <Rect x={x} y={y} width={barW} height={h} rx={3} fill={i === data.length - 1 ? fill : `${fill}88`} />
              {d.value !== 0 && labelled(i) ? (
                <SvgText x={x + barW / 2} y={d.value > 0 ? y - 4 : y + h + 12} fontSize={12} fill={colors.muted} textAnchor="middle">
                  {format(d.value)}
                </SvgText>
              ) : null}
              <SvgText x={x + barW / 2} y={height - 14} fontSize={12} fill={colors.ink2} textAnchor="middle">
                {d.label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/** "42%" on the category's chart colour (`color`: its palette index), in the text colour that reads on it. */
export function PercentBadge({ share, color }: { share: number; color: number }) {
  return (
    <View className="mr-3 w-12 items-center rounded py-0.5" style={{ backgroundColor: colorAt(color) }}>
      <Text className="text-xs font-semibold" style={{ color: textOn(color) }}>{`${Math.round(share * 100)}%`}</Text>
    </View>
  );
}

/** Compact amount for chart labels: 1.2k, 35k, 1.4M. */
export function compact(minor: number, decimals: number): string {
  if (minor < 0) return `-${compact(-minor, decimals)}`;
  const v = minor / 10 ** decimals;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return v.toFixed(0);
}
