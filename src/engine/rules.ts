import type { Card } from './cards';
import { freshDeck } from './deck';
import { describeHand, evaluate, shortHandName, type HandValue } from './evaluator';
import type { HandState, PotResult } from './types';

/**
 * The rule plug points a variant can replace. The engine never hard-codes a deck,
 * a hand ranking, a payout rule or an end-of-hand phase: it asks `state.rules`.
 *
 * Every hook here is pure: it gets read-only state and returns data. The engine
 * checks what comes back (chips are always conserved) and applies it.
 */
export interface Rules {
  /** Unique id. Also used to namespace saved data and the offline cache. */
  id: string;
  /** The unshuffled deck composition. Standard: the 52 cards. Jokers are ids 52+. */
  deck(): Card[];
  ranking: HandRanking;
  /**
   * Phases that run after the river betting closes (or the board runs out) and before
   * the showdown, in order. Each can end the hand its own way or hand on to the next.
   */
  decisionPhases: DecisionPhase[];
  /**
   * Last word on who gets what. Runs once per hand, after winners are known and before
   * any chip is credited: change shares, move chips into the next hand's carry pot, add log notes.
   */
  adjustPayouts?(ctx: PayoutContext): PayoutAdjustment;
}

export interface HandRanking {
  /** Best five-card hand from the given cards (2 hole + 3 to 5 board, may include jokers if the deck has them). */
  evaluate(cards: readonly Card[]): HandValue;
  /** Long description, e.g. "Full House, Kings full of Sevens". */
  describe(v: HandValue): string;
  /** Short name, e.g. "Full House". */
  short(v: HandValue): string;
  /** Every hand type from best to worst, for the in-game cheat sheet. */
  ladder: { name: string; example: string }[];
}

export interface PayoutContext {
  /** The finished hand. Stacks do not include this hand's winnings yet. */
  state: HandState;
  /** Pots with winners and shares already worked out. */
  results: PotResult[];
  /** True if cards were compared; false if everyone folded or a decision phase settled it. */
  showdown: boolean;
}

export interface PayoutAdjustment {
  /** Results with changed `shares` (and `winners` if needed). */
  results: PotResult[];
  /** Chips taken out of the shares and carried to the next hand's pot. */
  carry?: number;
  /** Lines for the hand log, e.g. "Chip leader taxed 40". */
  notes?: string[];
}

export interface DecisionOption {
  id: string;
  label: string;
  /** One line under the button. */
  hint?: string;
  /** Button color: go = green, stop = red, neutral = glass. */
  tone?: 'go' | 'stop' | 'neutral';
}

export interface DecisionPhase {
  id: string;
  /** Banner title, e.g. "Split or Steal?". */
  title: string;
  prompt: string;
  options: DecisionOption[];
  /** Hide every choice until all are locked in, then reveal together. */
  secret: boolean;
  /** Chosen for a player who runs out of time. */
  defaultChoice: string;
  /** Ids of the players who must choose, or null to skip this phase for this hand. */
  trigger(state: HandState): string[] | null;
  /** All choices are in: carry on to the showdown, or settle the hand right here. */
  resolve(state: HandState, choices: Record<string, string>): DecisionOutcome;
}

export type DecisionOutcome =
  | {
      kind: 'showdown';
      note?: string;
    }
  | {
      kind: 'settle';
      /** Chips paid out of the pot, by player id. */
      awards: Record<string, number>;
      /** Chips left in the pot that roll into the next hand. awards + carry must equal the pot. */
      carry?: number;
      /** Extra chips taken from players' stacks into the carry (never more than they have). */
      charges?: Record<string, number>;
      /** Log and banner line, e.g. "Vera steals the pot". */
      note: string;
      /** Players whose hole cards are turned face up. */
      reveal?: string[];
    };

export const STANDARD_LADDER: HandRanking['ladder'] = [
  { name: 'Royal Flush', example: 'A♠ K♠ Q♠ J♠ 10♠' },
  { name: 'Straight Flush', example: '9♥ 8♥ 7♥ 6♥ 5♥' },
  { name: 'Four of a Kind', example: 'Q Q Q Q 7' },
  { name: 'Full House', example: 'K K K 7 7' },
  { name: 'Flush', example: 'A♦ J♦ 8♦ 4♦ 2♦' },
  { name: 'Straight', example: '9 8 7 6 5' },
  { name: 'Three of a Kind', example: '8 8 8 K 3' },
  { name: 'Two Pair', example: 'J J 4 4 A' },
  { name: 'One Pair', example: '10 10 8 6 4' },
  { name: 'High Card', example: 'A J 8 6 4' },
];

export const STANDARD_RANKING: HandRanking = {
  evaluate,
  describe: describeHand,
  short: shortHandName,
  ladder: STANDARD_LADDER,
};

/** Plain No-Limit Texas Hold'em. */
export const STANDARD_RULES: Rules = {
  id: 'holdem',
  deck: freshDeck,
  ranking: STANDARD_RANKING,
  decisionPhases: [],
};
