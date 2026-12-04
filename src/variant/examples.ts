/**
 * Small, tested examples of every plug point. They are NOT finished variants:
 * no UI polish, no tuned bots, no spec edge cases. They exist so each hook has a
 * working reference and a test (tests/variant-hooks.test.ts). Copy what you need.
 */
import { deckWithJokers } from '../engine/deck';
import { describeHand, shortHandName } from '../engine/evaluator';
import { STANDARD_LADDER, STANDARD_RULES, type DecisionPhase, type HandRanking, type Rules } from '../engine/rules';
import type { HandState } from '../engine/types';
import { describeFiveOfAKind, evaluateWithWilds, FIVE_OF_A_KIND } from '../engine/wild';

/** Deck + ranking: one wild joker, and five of a kind above a royal flush. */
export const jokerRanking: HandRanking = {
  evaluate: (cards) => evaluateWithWilds(cards),
  describe: (v) => (v.category === FIVE_OF_A_KIND ? describeFiveOfAKind(v) : describeHand(v)),
  short: (v) => (v.category === FIVE_OF_A_KIND ? 'Five of a Kind' : shortHandName(v)),
  ladder: [{ name: 'Five of a Kind', example: 'A A A A + Joker' }, ...STANDARD_LADDER],
};

export const exampleJokerRules: Rules = {
  ...STANDARD_RULES,
  id: 'example-jokers',
  deck: () => deckWithJokers(1),
  ranking: jokerRanking,
};

/** Pot hook: the chip leader (at hand start) loses 20% of whatever they win into the next pot. */
export const exampleTaxRules: Rules = {
  ...STANDARD_RULES,
  id: 'example-tax',
  adjustPayouts({ state, results }) {
    const top = Math.max(...Object.values(state.startStacks));
    const leaders = new Set(Object.keys(state.startStacks).filter((id) => state.startStacks[id] === top));
    let carry = 0;
    const notes: string[] = [];
    for (const r of results) {
      for (const id of Object.keys(r.shares)) {
        if (!leaders.has(id)) continue;
        const tax = Math.floor(r.shares[id] * 0.2);
        if (tax <= 0) continue;
        r.shares[id] -= tax;
        carry += tax;
        notes.push(`${state.players.find((p) => p.id === id)!.name} (chip leader) is taxed ${tax}`);
      }
    }
    return { results, carry, notes };
  },
};

/** Decision phase: heads-up at the river, both secretly choose split or steal. */
export const splitOrStealPhase: DecisionPhase = {
  id: 'split-steal',
  title: 'Split or Steal?',
  prompt: 'Both split: best hand wins. One steals: they take it all. Both steal: you each pay the pot and it rolls over.',
  options: [
    { id: 'split', label: 'Split', tone: 'go', hint: 'Go to showdown' },
    { id: 'steal', label: 'Steal', tone: 'stop', hint: 'Take it if they split' },
  ],
  secret: true,
  defaultChoice: 'split',
  trigger: (s: HandState) => {
    const live = s.players.filter((p) => !p.folded);
    return live.length === 2 ? live.map((p) => p.id) : null;
  },
  resolve(s, choices) {
    const pot = s.carryIn + s.players.reduce((a, p) => a + p.total, 0);
    const ids = Object.keys(choices);
    const stealers = ids.filter((id) => choices[id] === 'steal');
    const name = (id: string) => s.players.find((p) => p.id === id)!.name;
    if (stealers.length === 0) return { kind: 'showdown', note: 'Both split: showdown' };
    if (stealers.length === 1) return { kind: 'settle', awards: { [stealers[0]]: pot }, note: `${name(stealers[0])} steals the pot` };
    const pay = Math.min(pot, ...ids.map((id) => s.players.find((p) => p.id === id)!.stack));
    return {
      kind: 'settle',
      awards: {},
      carry: pot,
      charges: Object.fromEntries(ids.map((id) => [id, pay])),
      note: `Both steal: each pays ${pay} and the pot rolls over`,
    };
  },
};

export const exampleSplitStealRules: Rules = {
  ...STANDARD_RULES,
  id: 'example-split-steal',
  decisionPhases: [splitOrStealPhase],
};
