import { chartSlices, OTHER_COLOR } from '../chart';
import { displayDate, displayDateTime, displayDay, displayMonth, displayRange, displayWeekday, displayWeekdayShort } from '../dates';
import { formatShort } from '../money';

const item = (id: number, value: number) => ({ id, label: `C${id}`, value });

describe('chart slices', () => {
  it('orders slices largest first and shares add up to the whole', () => {
    const { slices, total, colorOf } = chartSlices([item(1, 2000), item(2, 5000), item(3, 3000)]);
    expect(total).toBe(10000);
    expect(slices.map((s) => [s.label, s.share, s.color])).toEqual([
      ['C2', 0.5, 0],
      ['C3', 0.3, 1],
      ['C1', 0.2, 2],
    ]);
    expect(colorOf.get(2)).toBe(0);
    expect(colorOf.get(1)).toBe(2);
  });

  it('folds categories under 3% into "Other", which shares their colour in the list', () => {
    const { slices, colorOf } = chartSlices([item(1, 9600), item(2, 200), item(3, 200)]);
    expect(slices.map((s) => [s.label, s.value, s.color])).toEqual([
      ['C1', 9600, 0],
      ['Other', 400, OTHER_COLOR],
    ]);
    expect(colorOf.get(2)).toBe(OTHER_COLOR);
    expect(colorOf.get(3)).toBe(OTHER_COLOR);
  });

  it('a single small category keeps its own name', () => {
    const { slices } = chartSlices([item(1, 9900), item(2, 100)]);
    expect(slices.map((s) => s.label)).toEqual(['C1', 'C2']);
  });

  it('never repeats a colour: beyond nine categories the rest are "Other"', () => {
    const { slices } = chartSlices(Array.from({ length: 14 }, (_, i) => item(i + 1, 1000)));
    expect(slices).toHaveLength(10);
    expect(new Set(slices.map((s) => s.color)).size).toBe(10);
    expect(slices[9]).toMatchObject({ label: 'Other', value: 5000 });
  });

  it('gives no slice to zero or negative totals', () => {
    const { slices, total, colorOf } = chartSlices([item(1, 500), item(2, 0), item(3, -200)]);
    expect(total).toBe(500);
    expect(slices).toHaveLength(1);
    expect(colorOf.get(3)).toBe(OTHER_COLOR);
    expect(chartSlices([]).slices).toEqual([]);
  });
});

describe('how dates and tight amounts are shown', () => {
  it('uses day, three-letter month, year', () => {
    expect(displayDate('2026-11-03')).toBe('3 Nov 2026');
    expect(displayDay('2026-11-03')).toBe('3 Nov');
    expect(displayWeekday('2026-11-13')).toBe('Fri 13 Nov 2026');
    expect(displayWeekdayShort('2026-11-13')).toBe('Fri 13 Nov');
    expect(displayMonth('2026-11-13')).toBe('Nov 2026');
    expect(displayMonth('2026-02')).toBe('Feb 2026');
    expect(displayDateTime(new Date(2026, 10, 13, 9, 5))).toBe('13 Nov 2026, 09:05');
  });

  it('names the year in a range only when it changes', () => {
    expect(displayRange('2026-11-09', '2026-11-15')).toBe('9 Nov – 15 Nov');
    expect(displayRange('2026-12-28', '2027-01-03')).toBe('28 Dec 2026 – 3 Jan 2027');
  });

  it('drops the cents from 1,000 up where space is tight', () => {
    expect(formatShort(1250, 'SGD')).toBe('12.50');
    expect(formatShort(99999, 'SGD')).toBe('999.99');
    expect(formatShort(123456, 'SGD')).toBe('1,235');
    expect(formatShort(123449, 'SGD')).toBe('1,234');
    expect(formatShort(-250050, 'SGD')).toBe('-2,501');
    expect(formatShort(150000, 'JPY')).toBe('150,000');
  });
});
