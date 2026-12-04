import type { Card } from '../engine/cards';
import type { PlayerAction } from '../engine/types';
import type { DecisionView, TableView } from '../engine/view';
import { STANDARD_RULES, type Rules } from '../engine/rules';
import { chenScore, estimateEquity } from './equity';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface Personality {
  /** Short label shown at the table, e.g. "Tight-aggressive". */
  style: string;
  /** Added to the preflop thresholds: positive plays fewer hands. */
  tightness: number;
  /** 0..1: how often a playable hand bets/raises instead of calling. */
  aggression: number;
  /** 0..1: how often to bluff with weak hands when checked to. */
  bluff: number;
  /** 0..1: willingness to call down with marginal hands. */
  stickiness: number;
}

export const PERSONALITIES: Personality[] = [
  { style: 'Tight-aggressive', tightness: 1, aggression: 0.7, bluff: 0.12, stickiness: 0.3 },
  { style: 'Loose-aggressive', tightness: -2, aggression: 0.75, bluff: 0.25, stickiness: 0.4 },
  { style: 'Tight-passive', tightness: 2, aggression: 0.25, bluff: 0.04, stickiness: 0.45 },
  { style: 'Calling station', tightness: -2.5, aggression: 0.2, bluff: 0.05, stickiness: 0.85 },
  { style: 'Balanced', tightness: 0, aggression: 0.5, bluff: 0.15, stickiness: 0.4 },
  { style: 'Maniac', tightness: -4, aggression: 0.9, bluff: 0.4, stickiness: 0.5 },
];

const ITERATIONS: Record<Difficulty, number> = { easy: 120, medium: 350, hard: 700 };
/** Random decision noise: easy bots misplay more often. */
const NOISE: Record<Difficulty, number> = { easy: 0.12, medium: 0.05, hard: 0.02 };

const OPEN_THRESHOLD: Record<string, number> = {
  UTG: 9, 'UTG+1': 9, MP: 8, LJ: 8, HJ: 7.5, CO: 7, BTN: 6, SB: 7, BB: 7, 'BTN/SB': 6,
};

export interface BotContext {
  view: TableView;
  personality: Personality;
  difficulty: Difficulty;
  rand?: () => number;
  /** The variant's rules, so equity uses its deck and ranking. Default: plain Hold'em. */
  rules?: Rules;
}

export interface ChoiceContext extends BotContext {
  decision: DecisionView;
}

/**
 * Fallback for a decision phase the variant gave no bot logic for: the phase's
 * default choice. Variants override this with `bots.choose`.
 */
export function chooseDefault({ decision }: ChoiceContext): string {
  return decision.defaultChoice;
}

/** Choose a legal action for the bot whose turn it is, from its own view only. */
export function decide({ view, personality: P, difficulty, rand = Math.random, rules = STANDARD_RULES }: BotContext): PlayerAction {
  const la = view.legal;
  if (!la) throw new Error('Bot asked to act out of turn');
  const me = view.players.find((p) => p.id === view.viewerId)!;
  const hole = me.hole as Card[];
  const bb = view.config.bigBlind;
  const pot = view.pot;
  const toCall = la.callAmount;
  const opponents = view.players.filter((p) => p.id !== me.id && !p.folded).length;
  const noise = NOISE[difficulty];

  const check = (): PlayerAction => (la.canCheck ? { type: 'check' } : { type: 'fold' });
  const call = (): PlayerAction => (la.canCall ? { type: 'call' } : { type: 'check' });
  const raiseTo = (to: number): PlayerAction => {
    if (!la.canRaise) return la.canCall ? { type: 'call' } : { type: 'check' };
    // People bet round numbers: snap to the small blind (or the big blind for bigger bets).
    const step = to > bb * 20 ? bb : Math.max(1, view.config.smallBlind);
    const rounded = Math.round(to / step) * step;
    const amt = Math.max(la.minRaiseTo, Math.min(la.maxRaiseTo, rounded));
    // Shove if the raise would leave a tiny stack behind.
    const final = la.maxRaiseTo - amt < bb * 2 ? la.maxRaiseTo : amt;
    return { type: la.raiseKind, to: final };
  };

  // Occasional random mistakes, scaled by difficulty.
  if (rand() < noise) {
    const r = rand();
    if (r < 0.5) return la.canCheck ? { type: 'check' } : { type: 'call' };
    if (r < 0.8) return check();
    return raiseTo(la.minRaiseTo);
  }

  if (view.street === 'preflop') {
    const score = chenScore(hole[0], hole[1]) + (rand() - 0.5) * 2 * (difficulty === 'easy' ? 1.5 : 0.7);
    const facingRaise = view.currentBet > bb;
    const effBB = (me.stack + me.committed) / bb;
    const openNeed = (OPEN_THRESHOLD[me.position] ?? 8) + P.tightness;
    if (!facingRaise) {
      // Unopened or limped pot.
      if (score >= openNeed) {
        if (effBB <= 12 && score >= openNeed + 1) return raiseTo(la.maxRaiseTo);
        const limpers = view.players.filter((p) => p.committed === bb && p.id !== me.id && p.position !== 'BB').length;
        if (score >= openNeed + 3 || rand() < 0.35 + P.aggression * 0.65) return raiseTo(bb * (2.5 + rand() * 0.5) + limpers * bb);
        return call();
      }
      if (la.canCheck) return { type: 'check' };
      // Loose players limp or complete the small blind with marginal hands.
      if (score >= openNeed - 2 - P.stickiness * 2 && toCall <= bb) return call();
      return { type: 'fold' };
    }
    // Facing a raise.
    const raiseBB = view.currentBet / bb;
    const threeBetNeed = 11.5 + P.tightness * 0.7 - P.aggression;
    const callNeed = 7.5 + P.tightness + Math.min(4, raiseBB / 4) - P.stickiness * 2;
    if (score >= threeBetNeed) {
      if (score >= 16 || effBB <= 20) return raiseTo(la.maxRaiseTo);
      return raiseTo(view.currentBet * (2.8 + rand() * 0.6));
    }
    if (score >= callNeed && toCall <= me.stack) return call();
    if (score >= callNeed - 1.5 && toCall / (pot + toCall) < 0.25) return call();
    return la.canCheck ? { type: 'check' } : { type: 'fold' };
  }

  // Postflop: equity versus random hands, discounted when facing heavy betting.
  const eq = estimateEquity(hole, view.board, opponents, ITERATIONS[difficulty], rand, rules).equity;
  const betFrac = pot > 0 ? toCall / pot : 0;
  const readDiscount = difficulty === 'easy' ? 0 : Math.min(0.25, betFrac * (difficulty === 'hard' ? 0.25 : 0.15));
  const adj = eq - readDiscount;
  const strong = 0.55 + 0.1 * (opponents - 1) * 0.5;

  if (toCall === 0) {
    if (adj > strong && rand() < 0.45 + P.aggression * 0.55) return raiseTo(pot * (0.5 + rand() * 0.3));
    if (adj < 0.35 && opponents <= 2 && rand() < P.bluff) return raiseTo(pot * (0.4 + rand() * 0.3));
    return { type: 'check' };
  }
  const potOdds = toCall / (pot + toCall);
  if (adj > strong + 0.15 && rand() < P.aggression) return raiseTo(view.currentBet * 2.5 + pot * 0.3);
  const margin = 0.04 - P.stickiness * 0.08;
  if (adj > potOdds + margin) return call();
  return { type: 'fold' };
}

/** Rough "how long a person would think" delay for the UI, in ms. */
export function thinkTime(rand = Math.random): number {
  return 450 + rand() * 900;
}
