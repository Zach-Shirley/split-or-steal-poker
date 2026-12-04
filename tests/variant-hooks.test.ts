import { describe, expect, it } from 'vitest';
import { decide, PERSONALITIES } from '../src/bots/bot';
import { JOKER, parseCards } from '../src/engine/cards';
import { seededRandomInt } from '../src/engine/deck';
import { advanceStreet, applyAction, applyChoice, pendingChoices, startHand } from '../src/engine/hand';
import { STANDARD_RULES, type Rules } from '../src/engine/rules';
import type { HandState } from '../src/engine/types';
import { viewFor } from '../src/engine/view';
import { evaluateWithWilds, FIVE_OF_A_KIND } from '../src/engine/wild';
import { exampleJokerRules, exampleSplitStealRules, exampleTaxRules, jokerRanking } from '../src/variant/examples';
import { CFG, chipTotal, chipsAfter, play, runOut, seats, start } from './helpers';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('deck plug point (jokers)', () => {
  it('a joker deck has 53 distinct cards and deals', () => {
    expect(exampleJokerRules.deck()).toHaveLength(53);
    const s = startHand(CFG, seats([500, 500, 500]), 0, { rules: exampleJokerRules });
    expect(s.deck.length + s.players.length * 2).toBe(53);
  });

  it('rejects a supplied deck that does not match the variant', () => {
    expect(() => startHand(CFG, seats([500, 500]), 0, { rules: exampleJokerRules, deck: Array.from({ length: 52 }, (_, i) => i) })).toThrow();
  });
});

describe('ranking plug point (five of a kind)', () => {
  it('four aces plus a joker is five of a kind and beats a royal flush', () => {
    const five = jokerRanking.evaluate([...parseCards('Ac Ad As Ah 2c 3d'), JOKER]);
    const royal = jokerRanking.evaluate(parseCards('As Ks Qs Js Ts 2d 3c'));
    expect(five.category).toBe(FIVE_OF_A_KIND);
    expect(five.score).toBeGreaterThan(royal.score);
    expect(jokerRanking.describe(five)).toBe('Five of a Kind, Aces');
    expect(five.best).toContain(JOKER);
  });

  it('a board joker plays as a different card for each player', () => {
    const board = [...parseCards('Kd 9d 5c 2h'), JOKER];
    const a = evaluateWithWilds([...parseCards('Ad Qd'), ...board]); // joker = any diamond: flush
    const b = evaluateWithWilds([...parseCards('Ks Kh'), ...board]); // joker = K: quads
    expect(jokerRanking.short(a)).toBe('Flush');
    expect(jokerRanking.short(b)).toBe('Four of a Kind');
    expect(a.wilds![JOKER]).not.toBe(b.wilds![JOKER]);
  });

  it('the engine uses the variant ranking at showdown', () => {
    // p0 holds Ah + Joker on an Ac Ad As board: five aces. p1 holds a royal flush.
    let s = start([1000, 1000], 0, ['Ah Jk', 'Ks Qs'], 'Ac Ad As Js Ts', CFG, exampleJokerRules);
    s = play(s, 'call', 'check');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
    expect(s.phase).toBe('complete');
    expect(s.results![0].winners).toEqual(['p0']);
    expect(s.results![0].description).toBe('Five of a Kind, Aces');
  });
});

describe('payout hook (leader tax + carry pot)', () => {
  it('taxes 20% of what the chip leader wins into the next pot', () => {
    // p0 is the leader and wins a 200 pot: taxed 40.
    let s = start([2000, 1000], 0, ['As Ah', '7c 2d'], 'Kd 9h 4s 3c 8d', CFG, exampleTaxRules);
    s = play(s, 'raise 100', 'call');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
    expect(s.carryOut).toBe(40);
    expect(s.players[0].stack).toBe(2000 - 100 + 160);
    expect(s.events.some((e) => e.t === 'note' && e.text.includes('taxed 40'))).toBe(true);
    expect(chipsAfter(s)).toBe(3000);
  });

  it('does not tax a non-leader, and the carry goes into the next hand as dead money', () => {
    let s = start([1000, 2000], 0, ['As Ah', '7c 2d'], 'Kd 9h 4s 3c 8d', CFG, exampleTaxRules, 60);
    expect(s.carryIn).toBe(60);
    s = play(s, 'raise 100', 'call');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
    expect(s.carryOut).toBe(0);
    expect(s.players[0].stack).toBe(1000 - 100 + 260);
    expect(chipsAfter(s)).toBe(3060);
  });

  it('taxes only the side pot the leader wins', () => {
    // p2 (short, 100) has the best hand and wins the main pot; leader p0 wins the side pot.
    let s = start([3000, 1000, 100], 0, ['Kc Kd', 'Qc Qd', 'Ac Ad'], '2s 5h 9c Jd 3h', CFG, exampleTaxRules);
    s = play(s, 'allin', 'call', 'call'); // p0 shoves... order: p0 is button (UTG in 3-handed)
    s = runOut(s);
    while (s.phase === 'betting') s = play(s, 'check');
    s = runOut(s);
    expect(s.phase).toBe('complete');
    const [main, side] = s.results!;
    expect(main.winners).toEqual(['p2']);
    expect(side.winners).toEqual(['p0']);
    const sideGross = side.amount;
    expect(s.carryOut).toBe(Math.floor(sideGross * 0.2));
    expect(chipsAfter(s)).toBe(4100);
  });

  it('rejects a payout hook that creates or destroys chips', () => {
    const bad: Rules = { ...STANDARD_RULES, id: 'bad', adjustPayouts: ({ results }) => ({ results: results.map((r) => ({ ...r, shares: {} })) }) };
    const s = start([1000, 1000], 0, [], '', CFG, bad);
    expect(() => applyAction(s, { type: 'fold' })).toThrow(/conserve/);
  });
});

