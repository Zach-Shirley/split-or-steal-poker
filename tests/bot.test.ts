import { describe, expect, it } from 'vitest';
import { decide, PERSONALITIES, type Difficulty } from '../src/bots/bot';
import { chenScore, estimateEquity } from '../src/bots/equity';
import { parseCards } from '../src/engine/cards';
import { advanceStreet, applyAction, startHand } from '../src/engine/hand';
import { seededRandomInt } from '../src/engine/deck';
import { viewFor } from '../src/engine/view';
import { seats, start } from './helpers';

function mulberry(seed: number) {
  const r = seededRandomInt(seed);
  return () => r(1 << 30) / (1 << 30);
}

describe('equity and preflop scores', () => {
  it('Chen formula reference values', () => {
    const c = (s: string) => { const [a, b] = parseCards(s); return chenScore(a, b); };
    expect(c('As Ah')).toBe(20);
    expect(c('Ks Kh')).toBe(16);
    expect(c('2s 2h')).toBe(5);
    expect(c('As Ks')).toBe(12);
    expect(c('Ts 9s')).toBe(8);
    expect(c('7c 2d')).toBe(-1);
  });

  it('AA vs one random hand is about 85%', () => {
    const e = estimateEquity(parseCards('As Ah'), [], 1, 20000, mulberry(7));
    expect(e.equity).toBeGreaterThan(0.83);
    expect(e.equity).toBeLessThan(0.87);
  });

  it('made nuts on the river is 100%', () => {
    const e = estimateEquity(parseCards('As Ks'), parseCards('Qs Js Ts 2d 3c'), 3, 500);
    expect(e.equity).toBe(1);
  });
});

describe('bots', () => {
  it('play 1,500 full hands against each other making only legal moves', () => {
    const rand = mulberry(99);
    const diffs: Difficulty[] = ['easy', 'medium', 'hard'];
    const r = seededRandomInt(5);
    for (let h = 0; h < 1500; h++) {
      const n = 2 + r(5);
      const st = Array.from({ length: n }, () => 20 + r(2000));
      let s = startHand({ smallBlind: 5, bigBlind: 10, ante: 0 }, seats(st), r(n), { rand: r });
      let guard = 0;
      while (s.phase !== 'complete') {
        if (++guard > 300) throw new Error('stuck');
        if (s.phase === 'between-streets') { s = advanceStreet(s); continue; }
        const id = s.players[s.toAct!].id;
        const idx = s.toAct!;
        const a = decide({ view: viewFor(s, id), personality: PERSONALITIES[idx % PERSONALITIES.length], difficulty: diffs[idx % 3], rand });
        s = applyAction(s, a); // throws if illegal
      }
    }
  });

  it('bots only receive their own hole cards', () => {
    const s = start([1000, 1000, 1000, 1000], 0);
    const v = viewFor(s, 'p3');
    expect(v.players.filter((p) => p.hole.every((c) => c !== null)).map((p) => p.id)).toEqual(['p3']);
  });

  it('a tight bot raises aces and folds seven-deuce under the gun', () => {
    const rand = mulberry(3);
    let raises = 0;
    let folds = 0;
    for (let k = 0; k < 200; k++) {
      const aa = start([1000, 1000, 1000, 1000, 1000, 1000], 0, ['', '', '', 'As Ah']);
      const a = decide({ view: viewFor(aa, 'p3'), personality: PERSONALITIES[0], difficulty: 'hard', rand });
      if (a.type === 'raise') raises++;
      const trash = start([1000, 1000, 1000, 1000, 1000, 1000], 0, ['', '', '', '7c 2d']);
      const b = decide({ view: viewFor(trash, 'p3'), personality: PERSONALITIES[0], difficulty: 'hard', rand });
      if (b.type === 'fold') folds++;
    }
    expect(raises).toBeGreaterThan(180);
    expect(folds).toBeGreaterThan(180);
  });
});
