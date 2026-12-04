import type { Card } from './cards';

/** Returns a uniformly random integer in [0, n). */
export type RandomInt = (n: number) => number;

/**
 * Cryptographically secure uniform integer using rejection sampling, so there
 * is no modulo bias.
 */
export const secureRandomInt: RandomInt = (n) => {
  if (!Number.isInteger(n) || n <= 0 || n > 2 ** 32) throw new Error(`Bad range ${n}`);
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
};

/** Deterministic PRNG (mulberry32) for tests and replays. Not for real play. */
export function seededRandomInt(seed: number): RandomInt {
  let a = seed >>> 0;
  return (n) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const x = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.floor(x * n);
  };
}

/** The standard 52-card deck, unshuffled. */
export const freshDeck = (): Card[] => Array.from({ length: 52 }, (_, i) => i);

/** The standard deck plus `jokers` jokers (ids 52, 53, ...). */
export const deckWithJokers = (jokers: number): Card[] => [...freshDeck(), ...Array.from({ length: jokers }, (_, i) => 52 + i)];

/** Fisher-Yates shuffle: every ordering is equally likely. */
export function shuffle<T>(items: readonly T[], rand: RandomInt = secureRandomInt): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

export const shuffledDeck = (rand: RandomInt = secureRandomInt, deck: readonly Card[] = freshDeck()): Card[] => shuffle(deck, rand);
