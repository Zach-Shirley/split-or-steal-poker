import { beforeEach, describe, expect, it } from 'vitest';
import { PERSONALITIES, type ChoiceContext, type Personality } from '../src/bots/bot';
import { seededRandomInt } from '../src/engine/deck';
import { advanceStreet, applyAction, applyChoice, pendingChoices, startHand } from '../src/engine/hand';
import type { HandState, PlayerAction } from '../src/engine/types';
import { viewFor } from '../src/engine/view';
import { observeHand, readOn, riverAggression, resetMemory, stealChoice, stealProbability } from '../src/variant/steal-bot';
import { splitOrSteal, splitOrStealPoker, splitOrStealRules as RULES } from '../src/variant/split-or-steal';
import { VARIANT } from '../src/variant';
import { describeEvents } from '../src/ui/format';
import { CFG, chipsAfter, chipTotal, play, start } from './helpers';

const STRONG = 'Kh Ks'; // trip kings on the board below
const WEAK = '7c 2d';   // nothing
const BOARD = 'Kd 9h 4s 3c 8d';

/** Heads-up to the river. Each puts in 50 unless told otherwise, so the pot is 100. */
function toRiver(stacks = [1000, 1000], holes = [STRONG, WEAK], board = BOARD, carryIn = 0): HandState {
  let s = start(stacks, 0, holes, board, CFG, RULES, carryIn);
  s = play(s, 'raise 50', 'call');
  for (let k = 0; k < 3; k++) s = play(s, 'check', 'check');
  return s;
}
/** Drive a hand: `pick(state, id)` returns the action for whoever is up. Stops at a decision or the end. */
function drive(s: HandState, pick: (s: HandState, id: string) => PlayerAction): HandState {
  while (s.phase === 'betting' || s.phase === 'between-streets') {
    if (s.phase === 'between-streets') { s = advanceStreet(s); continue; }
    s = applyAction(s, pick(s, s.players[s.toAct!].id));
  }
  return s;
}
const passive = (s: HandState, id: string): PlayerAction => (viewFor(s, id).legal!.canCheck ? { type: 'check' } : { type: 'call' });
const choose = (s: HandState, a: string, b: string) => applyChoice(applyChoice(s, 'p0', a), 'p1', b);
const stacksOf = (s: HandState) => s.players.map((p) => p.stack);

beforeEach(() => resetMemory());

describe('Split or Steal: the variant is wired in', () => {
  it('is the active variant, with its own save namespace and a split default', () => {
    expect(VARIANT).toBe(splitOrStealPoker);
    expect(RULES.id).toBe('split-or-steal-poker');
    expect(splitOrSteal.defaultChoice).toBe('split'); // what a timeout picks
    expect(splitOrSteal.options.map((o) => o.id)).toEqual(['split', 'steal']);
  });
});

describe('Split or Steal: when the choice happens', () => {
  it('opens for exactly two players on the river, choices hidden', () => {
    const s = toRiver();
    expect(s.phase).toBe('decision');
    expect(s.street).toBe('river');
    expect(pendingChoices(s).sort()).toEqual(['p0', 'p1']);
    const mid = applyChoice(s, 'p1', 'steal');
    expect(viewFor(mid, 'p0').decision!.visible).toEqual({});
    expect(viewFor(mid, 'p1').decision!.visible).toEqual({ p1: 'steal' });
  });

  it('heads-up earlier does not trigger it: one of three folds on the flop, the choice waits for the river', () => {
    const start3 = () => start([1000, 1000, 1000], 0, [STRONG, WEAK, 'Qh Jh'], BOARD, CFG, RULES);
    let flop = 0;
    const streets: string[] = [];
    const s = drive(start3(), (st, id) => {
      streets.push(st.street);
      if (st.street === 'flop') { flop++; return flop === 1 ? { type: 'bet', to: 20 } : flop === 2 ? { type: 'fold' } : { type: 'call' }; }
      return passive(st, id);
    });
    expect(flop).toBe(3);
    expect(streets).toContain('turn'); // betting went on after the flop with no choice in between
    expect(s.phase).toBe('decision');
    expect(s.street).toBe('river');
    expect(pendingChoices(s)).toHaveLength(2);
  });

  it('three on the river: plain Hold\'em showdown, no choice', () => {
    let s = start([1000, 1000, 1000], 0, [STRONG, WEAK, 'Qh Jh'], BOARD, CFG, RULES);
    s = play(s, 'call', 'call', 'check');
    for (let k = 0; k < 3; k++) s = play(s, 'check', 'check', 'check');
    expect(s.phase).toBe('complete');
    expect(s.results![0].winners).toEqual(['p0']);
  });

  it('three reach the river and one folds to a river bet: the last two get the choice', () => {
    let step = 0;
    const s = drive(start([1000, 1000, 1000], 0, [STRONG, WEAK, 'Qh Jh'], BOARD, CFG, RULES), (st, id) => {
      if (st.street !== 'river') return passive(st, id);
      step++;
      if (step === 1) return { type: 'bet', to: 40 }; // first to act bets
      if (step === 2) return { type: 'call' };
      return { type: 'fold' };
    });
    expect(s.phase).toBe('decision');
    expect(pendingChoices(s)).toHaveLength(2);
    expect(s.players.filter((p) => p.folded)).toHaveLength(1);
  });

  it('a fold before the river ends the hand with no choice', () => {
    const s = play(start([1000, 1000], 0, [STRONG, WEAK], BOARD, CFG, RULES), 'raise 50', 'fold');
    expect(s.phase).toBe('complete');
  });
});

