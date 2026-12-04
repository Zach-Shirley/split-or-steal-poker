import type { Card } from './cards';
import type { Rules } from './rules';

export type Street = 'preflop' | 'flop' | 'turn' | 'river';

export interface HandConfig {
  smallBlind: number;
  bigBlind: number;
  /** Per-player ante, 0 for none. */
  ante: number;
}

/** A player sitting in for this hand. Order of the array is clockwise seat order. */
export interface HandSeat {
  id: string;
  name: string;
  /** Physical table seat index, for display only. */
  seat: number;
  stack: number;
  /** If true this player shows losing hands at showdown instead of mucking. */
  showLosers?: boolean;
}

export interface PlayerState extends HandSeat {
  hole: Card[];
  /** Chips put in during the current betting round. */
  committed: number;
  /** Chips put in during the whole hand (after refunds). */
  total: number;
  folded: boolean;
  allIn: boolean;
  /** Has taken a voluntary action this betting round (blinds don't count). */
  acted: boolean;
  /** The bet level this player last acted at this round; used for the re-open rule. */
  lastFacedBet: number;
  shown: boolean;
  mucked: boolean;
}

export type ActionType = 'fold' | 'check' | 'call' | 'bet' | 'raise';

export interface PlayerAction {
  type: ActionType;
  /** For bet/raise: the total this player will have committed this round. */
  to?: number;
}

export type HandEvent =
  | { t: 'post'; id: string; kind: 'sb' | 'bb' | 'ante'; amount: number; allIn: boolean }
  | { t: 'action'; id: string; type: ActionType; added: number; to: number; allIn: boolean }
  | { t: 'street'; street: Street; cards: Card[] }
  | { t: 'refund'; id: string; amount: number }
  | { t: 'show'; id: string; cards: Card[]; description: string }
  | { t: 'muck'; id: string }
  | { t: 'award'; id: string; amount: number; pot: number; potName: string; description?: string }
  /** A decision phase opened for these players. */
  | { t: 'decide'; phase: string; ids: string[] }
  /** All choices for a phase, revealed together. */
  | { t: 'reveal'; phase: string; choices: Record<string, string> }
  /** Chips taken from a stack into the carry pot (decision outcome). */
  | { t: 'charge'; id: string; amount: number }
  /** Chips rolling into the next hand's pot. */
  | { t: 'carry'; amount: number }
  /** Free-text log line from a variant hook. */
  | { t: 'note'; text: string };

export interface Pot {
  amount: number;
  eligible: string[];
}

export interface PotResult extends Pot {
  name: string;
  winners: string[];
  /** Chips each winner received from this pot. */
  shares: Record<string, number>;
  /** Description of the winning hand, absent when uncontested. */
  description?: string;
}

export type Phase = 'betting' | 'between-streets' | 'decision' | 'complete';

export interface DecisionState {
  /** Index into rules.decisionPhases. */
  index: number;
  phaseId: string;
  /** Players who must choose. */
  ids: string[];
  /** Choices made so far (hidden from other viewers while the phase is secret). */
  choices: Record<string, string>;
}

export interface HandState {
  /**
   * The variant's rules. A live reference (functions), not data: the engine keeps it
   * across copies and views never include it.
   */
  rules: Rules;
  handNumber: number;
  config: HandConfig;
  players: PlayerState[];
  buttonIdx: number;
  sbIdx: number;
  bbIdx: number;
  deck: Card[];
  burned: Card[];
  board: Card[];
  street: Street;
  phase: Phase;
  /** Index of the player whose turn it is, or null. */
  toAct: number | null;
  /** Highest bet level this round (nominal big blind preflop). */
  currentBet: number;
  /** Size of the last full bet/raise increment this round; the minimum raise. */
  lastFullRaise: number;
  /** Index of the last player to bet or raise on the current round. */
  aggressor: number | null;
  /** True once no further betting is possible and the board runs out face up. */
  runout: boolean;
  events: HandEvent[];
  results: PotResult[] | null;
  /** Stacks when the hand started, before blinds (e.g. to find the chip leader). */
  startStacks: Record<string, number>;
  /** Dead money carried in from the previous hand; part of the main pot. */
  carryIn: number;
  /** Chips rolling into the next hand's pot, set when the hand completes. */
  carryOut: number;
  /** The open decision phase, when phase is 'decision'. */
  decision: DecisionState | null;
}

export interface LegalActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  /** Chips needed to call (already capped at the stack). */
  callAmount: number;
  canRaise: boolean;
  /** "bet" when nobody has bet this round, else "raise". */
  raiseKind: 'bet' | 'raise';
  minRaiseTo: number;
  maxRaiseTo: number;
  /** The player's current committed amount this round. */
  committed: number;
  stack: number;
}
