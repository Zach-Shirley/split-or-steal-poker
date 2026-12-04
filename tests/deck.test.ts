import { describe, expect, it } from 'vitest';
import { freshDeck, secureRandomInt, shuffle, shuffledDeck } from '../src/engine/deck';

describe('deck', () => {
  it('fresh deck has 52 distinct cards covering 13 ranks x 4 suits', () => {
    const d = freshDeck();
    expect(new Set(d).size).toBe(52);
    const ranks = new Map<number, number>();
    for (const c of d) ranks.set((c >> 2) + 2, (ranks.get((c >> 2) + 2) ?? 0) + 1);
    expect([...ranks.keys()].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect([...ranks.values()].every((v) => v === 4)).toBe(true);
  });

  it('every shuffle is a permutation with no duplicates', () => {
    for (let k = 0; k < 2000; k++) {
      const d = shuffledDeck();
      expect(d).toHaveLength(52);
      expect(new Set(d).size).toBe(52);
    }
  });

  it('secureRandomInt stays in range', () => {
    for (const n of [1, 2, 3, 7, 52, 1000]) {
      for (let k = 0; k < 500; k++) {
        const x = secureRandomInt(n);
        expect(Number.isInteger(x) && x >= 0 && x < n).toBe(true);
      }
    }
  });

  it('card positions are uniform (chi-square over 52x52 table)', () => {
    // 40k shuffles: each card should land in each position ~769 times.
    const N = 40000;
    const counts = Array.from({ length: 52 }, () => new Array(52).fill(0));
    for (let k = 0; k < N; k++) {
      const d = shuffledDeck();
      for (let pos = 0; pos < 52; pos++) counts[d[pos]][pos]++;
    }
    const expected = N / 52;
    let chi = 0;
    for (const row of counts) for (const o of row) chi += ((o - expected) ** 2) / expected;
    // 2704 cells, df ~ 2601 (51*51). Mean 2601, sd ~ 72. Allow 6 sd.
    expect(chi).toBeLessThan(2601 + 6 * 72);
    expect(chi).toBeGreaterThan(2601 - 6 * 72);
  });

  it('all 6 orderings of three items appear evenly', () => {
    const counts = new Map<string, number>();
    const N = 60000;
    for (let k = 0; k < N; k++) {
      const key = shuffle(['a', 'b', 'c']).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const v of counts.values()) expect(Math.abs(v - N / 6)).toBeLessThan(600);
  });
});