describe('Split or Steal: the four outcomes', () => {
  it('split + split: normal showdown, the better hand wins', () => {
    const s = choose(toRiver(), 'split', 'split');
    expect(s.phase).toBe('complete');
    expect(s.results![0].winners).toEqual(['p0']);
    expect(stacksOf(s)).toEqual([1050, 950]);
    expect(s.carryOut).toBe(0);
  });

  it('split + split: the worse hand loses even when it bluffed nothing (split is not a chop)', () => {
    const s = choose(toRiver([1000, 1000], [WEAK, STRONG]), 'split', 'split');
    expect(s.results![0].winners).toEqual(['p1']);
    expect(stacksOf(s)).toEqual([950, 1050]);
  });

  it('split + split: a tied board chops the pot', () => {
    const s = choose(toRiver([1000, 1000], ['2c 3d', '2d 3c'], 'As Ks Qs Js Ts'), 'split', 'split');
    expect(stacksOf(s)).toEqual([1000, 1000]);
    expect(s.results![0].winners.sort()).toEqual(['p0', 'p1']);
  });

  it('one steals (second player): the stealer takes the whole pot with a worse hand, cards stay hidden', () => {
    const s = choose(toRiver(), 'split', 'steal');
    expect(stacksOf(s)).toEqual([950, 1050]);
    expect(s.players.every((p) => !p.shown)).toBe(true);
    expect(s.carryOut).toBe(0);
    expect(chipsAfter(s)).toBe(2000);
  });

  it('one steals (first player): the stealer wins even holding the best hand', () => {
    const s = choose(toRiver(), 'steal', 'split');
    expect(stacksOf(s)).toEqual([1050, 950]);
    expect(s.players.every((p) => !p.shown)).toBe(true);
  });

  it('both steal: each pays the pot again, all of it rolls over (100 pot, -100 each, 300 next)', () => {
    const s = choose(toRiver(), 'steal', 'steal');
    expect(stacksOf(s)).toEqual([850, 850]);
    expect(s.carryOut).toBe(300);
    expect(chipsAfter(s)).toBe(2000);
    // the cards are not compared at all
    expect(s.results!.every((r) => r.winners.length === 0)).toBe(true);
  });

  it('choices may arrive in either order', () => {
    const s = applyChoice(applyChoice(toRiver(), 'p1', 'steal'), 'p0', 'steal');
    expect(s.carryOut).toBe(300);
  });
});

