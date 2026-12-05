import { describe, expect, it } from 'vitest';
import { classify, reputationFor } from '../src/ui/reputation';
import type { HandRecord } from '../src/ui/stats';

const rec = (hand: number, choices?: Record<string, string>): HandRecord =>
  ({ hand, net: {}, won: {}, folded: [], pot: 0, choices });

describe('reputation', () => {
  it('needs at least 3 choices', () => {
    expect(classify(2, 2)).toBeNull();
    expect(reputationFor([rec(1, { a: 'steal' }), rec(2, { a: 'steal' })], 'a')).toBeNull();
  });
  it('classifies by steal rate boundaries', () => {
    expect(classify(0, 7)).toBe('Honest');
    expect(classify(1, 7)).toBe('Honest');
    expect(classify(2, 7)).toBe('Mixed');
    expect(classify(1, 2 + 1)).toBe('Mixed');
    expect(classify(2, 4)).toBe('Mixed');
    expect(classify(3, 5)).toBe('Backstabber');
  });
  it('counts only hands with a recorded choice and builds the tooltip', () => {
    const h = [rec(1, { a: 'steal', b: 'split' }), rec(2), rec(3, { a: 'split' }), rec(4, { a: 'steal' }), rec(5, { a: 'split' })];
    expect(reputationFor(h, 'a')).toEqual({ label: 'Mixed', steals: 2, total: 4, title: '2/4 steals' });
    expect(reputationFor(h, 'b')).toBeNull();
  });
});
