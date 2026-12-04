import { isJoker, type Card } from '../engine/cards';
import { STANDARD_RULES, type Rules } from '../engine/rules';

export interface Equity {
  win: number;
  tie: number;
  /** Expected share of the pot: wins plus split shares. */
  equity: number;
}

/**
 * Monte Carlo equity of `hole` against `opponents` random hands, given the
 * known board. Draws from the variant's deck and scores with its ranking, so
 * jokers and new hand types are counted. An estimate for decisions, not the deck.
 */
export function estimateEquity(
  hole: Card[], board: Card[], opponents: number, iterations: number,
  rand: () => number = Math.random, rules: Rules = STANDARD_RULES,
): Equity {
  if (opponents <= 0) return { win: 1, tie: 0, equity: 1 };
  const evaluate = rules.ranking.evaluate;
  const known = new Set([...hole, ...board]);
  const stub = rules.deck().filter((c) => !known.has(c));
  const needBoard = 5 - board.length;
  const need = needBoard + opponents * 2;
  let win = 0;
  let tie = 0;
  let share = 0;
  const fullBoard = board.slice();
  for (let it = 0; it < iterations; it++) {
    // Partial Fisher-Yates: draw `need` cards from the stub.
    for (let k = 0; k < need; k++) {
      const j = k + Math.floor(rand() * (stub.length - k));
      const t = stub[k];
      stub[k] = stub[j];
      stub[j] = t;
    }
    fullBoard.length = board.length;
    for (let k = 0; k < needBoard; k++) fullBoard.push(stub[k]);
    const mine = evaluate([...hole, ...fullBoard]).score;
    let ties = 0;
    let lost = false;
    for (let o = 0; o < opponents; o++) {
      const a = stub[needBoard + o * 2];
      const b = stub[needBoard + o * 2 + 1];
      const sc = evaluate([a, b, ...fullBoard]).score;
      if (sc > mine) { lost = true; break; }
      if (sc === mine) ties++;
    }
    if (lost) continue;
    if (ties === 0) { win++; share += 1; }
    else { tie++; share += 1 / (ties + 1); }
  }
  return { win: win / iterations, tie: tie / iterations, equity: share / iterations };
}

/**
 * Chen formula preflop score (about -1 to 20). A quick, well-known way to rank
 * starting hands; AA = 20, 72o ≈ -1.
 */
export function chenScore(a: Card, b: Card): number {
  // A wild joker in the hand is treated like the best possible start.
  if (isJoker(a) || isJoker(b)) return 20;
  let r1 = (a >> 2) + 2;
  let r2 = (b >> 2) + 2;
  if (r2 > r1) [r1, r2] = [r2, r1];
  const suited = (a & 3) === (b & 3);
  const base = (r: number) => (r === 14 ? 10 : r === 13 ? 8 : r === 12 ? 7 : r === 11 ? 6 : r / 2);
  let score = base(r1);
  if (r1 === r2) return Math.max(5, score * 2);
  if (suited) score += 2;
  const gap = r1 - r2 - 1;
  score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (gap <= 1 && r1 < 12) score += 1;
  return Math.ceil(score);
}