describe('Split or Steal: short stacks', () => {
  it('both steal with one short stack: both pay what the shorter stack has', () => {
    const s = choose(toRiver([1000, 120]), 'steal', 'steal'); // p1 has 70 behind, pot 100
    expect(stacksOf(s)).toEqual([880, 0]);
    expect(s.carryOut).toBe(100 + 70 + 70);
    expect(chipsAfter(s)).toBe(1120);
  });

  it('both steal against an opponent who is all-in: nobody pays extra, the pot rolls to the player with chips', () => {
    // p1 shoves the whole 120 preflop and p0 calls: both reach the river, p1 has 0 behind.
    let s = start([1000, 120], 0, [STRONG, WEAK], BOARD, CFG, RULES);
    s = play(s, 'allin', 'call');
    while (s.phase === 'between-streets') s = advanceStreet(s);
    expect(s.phase).toBe('decision');
    s = choose(s, 'steal', 'steal');
    expect(stacksOf(s)).toEqual([880, 0]);
    expect(s.carryOut).toBe(240);
    expect(chipsAfter(s)).toBe(1120);
  });

  it('all-in before the river, heads-up: the choice still happens on the river, steal vs split', () => {
    let s = start([1000, 120], 0, [STRONG, WEAK], BOARD, CFG, RULES);
    s = play(s, 'allin', 'call');
    while (s.phase === 'between-streets') s = advanceStreet(s);
    expect(s.phase).toBe('decision');
    const stolen = choose(s, 'split', 'steal'); // the short stack steals with nothing
    expect(stacksOf(stolen)).toEqual([880, 240]);
    expect(chipsAfter(stolen)).toBe(1120);
  });

  it('both all-in and both steal: nothing to pay and nobody to carry to, so it goes to showdown', () => {
    let s = start([120, 120], 0, [STRONG, WEAK], BOARD, CFG, RULES);
    s = play(s, 'allin', 'call');
    while (s.phase === 'between-streets') s = advanceStreet(s);
    expect(s.phase).toBe('decision');
    s = choose(s, 'steal', 'steal');
    expect(s.phase).toBe('complete');
    expect(s.carryOut).toBe(0);
    expect(stacksOf(s)).toEqual([240, 0]);
  });

  it('both steal and paying would leave nobody with chips: both pay, then the cards decide', () => {
    const s = choose(toRiver([120, 120]), 'steal', 'steal'); // 70 behind each, pot 100
    expect(s.phase).toBe('complete');
    expect(s.carryOut).toBe(0);
    expect(stacksOf(s)).toEqual([240, 0]);
    expect(s.events.filter((e) => e.t === 'charge').map((e) => e.t === 'charge' && e.amount)).toEqual([70, 70]);
    const log = describeEvents(s.events, (id) => id).map((l) => l.text);
    expect(log).toContain('p0 pays 70 into the pot');
  });

  it('the same double steal with a third player holding chips still rolls over', () => {
    let s = start([120, 120, 500], 2, [STRONG, WEAK, 'Qh Jh'], BOARD, CFG, RULES);
    s = drive(s, (h, id) => (id === 'p2' ? { type: 'fold' } : passive(h, id)));
    const pot = chipTotal(s) - stacksOf(s).reduce((a, b) => a + b, 0);
    s.players[0].stack = s.players[1].stack = pot; // exactly the pot behind, so both pay everything
    s = choose(s, 'steal', 'steal');
    expect(stacksOf(s)).toEqual([0, 0, 500]);
    expect(s.carryOut).toBe(pot * 3);
  });

  it('both all-in, one steals: the stealer takes everything', () => {
    let s = start([120, 120], 0, [STRONG, WEAK], BOARD, CFG, RULES);
    s = play(s, 'allin', 'call');
    while (s.phase === 'between-streets') s = advanceStreet(s);
    s = choose(s, 'split', 'steal');
    expect(stacksOf(s)).toEqual([0, 240]);
  });

  it('a stack of exactly the pot pays the whole pot', () => {
    const s = choose(toRiver([1000, 150]), 'steal', 'steal'); // p1 has 100 behind = the pot
    expect(stacksOf(s)).toEqual([850, 0]);
    expect(s.carryOut).toBe(300);
  });
});

describe('Split or Steal: the carry', () => {
  it('a carried pot sits in the next hand as dead money and the penalty is sized on it', () => {
    const first = choose(toRiver(), 'steal', 'steal');
    expect(first.carryOut).toBe(300);
    // next hand: stacks 850/850, carry 300, same action: 100 more bets -> pot 400
    const s = toRiver([850, 850], [STRONG, WEAK], BOARD, first.carryOut);
    expect(chipTotal(s)).toBe(2000);
    const done = choose(s, 'split', 'steal');
    // 400 in the pot (300 carried + 100 bet): the stealer takes all of it
    expect(stacksOf(done)).toEqual([800, 1200]);
    expect(chipsAfter(done)).toBe(2000);
  });

  it('repeated double steals grow the carry: 100 -> 300 -> 700 -> ...', () => {
    let carry = 0;
    let stacks = [2000, 2000];
    const seen: number[] = [];
    for (let k = 0; k < 3; k++) {
      let s = toRiver(stacks, [STRONG, WEAK], BOARD, carry);
      s = choose(s, 'steal', 'steal');
      stacks = stacksOf(s);
      carry = s.carryOut;
      seen.push(carry);
      expect(carry + stacks[0] + stacks[1]).toBe(4000);
    }
    expect(seen[0]).toBe(300);
    expect(seen[1]).toBeGreaterThan(seen[0]);
    expect(seen[2]).toBeGreaterThan(seen[1]);
  });

  it('a carry is won by whoever takes the next pot, and a fold-out pays them the carry too', () => {
    const s = start([850, 850], 0, [STRONG, WEAK], BOARD, CFG, RULES, 300);
    const done = play(s, 'raise 30', 'fold');
    expect(done.phase).toBe('complete');
    expect(stacksOf(done)[0]).toBe(850 + 300 + 10); // wins the blinds + the carry
    expect(chipsAfter(done)).toBe(2000);
  });
});

