import { type Card, rankOf, suitOf, rankName } from './cards';

export enum HandCategory {
  HighCard = 0,
  Pair = 1,
  TwoPair = 2,
  Trips = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  Quads = 7,
  StraightFlush = 8,
}

export const CATEGORY_NAMES: Record<number, string> = {
  [HandCategory.HighCard]: 'High Card',
  [HandCategory.Pair]: 'One Pair',
  [HandCategory.TwoPair]: 'Two Pair',
  [HandCategory.Trips]: 'Three of a Kind',
  [HandCategory.Straight]: 'Straight',
  [HandCategory.Flush]: 'Flush',
  [HandCategory.FullHouse]: 'Full House',
  [HandCategory.Quads]: 'Four of a Kind',
  [HandCategory.StraightFlush]: 'Straight Flush',
};

export interface HandValue {
  /** Higher is better; equal scores tie exactly. */
  score: number;
  /** HandCategory for the standard ranking; variants may add higher numbers (e.g. 9 = five of a kind). */
  category: number;
  /** The five cards that make the hand, in significance order. */
  best: Card[];
  /** Ranks that decide ties, most significant first (wheel straight high = 5). */
  tiebreak: number[];
}

/** Pack a category and up to five tiebreak ranks into one comparable number. Variants reuse it. */
export function encodeScore(category: number, tiebreak: number[]): number {
  let s = category;
  for (let i = 0; i < 5; i++) s = s * 16 + (tiebreak[i] ?? 0);
  return s;
}

/** Highest straight top rank within a 15-bit rank mask (bit r = rank r present), or 0. */
function straightHigh(mask: number): number {
  if (mask & (1 << 14)) mask |= 1 << 1; // ace plays low
  for (let hi = 14; hi >= 5; hi--) {
    const need = 0b11111 << (hi - 4);
    if ((mask & need) === need) return hi;
  }
  return 0;
}

/** Pick cards of the given straight from a pool (first card found per rank). */
function straightCards(pool: Card[], hi: number): Card[] {
  const out: Card[] = [];
  for (let r = hi; r > hi - 5; r--) {
    const want = r === 1 ? 14 : r;
    out.push(pool.find((c) => rankOf(c) === want)!);
  }
  return out;
}

