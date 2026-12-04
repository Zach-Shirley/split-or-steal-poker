import { describe, expect, it } from 'vitest';
import { parseCards, cardToString, type Card } from '../src/engine/cards';
import { evaluate, describeHand, HandCategory } from '../src/engine/evaluator';
import { seededRandomInt, shuffledDeck } from '../src/engine/deck';

const ev = (s: string) => evaluate(parseCards(s));
const best = (s: string) => ev(s).best.map(cardToString).sort().join(' ');
const sortStr = (s: string) => s.split(' ').sort().join(' ');

describe('hand categories', () => {
  const cases: [string, HandCategory, string][] = [
    ['As Ks Qs Js Ts 2d 3c', HandCategory.StraightFlush, 'Royal Flush'],
    ['5h 4h 3h 2h Ah Kd Kc', HandCategory.StraightFlush, 'Straight Flush, Five high'],
    ['9c 9d 9h 9s 2c 3d 4h', HandCategory.Quads, 'Four of a Kind, Nines (Four kicker)'],
    ['Kc Kd Kh 7s 7c 2d 3h', HandCategory.FullHouse, 'Full House, Kings full of Sevens'],
    ['Ac 9c 7c 4c 2c Kd Qh', HandCategory.Flush, 'Flush, Ace high'],
    ['9c 8d 7h 6s 5c Kd 2h', HandCategory.Straight, 'Straight, Nine high'],
    ['Ad 2c 3h 4s 5d 9c Jh', HandCategory.Straight, 'Straight, Five high'],
    ['Qc Qd Qh 9s 4c 2d 7h', HandCategory.Trips, 'Three of a Kind, Queens (Nine, Seven kickers)'],
    ['Jc Jd 4h 4s Ac 2d 7h', HandCategory.TwoPair, 'Two Pair, Jacks and Fours (Ace kicker)'],
    ['Tc Td 8h 6s 4c 2d 3h', HandCategory.Pair, 'Pair of Tens (Eight, Six, Four kickers)'],
    ['Ac Jd 8h 6s 4c 2d 3h', HandCategory.HighCard, 'High Card, Ace (Jack, Eight, Six, Four)'],
  ];
  for (const [cards, cat, desc] of cases) {
    it(`${cards} -> ${desc}`, () => {
      const v = ev(cards);
      expect(v.category).toBe(cat);
      expect(describeHand(v)).toBe(desc);
      expect(v.best).toHaveLength(5);
    });
  }
});

describe('best five cards', () => {
  it('picks the higher full house from two sets of trips', () => {
    const v = ev('Kc Kd Kh 7s 7c 7d 2h');
    expect(v.tiebreak).toEqual([13, 7]);
    expect(v.best.map((c) => (c >> 2) + 2)).toEqual([13, 13, 13, 7, 7]);
  });
  it('quads plus trips uses the best kicker', () => {
    const v = ev('9c 9d 9h 9s Kc Kd Kh');
    expect(describeHand(v)).toBe('Four of a Kind, Nines (King kicker)');
  });
  it('three pair keeps the best two plus best kicker', () => {
    const v = ev('Ac Ad Kc Kd 2c 2d 3h');
    expect(v.tiebreak).toEqual([14, 13, 3]);
  });
  it('six-card straight uses the highest five', () => {
    expect(ev('4c 5d 6h 7s 8c 9d 2h').tiebreak).toEqual([9]);
  });
  it('flush with six suited cards keeps top five', () => {
    expect(best('Ah Kh 9h 7h 4h 2h 3c')).toBe(sortStr('Ah Kh 9h 7h 4h'));
  });
  it('straight flush beats a higher flush in the same suit', () => {
    const v = ev('Ah 9h 8h 7h 6h 5h 2c');
    expect(v.category).toBe(HandCategory.StraightFlush);
    expect(v.tiebreak).toEqual([9]);
  });
  it('wheel best cards are 5-4-3-2-A', () => {
    expect(ev('Ad 2c 3h 4s 5d Kc Qh').best.map(cardToString)).toEqual(['5d', '4s', '3h', '2c', 'Ad']);
  });
  it('no wraparound straights', () => {
    expect(ev('Qc Kd Ah 2s 3c 8d 9h').category).toBe(HandCategory.HighCard);
  });
});