describe('Split or Steal: the bots', () => {
  const personality = (style: string): Personality => PERSONALITIES.find((p) => p.style === style)!;
  function ctxFor(id: 'p0' | 'p1', opts: { stacks?: number[]; holes?: string[]; style?: string; difficulty?: ChoiceContext['difficulty']; board?: string } = {}): ChoiceContext {
    const s = toRiver(opts.stacks ?? [1000, 1000], opts.holes ?? [STRONG, WEAK], opts.board ?? BOARD);
    const view = viewFor(s, id);
    return {
      view, decision: view.decision!, personality: personality(opts.style ?? 'Balanced'),
      difficulty: opts.difficulty ?? 'hard', rules: RULES, rand: () => 0.5,
    };
  }

  it('always returns a legal option', () => {
    for (const id of ['p0', 'p1'] as const) expect(['split', 'steal']).toContain(stealChoice(ctxFor(id)));
  });

  it('probabilities stay inside 0..1 for every personality and level', () => {
    for (const p of PERSONALITIES) for (const d of ['easy', 'medium', 'hard'] as const) {
      const prob = stealProbability({ ...ctxFor('p0'), personality: p, difficulty: d });
      expect(prob).toBeGreaterThan(0);
      expect(prob).toBeLessThan(1);
    }
  });

  it('a hopeless hand steals far more than a monster', () => {
    const monster = stealProbability(ctxFor('p0'));
    const hopeless = stealProbability(ctxFor('p1'));
    expect(hopeless).toBeGreaterThan(monster + 0.2);
  });

  it('backstabbing styles steal more than honest ones', () => {
    const maniac = stealProbability(ctxFor('p1', { style: 'Maniac' }));
    const rock = stealProbability(ctxFor('p1', { style: 'Tight-passive' }));
    expect(maniac).toBeGreaterThan(rock);
  });

  it('a stack that the penalty would cripple is afraid to steal', () => {
    const deep = stealProbability(ctxFor('p1', { stacks: [1000, 1000] }));
    const short = stealProbability(ctxFor('p1', { stacks: [1000, 110] })); // 60 behind, pot 100
    expect(short).toBeLessThan(deep);
  });

  it('remembers what each opponent did: betrayal breeds revenge, getting caught makes a bot flinch', () => {
    const base = stealProbability(ctxFor('p0'));
    splitStolen('split', 'steal'); // p0 split, p1 stole
    const revenge = stealProbability(ctxFor('p0'));
    expect(revenge).toBeGreaterThan(base);
    expect(readOn('p0', 'p1')).toEqual({ rounds: 1, steals: 1, last: 'steal' });
    resetMemory();
    splitStolen('steal', 'steal'); // both stole: p0 got burned
    const burned = stealProbability(ctxFor('p0'));
    expect(burned).toBeLessThan(revenge);
  });

  it('tit-for-tat: a known stealer gets stolen from, a proven honest player is trusted by a strong hand', () => {
    const base = stealProbability(ctxFor('p0'));
    for (let k = 0; k < 3; k++) splitStolen('steal', 'steal');
    const vsStealer = stealProbability(ctxFor('p0'));
    resetMemory();
    for (let k = 0; k < 3; k++) splitStolen('split', 'split');
    const vsHonest = stealProbability(ctxFor('p0'));
    expect(vsStealer).toBeGreaterThan(base);
    expect(vsHonest).toBeLessThan(base);
  });

  it('easy bots lean on history less than hard bots', () => {
    for (let k = 0; k < 3; k++) splitStolen('split', 'steal');
    const easy = stealProbability(ctxFor('p0', { difficulty: 'easy' }));
    const hard = stealProbability(ctxFor('p0', { difficulty: 'hard' }));
    expect(hard).toBeGreaterThan(easy - 0.05); // history counts at least as much when hard
  });

  it('a hard bot steals from a habitual stealer; an easy bot does not go that far', () => {
    for (let k = 0; k < 3; k++) splitStolen('split', 'steal');
    expect(stealProbability(ctxFor('p0', { difficulty: 'hard' }))).toBeGreaterThanOrEqual(0.8);
    expect(stealProbability(ctxFor('p0', { difficulty: 'easy' }))).toBeLessThan(0.8);
  });

  it('never certain: probabilities stay between 0.1 and 0.9 whatever the read', () => {
    for (let k = 0; k < 6; k++) splitStolen('split', 'steal');
    for (const id of ['p0', 'p1'] as const) {
      const p = stealProbability(ctxFor(id, { difficulty: 'hard' }));
      expect(p).toBeGreaterThanOrEqual(0.1);
      expect(p).toBeLessThanOrEqual(0.9);
    }
  });

  it('reads the river betting: counts what each player put in on the river street only', () => {
    const riverHand = (bet: boolean) => {
      let st = play(start([1000, 1000], 0, [STRONG, WEAK], BOARD, CFG, RULES), 'raise 50', 'call', 'check', 'check', 'check', 'check');
      st = bet ? play(st, 'bet 300', 'call') : play(st, 'check', 'check');
      return st;
    };
    const bet = riverHand(true);
    const quiet = riverHand(false);
    expect(bet.phase).toBe('decision');
    const betterId = bet.events.filter((e) => e.t === 'action').at(-2) as { id: string };
    expect(riverAggression(bet.events, betterId.id)).toBe(300);
    const caller = betterId.id === 'p0' ? 'p1' : 'p0';
    expect(riverAggression(bet.events, caller)).toBe(300); // the call counts too
    expect(riverAggression(quiet.events, 'p0')).toBe(0);
    expect(riverAggression(quiet.events, 'p1')).toBe(0);
  });

  it('new games clear the memory', () => {
    splitStolen('split', 'steal');
    expect(readOn('p0', 'p1')).toBeDefined();
    splitOrStealPoker.bots!.newGame!();
    expect(readOn('p0', 'p1')).toBeUndefined();
  });

  /** Play a river decision to the end and show it to the memory. */
  function splitStolen(a: string, b: string): boolean {
    const s = choose(toRiver(), a, b);
    observeHand(s);
    return true;
  }
});

