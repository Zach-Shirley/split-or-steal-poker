import { STANDARD_RULES } from '../engine/rules';
import type { HandState } from '../engine/types';
import type { DecisionPhase } from '../engine/rules';
import type { Variant } from './types';
import { observeHand, resetMemory, stealChoice } from './steal-bot';

/** The chips in the middle: carried money plus everything bet this hand. */
export function potOf(s: HandState): number {
  return s.carryIn + s.players.reduce((a, p) => a + p.total, 0);
}

/**
 * Heads-up on the river: both players secretly choose SPLIT or STEAL.
 *  - split + split: a normal showdown (ties chop as usual)
 *  - one steals:    the stealer takes the whole pot, no showdown, cards stay hidden
 *  - both steal:    each pays the pot again (capped at the smaller stack so it stays fair)
 *                   and everything rolls into the next hand (or a showdown if that would leave nobody with chips)
 * Three or more players on the river: plain Hold'em.
 */
export const splitOrSteal: DecisionPhase = {
  id: 'split-steal',
  title: 'Split or Steal?',
  prompt: 'Both split: best hand wins. One steals: they take everything. Both steal: each pays the pot again and it all rolls over.',
  options: [
    { id: 'split', label: 'Split', tone: 'go', hint: 'Showdown if they split too' },
    { id: 'steal', label: 'Steal', tone: 'stop', hint: 'Take it all if they split' },
  ],
  secret: true,
  defaultChoice: 'split',
  trigger(s) {
    const live = s.players.filter((p) => !p.folded);
    return live.length === 2 ? live.map((p) => p.id) : null;
  },
  resolve(s, choices) {
    const pot = potOf(s);
    const ids = Object.keys(choices);
    const stealers = ids.filter((id) => choices[id] === 'steal');
    const player = (id: string) => s.players.find((p) => p.id === id)!;
    if (stealers.length === 0) return { kind: 'showdown', note: 'Both split: showdown' };
    if (stealers.length === 1) {
      return { kind: 'settle', awards: { [stealers[0]]: pot }, note: `${player(stealers[0]).name} stole the pot` };
    }
    const pay = Math.min(pot, ...ids.map((id) => player(id).stack));
    // Both all-in: nobody has a chip left to pay with, and a carry would have nobody to go to. Settle it on the cards.
    if (ids.every((id) => player(id).stack === 0)) return { kind: 'showdown', note: 'Both tried to steal, but both are all-in: showdown' };
    // Paying would leave every player at the table with nothing, so nobody could win the carry. They still pay, and the cards decide.
    if (s.players.every((p) => p.stack === (ids.includes(p.id) ? pay : 0))) {
      for (const id of ids) {
        const p = player(id);
        p.stack -= pay;
        p.total += pay;
        s.events.push({ t: 'charge', id, amount: pay });
      }
      return { kind: 'showdown', note: `Both stole! Each pays their last ${pay}, so the cards decide: showdown` };
    }
    return {
      kind: 'settle',
      awards: {},
      carry: pot,
      charges: Object.fromEntries(ids.map((id) => [id, pay])),
      note: `Both stole! Each pays ${pay} more and it all rolls into the next hand`,
    };
  },
};

export const splitOrStealRules = {
  ...STANDARD_RULES,
  id: 'split-or-steal-poker',
  decisionPhases: [splitOrSteal],
};

export const splitOrStealPoker: Variant = {
  rules: splitOrStealRules,
  name: 'Split or Steal Poker',
  tagline: 'Heads-up on the river, you both secretly choose: split or steal.',
  howToPlay: [
    'It is No-Limit Hold\'em until two players are left on the river.',
    'Then both choose in secret, SPLIT or STEAL, and the choices are revealed together.',
    'Both split: a normal showdown, best hand wins.',
    'One steals: the stealer takes the whole pot, even with nothing. No cards are shown.',
    'Both steal: each pays the size of the pot again. All of it rolls into the next hand.',
    'If a stack is smaller than the pot, both pay only what the shorter stack has. If paying would leave nobody with chips, it is a showdown for everything.',
    'Three or more on the river: a normal showdown, no choice.',
    'You have 20 seconds to choose. Running out of time means SPLIT.',
  ],
  feltLabel: 'SPLIT OR STEAL',
  seats: { min: 2, max: 6 },
  bots: {
    choose: stealChoice,
    observe: observeHand,
    newGame: resetMemory,
  },
};