describe('comparisons', () => {
  const cmp = (a: string, b: string) => Math.sign(ev(a).score - ev(b).score);
  it('category order', () => {
    const ladder = [
      'Ac Jd 8h 6s 4c 2d 3h', 'Tc Td 8h 6s 4c 2d 3h', 'Jc Jd 4h 4s Ac 2d 7h', 'Qc Qd Qh 9s 4c 2d 7h',
      'Ad 2c 3h 4s 5d 9c Jh', 'Ac 9c 7c 4c 2c Kd Qh', 'Kc Kd Kh 7s 7c 2d 3h', '9c 9d 9h 9s 2c 3d 4h', '5h 4h 3h 2h Ah Kd Kc',
    ];
    for (let i = 1; i < ladder.length; i++) expect(cmp(ladder[i], ladder[i - 1])).toBe(1);
  });
  it('kicker decides between same pair', () => {
    expect(cmp('Ac Ad Kh 7s 4c 3d 2h', 'Ah As Qh Js 9c 3c 2c')).toBe(1);
  });
  it('fifth kicker matters, sixth does not', () => {
    expect(cmp('Ac Kd 9h 7s 5c 3d 2h', 'Ah Ks 9c 7d 4c 3c 2c')).toBe(1);
    expect(cmp('Ac Kd 9h 7s 5c 3d 2h', 'Ah Ks 9c 7d 5d 3c 2c')).toBe(0);
  });
  it('board plays: exact tie', () => {
    expect(cmp('2c 3d Ah Kh Qh Jh Th', '4c 5d Ah Kh Qh Jh Th')).toBe(0);
  });
  it('wheel loses to six-high straight', () => {
    expect(cmp('2c 3h 4s 5d 6c 9d Jh', 'Ad 2c 3h 4s 5d 9c Jh')).toBe(1);
  });
  it('two pair kicker and second pair', () => {
    expect(cmp('Kc Kd 9h 9s 2c', 'Kh Ks 8h 8s Ac')).toBe(1);
    expect(cmp('Kc Kd 9h 9s 3c', 'Kh Ks 9c 9d 2c')).toBe(1);
  });
  it('full house compares trips first', () => {
    expect(cmp('3c 3d 3h 2s 2c', '2h 2d 2s Ac Ad')).toBe(1);
  });
  it('flush compares every card', () => {
    expect(cmp('Ac Kc 9c 7c 3c', 'Ad Kd 9d 7d 2d')).toBe(1);
  });
});

// Reference evaluator: brute force over all 5-card subsets with a naive classifier.
function naiveFive(cards: Card[]): number {
  const ranks = cards.map((c) => (c >> 2) + 2).sort((a, b) => b - a);
  const suits = cards.map((c) => c & 3);
  const flush = suits.every((s) => s === suits[0]);
  const uniq = [...new Set(ranks)];
  let straightHi = 0;
  if (uniq.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHi = ranks[0];
    else if (ranks.join() === '14,5,4,3,2') straightHi = 5;
  }
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  const tb = groups.map((g) => g[0]);
  let cat: number;
  let t: number[];
  if (straightHi && flush) { cat = 8; t = [straightHi]; }
  else if (shape === '41') { cat = 7; t = tb; }
  else if (shape === '32') { cat = 6; t = tb; }
  else if (flush) { cat = 5; t = ranks; }
  else if (straightHi) { cat = 4; t = [straightHi]; }
  else if (shape === '311') { cat = 3; t = tb; }
  else if (shape === '221') { cat = 2; t = tb; }
  else if (shape === '2111') { cat = 1; t = tb; }
  else { cat = 0; t = ranks; }
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * 16 + (t[i] ?? 0);
  return s;
}
function naiveBest(cards: Card[]): number {
  let best = -1;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const five = cards.filter((_, i) => i !== a && i !== b);
    best = Math.max(best, naiveFive(five));
  }
  return best;
}

describe('agrees with brute-force reference', () => {
  it('30,000 random 7-card hands', () => {
    const rand = seededRandomInt(12345);
    for (let k = 0; k < 30000; k++) {
      const seven = shuffledDeck(rand).slice(0, 7);
      const v = evaluate(seven);
      expect(v.score).toBe(naiveBest(seven));
      // The reported best five really score that value and come from the hand.
      expect(naiveFive(v.best)).toBe(v.score);
      expect(new Set(v.best).size).toBe(5);
      for (const c of v.best) expect(seven).toContain(c);
    }
  });
});
