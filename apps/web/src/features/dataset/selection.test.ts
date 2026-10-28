import { describe, expect, it } from 'vitest';
import { allVisibleSelected, toggleVisibleSelection } from './selection';

describe('filtered selection', () => {
  it('unions visible rows without losing hidden selections', () => {
    const original = new Set(['hidden', 'a']);
    expect([...toggleVisibleSelection(original, ['a', 'b'])]).toEqual(['hidden', 'a', 'b']);
    expect([...original]).toEqual(['hidden', 'a']);
  });
  it('removes only visible rows when all are selected', () => {
    expect([...toggleVisibleSelection(new Set(['hidden', 'a', 'b']), ['a', 'b'])]).toEqual(['hidden']);
  });
  it('does not confuse equal counts with equal membership', () => {
    expect(allVisibleSelected(new Set(['hidden', 'a']), ['a', 'b'])).toBe(false);
  });
  it('empty results never select all or clear existing choices', () => {
    expect(allVisibleSelected(new Set(), [])).toBe(false);
    expect([...toggleVisibleSelection(new Set(['hidden']), [])]).toEqual(['hidden']);
  });
});