/** Evaluate the best five-card hand from 5 to 7 cards. */
export function evaluate(cards: readonly Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new Error('evaluate needs 5-7 cards');
  // Sort high to low so "first found" is always the highest.
  const sorted = cards.slice().sort((a, b) => rankOf(b) - rankOf(a) || suitOf(b) - suitOf(a));
  const byRank = new Map<number, Card[]>();
  const bySuit: Card[][] = [[], [], [], []];
  let mask = 0;
  for (const c of sorted) {
    const r = rankOf(c);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r)!.push(c);
    bySuit[suitOf(c)].push(c);
    mask |= 1 << r;
  }

  // Straight flush / flush
  const flushCards = bySuit.find((s) => s.length >= 5);
  if (flushCards) {
    let fmask = 0;
    for (const c of flushCards) fmask |= 1 << rankOf(c);
    const sfHigh = straightHigh(fmask);
    if (sfHigh) {
      return { score: encodeScore(HandCategory.StraightFlush, [sfHigh]), category: HandCategory.StraightFlush, best: straightCards(flushCards, sfHigh), tiebreak: [sfHigh] };
    }
  }

  // Group ranks by multiplicity, highest count then highest rank.
  const groups = [...byRank.entries()].sort((a, b) => b[1].length - a[1].length || b[0] - a[0]);
  const kickers = (exclude: Set<number>, n: number): Card[] => sorted.filter((c) => !exclude.has(rankOf(c))).slice(0, n);

  if (groups[0][1].length === 4) {
    const q = groups[0][0];
    const k = kickers(new Set([q]), 1);
    const tb = [q, rankOf(k[0])];
    return { score: encodeScore(HandCategory.Quads, tb), category: HandCategory.Quads, best: [...groups[0][1], ...k], tiebreak: tb };
  }

  if (groups[0][1].length === 3) {
    const trips = groups[0][0];
    const pairGroup = groups.slice(1).find((g) => g[1].length >= 2);
    if (pairGroup) {
      const tb = [trips, pairGroup[0]];
      return { score: encodeScore(HandCategory.FullHouse, tb), category: HandCategory.FullHouse, best: [...groups[0][1], ...pairGroup[1].slice(0, 2)], tiebreak: tb };
    }
  }

  if (flushCards) {
    const best = flushCards.slice(0, 5);
    const tb = best.map(rankOf);
    return { score: encodeScore(HandCategory.Flush, tb), category: HandCategory.Flush, best, tiebreak: tb };
  }

  const sHigh = straightHigh(mask);
  if (sHigh) {
    return { score: encodeScore(HandCategory.Straight, [sHigh]), category: HandCategory.Straight, best: straightCards(sorted, sHigh), tiebreak: [sHigh] };
  }

  if (groups[0][1].length === 3) {
    const t = groups[0][0];
    const k = kickers(new Set([t]), 2);
    const tb = [t, ...k.map(rankOf)];
    return { score: encodeScore(HandCategory.Trips, tb), category: HandCategory.Trips, best: [...groups[0][1], ...k], tiebreak: tb };
  }

  if (groups[0][1].length === 2 && groups[1]?.[1].length === 2) {
    const p1 = groups[0][0];
    const p2 = groups[1][0];
    const k = kickers(new Set([p1, p2]), 1);
    const tb = [p1, p2, rankOf(k[0])];
    return { score: encodeScore(HandCategory.TwoPair, tb), category: HandCategory.TwoPair, best: [...groups[0][1], ...groups[1][1], ...k], tiebreak: tb };
  }

  if (groups[0][1].length === 2) {
    const p = groups[0][0];
    const k = kickers(new Set([p]), 3);
    const tb = [p, ...k.map(rankOf)];
    return { score: encodeScore(HandCategory.Pair, tb), category: HandCategory.Pair, best: [...groups[0][1], ...k], tiebreak: tb };
  }

  const best = sorted.slice(0, 5);
  const tb = best.map(rankOf);
  return { score: encodeScore(HandCategory.HighCard, tb), category: HandCategory.HighCard, best, tiebreak: tb };
}

/** Plain-English description, e.g. "Full House, Kings full of Sevens". */
export function describeHand(v: HandValue): string {
  const [a, b, c] = v.tiebreak;
  switch (v.category) {
    case HandCategory.StraightFlush:
      return a === 14 ? 'Royal Flush' : `Straight Flush, ${rankName(a)} high`;
    case HandCategory.Quads:
      return `Four of a Kind, ${rankName(a, true)} (${rankName(b)} kicker)`;
    case HandCategory.FullHouse:
      return `Full House, ${rankName(a, true)} full of ${rankName(b, true)}`;
    case HandCategory.Flush:
      return `Flush, ${rankName(a)} high`;
    case HandCategory.Straight:
      return `Straight, ${rankName(a)} high`;
    case HandCategory.Trips:
      return `Three of a Kind, ${rankName(a, true)} (${rankName(b)}, ${rankName(c)} kickers)`;
    case HandCategory.TwoPair:
      return `Two Pair, ${rankName(a, true)} and ${rankName(b, true)} (${rankName(c)} kicker)`;
    case HandCategory.Pair:
      return `Pair of ${rankName(a, true)} (${v.tiebreak.slice(1).map((r) => rankName(r)).join(', ')} kickers)`;
    default:
      return `High Card, ${rankName(a)} (${v.tiebreak.slice(1).map((r) => rankName(r)).join(', ')})`;
  }
}

/** Short description for compact UI, e.g. "Full House". */
export const shortHandName = (v: HandValue): string =>
  v.category === HandCategory.StraightFlush && v.tiebreak[0] === 14 ? 'Royal Flush' : CATEGORY_NAMES[v.category];
