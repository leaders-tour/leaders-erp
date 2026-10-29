import { describe, expect, it } from 'vitest';
import { catalogPlacementExecutionKey as key } from './catalog-placement';

describe('root use and complete placement path occurrence identity', () => {
  it('distinguishes repeated uses of the same nested member', () => {
    expect(key('use-1', ['set-a', 'member'])).not.toBe(key('use-1', ['set-b', 'member']));
  });
  it('distinguishes separate root copies and preserves the same overnight execution', () => {
    const path = ['journey-block', 'overnight'];
    expect(key('use-1', path)).not.toBe(key('use-2', path));
    const dayOne = key('use-1', path); const dayTwo = key('use-1', path);
    expect(dayOne).toBe(dayTwo);
  });
  it('has no delimiter or path boundary collisions', () => {
    expect(key('a:b', ['c'])).not.toBe(key('a', ['b:c']));
    expect(key('root', ['a,b'])).not.toBe(key('root', ['a', 'b']));
  });
  it('requires a bounded nonempty occurrence scope', () => {
    expect(() => key('', ['a'])).toThrow();
    expect(() => key('use', [])).toThrow();
    expect(() => key('use', Array(33).fill('a'))).toThrow();
  });
});
