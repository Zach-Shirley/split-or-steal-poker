import type { Card } from './cards';
import { collectedPot, legalActions, pendingChoices, potTotal } from './hand';
import type { DecisionOption } from './rules';
import type { HandConfig, HandEvent, HandState, LegalActions, Phase, PotResult, Street } from './types';

/** Position names counted from the button. The seats after the blinds take the last k of this list. */
const LATE_POSITIONS = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO'];

/** Position label for each player index (clockwise array), e.g. BTN, SB, BB, UTG, HJ, CO. */
export function positionLabels(n: number, buttonIdx: number): string[] {
  const labels = new Array<string>(n);
  if (n === 2) {
    labels[buttonIdx] = 'BTN/SB';
    labels[(buttonIdx + 1) % 2] = 'BB';
    return labels;
  }
  labels[buttonIdx] = 'BTN';
  labels[(buttonIdx + 1) % n] = 'SB';
  labels[(buttonIdx + 2) % n] = 'BB';
  const k = n - 3;
  const rest = LATE_POSITIONS.slice(LATE_POSITIONS.length - k);
  if (rest.length) rest[0] = 'UTG';
  for (let j = 0; j < k; j++) labels[(buttonIdx + 3 + j) % n] = rest[j];
  return labels;
}

export interface PlayerView {
  id: string;
  name: string;
  seat: number;
  stack: number;
  committed: number;
  total: number;
  folded: boolean;
  allIn: boolean;
  /** null = face-down card this viewer may not see. */
  hole: (Card | null)[];
  shown: boolean;
  mucked: boolean;
  position: string;
}

/** What a viewer may see of an open decision phase. */
export interface DecisionView {
  phaseId: string;
  title: string;
  prompt: string;
  options: DecisionOption[];
  secret: boolean;
  /** Used when a player runs out of time, and by bots with no logic for this phase. */
  defaultChoice: string;
  /** Everyone who must choose. */
  ids: string[];
  /** Who has locked in (choices themselves hidden while secret). */
  locked: string[];
  /** Choices this viewer may see: all of them if not secret, else only their own. */
  visible: Record<string, string>;
  /** True when the viewer still owes a choice. */
  mustChoose: boolean;
}

/**
 * Everything one viewer is allowed to know. This is the boundary a future
 * multiplayer server would send over the network: no deck, no hidden cards.
 */
export interface TableView {
  viewerId: string | null;
  handNumber: number;
  config: HandConfig;
  players: PlayerView[];
  buttonId: string;
  board: Card[];
  street: Street;
  phase: Phase;
  toActId: string | null;
  pot: number;
  collectedPot: number;
  /** Dead money carried in from the last hand (already counted in pot). */
  carryIn: number;
  /** Chips rolling into the next hand, once complete. */
  carryOut: number;
  decision: DecisionView | null;
  currentBet: number;
  runout: boolean;
  /** Present only when it is the viewer's turn. */
  legal: LegalActions | null;
  events: HandEvent[];
  results: PotResult[] | null;
}

export function viewFor(s: HandState, viewerId: string | null, revealAll = false): TableView {
  const labels = positionLabels(s.players.length, s.buttonIdx);
  const toActId = s.toAct === null ? null : s.players[s.toAct].id;
  return {
    viewerId,
    handNumber: s.handNumber,
    config: s.config,
    players: s.players.map((p, i) => ({
      id: p.id, name: p.name, seat: p.seat, stack: p.stack, committed: p.committed, total: p.total,
      folded: p.folded, allIn: p.allIn, shown: p.shown, mucked: p.mucked, position: labels[i],
      hole: p.hole.map((c) => (revealAll || p.id === viewerId || p.shown ? c : null)),
    })),
    buttonId: s.players[s.buttonIdx].id,
    board: s.board.slice(),
    street: s.street,
    phase: s.phase,
    toActId,
    pot: potTotal(s),
    collectedPot: collectedPot(s),
    carryIn: s.carryIn,
    carryOut: s.carryOut,
    decision: decisionView(s, viewerId),
    currentBet: s.currentBet,
    runout: s.runout,
    legal: toActId !== null && toActId === viewerId ? legalActions(s) : null,
    // Show events never leak hole cards of mucked players.
    events: s.events.slice(),
    results: s.results,
  };
}

function decisionView(s: HandState, viewerId: string | null): DecisionView | null {
  if (s.phase !== 'decision' || !s.decision) return null;
  const phase = s.rules.decisionPhases[s.decision.index];
  const d = s.decision;
  const visible = phase.secret
    ? Object.fromEntries(Object.entries(d.choices).filter(([id]) => id === viewerId))
    : { ...d.choices };
  return {
    phaseId: d.phaseId,
    title: phase.title,
    prompt: phase.prompt,
    options: phase.options,
    secret: phase.secret,
    defaultChoice: phase.defaultChoice,
    ids: d.ids.slice(),
    locked: Object.keys(d.choices),
    visible,
    mustChoose: viewerId !== null && pendingChoices(s).includes(viewerId),
  };
}
