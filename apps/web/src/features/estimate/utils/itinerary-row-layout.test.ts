import { describe, expect, it } from 'vitest';
import { allocateItineraryRowHeights, balancedItinerarySplit } from './itinerary-row-layout';

describe('printable itinerary row allocation', () => {
  it('keeps existing equal rows when all content fits', () => {
    expect(allocateItineraryRowHeights([40, 50, 60, 70], 400)).toEqual([100, 100, 100, 100]);
  });
  it('keeps the W08 first and last lines inside the seventh day without adding a page', () => {
    const minimums = [70, 80, 105, 90, 70, 70, 113, 95];
    const heights = allocateItineraryRowHeights(minimums, 824)!;
    expect(heights).toHaveLength(8);
    expect(heights[6]).toBeGreaterThanOrEqual(113);
    expect(heights.every((height, index) => height >= minimums[index]!)).toBe(true);
    expect(heights.reduce((sum, height) => sum + height, 0)).toBeLessThanOrEqual(824);
  });
  it('allocates several dense days before dividing the remaining space', () => {
    expect(allocateItineraryRowHeights([150, 110, 20, 20], 400)).toEqual([150, 110, 70, 70]);
  });
  it('requests pagination when the total minimum does not fit', () => {
    expect(allocateItineraryRowHeights([200, 200, 200], 500)).toBeNull();
    const rows = ['day1', 'day2', 'day3'];
    const at = balancedItinerarySplit([200, 200, 200]);
    expect([...rows.slice(0, at), ...rows.slice(at)]).toEqual(rows);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(rows.length);
  });
  it('refuses an oversized single day instead of dropping its content', () => {
    expect(allocateItineraryRowHeights([900], 800)).toBeNull();
    expect(balancedItinerarySplit([900])).toBe(0);
  });
  it('balances measured heights rather than just the number of dates', () => {
    expect(balancedItinerarySplit([400, 100, 100, 100])).toBe(1);
  });
  it('handles exact fits, fractions and invalid dimensions safely', () => {
    expect(allocateItineraryRowHeights([100, 100], 200)).toEqual([100, 100]);
    expect(allocateItineraryRowHeights([20, 20, 20], 100)).toEqual([33.33, 33.33, 33.33]);
    expect(allocateItineraryRowHeights([20], 0)).toBeNull();
    expect(allocateItineraryRowHeights([NaN], 100)).toBeNull();
    expect(allocateItineraryRowHeights([], 100)).toEqual([]);
  });
});
