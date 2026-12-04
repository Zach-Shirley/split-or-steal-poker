import { parseCards, type Card } from '../src/engine/cards';
import { freshDeck } from '../src/engine/deck';
import { advanceStreet, applyAction, legalActions, startHand } from '../src/engine/hand';
import type { HandConfig, HandSeat, HandState, PlayerAction } from '../src/engine/types';
import { STANDARD_RULES, type Rules } from '../src/engine/rules';

export const CFG: HandConfig = { smallBlind: 5, bigBlind: 10, ante: 0 };

export function seats(stacks: number[]): HandSeat[] {
  return stacks.map((stack, i) => ({ id: `p${i}`, name: `P${i}`, seat: i, stack }));
}

/**
 * Build a deck so that player i gets holes[i] and the board is `board` (5 cards),
 * following the engine's deal order: one card at a time starting left of the button,
 * then burn+flop, burn+turn, burn+river.
 */
export function stackDeck(n: number, buttonIdx: number, holes: string[], board = '', base: Card[] = freshDeck()): Card[] {
  const used = new Set<Card>();
  const hole = holes.map((h) => parseCards(h));
  const b = parseCards(board);
  for (const c of [...hole.flat(), ...b]) {
    if (used.has(c)) throw new Error('Duplicate card in test setup');
    used.add(c);
  }
  const filler = base.filter((c) => !used.has(c));
  const take = () => filler.shift()!;
  const deck: Card[] = [];
  const first = (buttonIdx + 1) % n;
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < n; k++) {
      const i = (first + k) % n;
      deck.push(hole[i]?.[round] ?? take());
    }
  }
  const boardCards = b.slice();
  const nextBoard = () => boardCards.shift() ?? take();
  deck.push(take(), nextBoard(), nextBoard(), nextBoard());
  deck.push(take(), nextBoard());
  deck.push(take(), nextBoard());
  deck.push(...filler);
  return deck;
}

export function start(stacks: number[], buttonIdx = 0, holes: string[] = [], board = '', cfg = CFG, rules: Rules = STANDARD_RULES, carryIn = 0) {
  return startHand(cfg, seats(stacks), buttonIdx, { deck: stackDeck(stacks.length, buttonIdx, holes, board, rules.deck()), rules, carryIn });
}

export const toActId = (s: HandState) => (s.toAct === null ? null : s.players[s.toAct].id);

/** Apply a sequence like "call", "raise 30", "fold", "check", "bet 20", "allin". Advances streets automatically. */
export function play(s: HandState, ...moves: string[]): HandState {
  for (const m of moves) {
    while (s.phase === 'between-streets') s = advanceStreet(s);
    const [type, amt] = m.split(' ');
    let a: PlayerAction;
    if (type === 'allin') {
      const la = legalActions(s)!;
      a = la.canRaise ? { type: la.raiseKind, to: la.maxRaiseTo } : { type: 'call' };
    } else a = { type: type as PlayerAction['type'], to: amt ? Number(amt) : undefined };
    s = applyAction(s, a);
  }
  return s;
}

export function runOut(s: HandState): HandState {
  while (s.phase === 'between-streets') s = advanceStreet(s);
  return s;
}

export const stacks = (s: HandState) => s.players.map((p) => p.stack);
/** Every chip on the table: stacks, chips in the pot, and the carry in. Before completion. */
export const chipTotal = (s: HandState) => s.carryIn + s.players.reduce((a, p) => a + p.stack + p.total, 0);
/** After completion the pot has been paid out: stacks plus what rolls to the next hand. */
export const chipsAfter = (s: HandState) => s.carryOut + s.players.reduce((a, p) => a + p.stack, 0);
