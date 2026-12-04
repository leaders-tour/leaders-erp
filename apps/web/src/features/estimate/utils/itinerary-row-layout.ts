/** Keep equal rows where possible, giving dense rows their measured minimum first. */
export function allocateItineraryRowHeights(minimums: readonly number[], available: number): number[] | null {
  if (!Number.isFinite(available) || available <= 0 || minimums.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  if (minimums.length === 0) return [];
  if (minimums.reduce((sum, n) => sum + n, 0) > available) return null;

  const heights = new Array<number>(minimums.length).fill(0);
  let remaining = available;
  let pending = minimums.map((_, index) => index);
  while (pending.length > 0) {
    const equalHeight = remaining / pending.length;
    const dense = pending.filter((index) => minimums[index]! > equalHeight);
    if (dense.length === 0) {
      pending.forEach((index) => { heights[index] = equalHeight; });
      break;
    }
    dense.forEach((index) => {
      heights[index] = minimums[index]!;
      remaining -= minimums[index]!;
    });
    pending = pending.filter((index) => !dense.includes(index));
  }
  // Never round a track up beyond the printable space.
  return heights.map((height, index) => Math.max(minimums[index]!, Math.floor(height * 100) / 100));
}

/** Split between days, retaining their order and every row exactly once. */
export function balancedItinerarySplit(minimums: readonly number[]): number {
  if (minimums.length < 2) return 0;
  const total = minimums.reduce((sum, height) => sum + height, 0);
  let prefix = 0;
  let best = 1;
  let bestDifference = Infinity;
  for (let index = 1; index < minimums.length; index += 1) {
    prefix += minimums[index - 1]!;
    const difference = Math.abs(total - 2 * prefix);
    if (difference < bestDifference) {
      best = index;
      bestDifference = difference;
    }
  }
  return best;
}