describe('decision phase (split or steal)', () => {
  /** Heads-up to the river, 100 chips each in. */
  function toRiver(stacks = [1000, 1000]): HandState {
    let s = start(stacks, 0, ['Kh Ks', '7c 2d'], 'Kd 9h 4s 3c 8d', CFG, exampleSplitStealRules);
    s = play(s, 'raise 50', 'call');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
    return s;
  }

  it('opens after river betting with both players pending, choices hidden from the other', () => {
    let s = toRiver();
    expect(s.phase).toBe('decision');
    expect(pendingChoices(s).sort()).toEqual(['p0', 'p1']);
    s = applyChoice(s, 'p1', 'steal');
    const v0 = viewFor(s, 'p0');
    expect(v0.decision!.locked).toEqual(['p1']);
    expect(v0.decision!.visible).toEqual({});
    expect(v0.decision!.mustChoose).toBe(true);
    expect(viewFor(s, 'p1').decision!.visible).toEqual({ p1: 'steal' });
    expect(() => applyChoice(s, 'p1', 'split')).toThrow();
  });

  it('split + split goes to a normal showdown', () => {
    let s = toRiver();
    s = applyChoice(applyChoice(s, 'p0', 'split'), 'p1', 'split');
    expect(s.phase).toBe('complete');
    expect(s.results![0].winners).toEqual(['p0']);
    expect(s.players.map((p) => p.stack)).toEqual([1050, 950]);
  });

  it('a lone stealer takes the pot with no showdown, cards stay hidden', () => {
    let s = toRiver();
    s = applyChoice(applyChoice(s, 'p0', 'split'), 'p1', 'steal');
    expect(s.players.map((p) => p.stack)).toEqual([950, 1050]);
    expect(s.players[1].shown).toBe(false);
    expect(s.carryOut).toBe(0);
  });

  it('both steal: each pays the pot and everything rolls over', () => {
    let s = toRiver();
    s = applyChoice(applyChoice(s, 'p0', 'steal'), 'p1', 'steal');
    // Pot 100: each pays 100, next hand starts with 300 (the spec's example).
    expect(s.players.map((p) => p.stack)).toEqual([850, 850]);
    expect(s.carryOut).toBe(300);
    expect(chipsAfter(s)).toBe(2000);
  });

  it('both steal with a short stack: both pay what the shorter one has', () => {
    let s = toRiver([1000, 120]); // p1 has 70 behind, the pot is 100
    s = applyChoice(applyChoice(s, 'p0', 'steal'), 'p1', 'steal');
    expect(s.players.map((p) => p.stack)).toEqual([880, 0]);
    expect(s.carryOut).toBe(100 + 70 + 70);
    expect(chipsAfter(s)).toBe(1120);
  });

  it('three players at the river: no decision, normal showdown', () => {
    let s = start([1000, 1000, 1000], 0, [], '', CFG, exampleSplitStealRules);
    s = play(s, 'call', 'call', 'check');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check', 'check');
    expect(s.phase).toBe('complete');
  });
});

describe('random play with every hook at once', () => {
  it('600 bot hands: legal moves only and every chip accounted for (carry included)', () => {
    const r = seededRandomInt(2026);
    const rand = () => r(1 << 30) / (1 << 30);
    const rules: Rules = {
      ...exampleJokerRules,
      id: 'all-hooks',
      decisionPhases: exampleSplitStealRules.decisionPhases,
      adjustPayouts: exampleTaxRules.adjustPayouts,
    };
    let stacks = [600, 600, 600, 600];
    let carry = 0;
    let button = 0;
    let decisions = 0;
    const TOTAL = 2400;
    for (let h = 0; h < 600; h++) {
      const ids = stacks.map((st, i) => (st > 0 ? i : -1)).filter((i) => i >= 0);
      if (ids.length < 2) { stacks = [600, 600, 600, 600]; carry = 0; continue; }
      const dealt = ids.map((i) => ({ id: `p${i}`, name: `P${i}`, seat: i, stack: stacks[i] }));
      button = (button + 1) % dealt.length;
      let s = startHand({ smallBlind: 5, bigBlind: 10, ante: 0 }, dealt, button, { rules, rand: r, carryIn: carry });
      expect(chipTotal(s)).toBe(TOTAL);
      while (s.phase !== 'complete') {
        if (s.phase === 'between-streets') s = advanceStreet(s);
        else if (s.phase === 'decision') {
          decisions++;
          for (const id of pendingChoices(s)) s = applyChoice(s, id, rand() < 0.5 ? 'split' : 'steal');
        } else {
          const id = s.players[s.toAct!].id;
          s = applyAction(s, decide({ view: viewFor(s, id), personality: PERSONALITIES[h % PERSONALITIES.length], difficulty: 'easy', rand, rules }));
        }
      }
      expect(chipsAfter(s)).toBe(TOTAL);
      for (const p of s.players) stacks[Number(p.id.slice(1))] = p.stack;
      carry = s.carryOut;
      expect(sum(stacks) + carry).toBe(TOTAL);
    }
    expect(decisions).toBeGreaterThan(5);
  });
});