describe('Split or Steal: bots playing it out', () => {
  it('500 hands of bots using the real choose logic: every chip is accounted for and both outcomes happen', () => {
    const r = seededRandomInt(77);
    const rand = () => r(1 << 30) / (1 << 30);
    const TOTAL = 3 * 600;
    let stacks = [600, 600, 600];
    let carry = 0;
    let button = 0;
    const counts = { showdown: 0, steal: 0, double: 0 };
    for (let h = 0; h < 500; h++) {
      const ids = stacks.map((st, i) => (st > 0 ? i : -1)).filter((i) => i >= 0);
      if (ids.length < 2) { stacks = [600, 600, 600]; carry = 0; continue; }
      const dealt = ids.map((i) => ({ id: `p${i}`, name: `P${i}`, seat: i, stack: stacks[i] }));
      button = (button + 1) % dealt.length;
      let s = startHand(CFG, dealt, button, { rules: RULES, rand: r, carryIn: carry });
      while (s.phase !== 'complete') {
        if (s.phase === 'between-streets') s = advanceStreet(s);
        else if (s.phase === 'decision') {
          for (const id of pendingChoices(s)) {
            const view = viewFor(s, id);
            const i = Number(id.slice(1));
            s = applyChoice(s, id, stealChoice({ view, decision: view.decision!, personality: PERSONALITIES[i % 6], difficulty: (['easy', 'medium', 'hard'] as const)[i % 3], rules: RULES, rand }));
          }
        } else {
          // mostly call down, sometimes fold or bet, so heads-up rivers come up often
          const la = viewFor(s, s.players[s.toAct!].id).legal!;
          const x = rand();
          if (!la.canCheck && x < 0.3) s = applyAction(s, { type: 'fold' });
          else if (la.canRaise && x > 0.9) s = applyAction(s, { type: la.raiseKind, to: la.minRaiseTo });
          else s = applyAction(s, la.canCheck ? { type: 'check' } : { type: 'call' });
        }
      }
      observeHand(s);
      const reveal = s.events.find((e) => e.t === 'reveal');
      if (reveal && reveal.t === 'reveal') {
        const n = Object.values(reveal.choices).filter((c) => c === 'steal').length;
        if (n === 0) counts.showdown++; else if (n === 1) counts.steal++; else counts.double++;
      }
      expect(chipsAfter(s)).toBe(TOTAL);
      for (const p of s.players) stacks[Number(p.id.slice(1))] = p.stack;
      carry = s.carryOut;
      expect(stacks.reduce((a, b) => a + b, 0) + carry).toBe(TOTAL);
    }
    expect(counts.showdown).toBeGreaterThan(0);
    expect(counts.steal).toBeGreaterThan(0);
    expect(counts.double).toBeGreaterThan(0);
  });
});
