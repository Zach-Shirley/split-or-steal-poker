import { estimateEquity } from '../bots/equity';
import type { ChoiceContext } from '../bots/bot';
import type { Card } from '../engine/cards';
import type { HandEvent, HandState } from '../engine/types';

/**
 * How a bot decides between SPLIT and STEAL.
 *
 * Pure maths says stealing is rarely worse (you only lose if you both steal, and the
 * carried pot is still up for grabs). So the bots play it like people do: they have
 * nerves, grudges and a read on you.
 *   - a weak hand wants to steal (it would lose the showdown), a monster is happy to split
 *   - a big pot next to a small stack is a temptation
 *   - paying the pot again when it would cripple the stack is frightening
 *   - an opponent who has stolen before is probably going to again; a tit-for-tat bot
 *     punishes it, an honest one is more careful about being greedy
 *   - being betrayed last time makes a bot want revenge; being caught stealing makes it flinch
 *   - tight/passive styles are honest, loose/aggressive ones are backstabbers
 */

interface Record1 { rounds: number; steals: number; last: 'steal' | 'split' | null }
type Outcome = 'betrayed' | 'mutual' | 'got-away' | 'honest';

const reads = new Map<string, Map<string, Record1>>(); // reads[me][opponent]: what they did against me
const lastOutcome = new Map<string, Outcome>();         // my own last split/steal result

export function resetMemory() {
  reads.clear();
  lastOutcome.clear();
}

/** Remember what each player chose in the hand that just finished. */
export function observeHand(hand: HandState) {
  const ev = hand.events.find((e) => e.t === 'reveal' && e.phase === 'split-steal');
  if (!ev || ev.t !== 'reveal') return;
  const ids = Object.keys(ev.choices);
  if (ids.length !== 2) return;
  for (const me of ids) {
    const them = ids.find((i) => i !== me)!;
    const mine = ev.choices[me];
    const theirs = ev.choices[them];
    const byOpp = reads.get(me) ?? new Map<string, Record1>();
    const r = byOpp.get(them) ?? { rounds: 0, steals: 0, last: null };
    r.rounds++;
    if (theirs === 'steal') r.steals++;
    r.last = theirs === 'steal' ? 'steal' : 'split';
    byOpp.set(them, r);
    reads.set(me, byOpp);
    lastOutcome.set(
      me,
      mine === 'steal' ? (theirs === 'steal' ? 'mutual' : 'got-away') : theirs === 'steal' ? 'betrayed' : 'honest',
    );
  }
}

export function readOn(me: string, them: string): Record1 | undefined {
  return reads.get(me)?.get(them);
}

/** Probability that this bot steals, 0..1 (exposed so the logic can be tested). */
export function stealProbability(ctx: ChoiceContext): number {
  const { view, personality: P, difficulty, decision } = ctx;
  const rand = ctx.rand ?? Math.random;
  const meId = view.viewerId!;
  const me = view.players.find((p) => p.id === meId)!;
  const oppId = decision.ids.find((i) => i !== meId)!;
  const opp = view.players.find((p) => p.id === oppId)!;
  const pot = view.pot;

  // What the opponent did on the river: a big bet usually means a real hand, so shade my equity down.
  const oppRiver = riverAggression(view.events, oppId);
  const iterations = difficulty === 'easy' ? 120 : difficulty === 'medium' ? 300 : 600;
  const rawEq = estimateEquity(me.hole as Card[], view.board, 1, iterations, rand, ctx.rules).equity;
  const eq = Math.max(0, rawEq - (difficulty === 'easy' ? 0 : Math.min(0.2, (oppRiver / Math.max(1, pot)) * (difficulty === 'hard' ? 0.35 : 0.2))));

  // Honest styles (tight, passive) start low; backstabbers (loose, bluffy) start high.
  let p = 0.3 + P.bluff * 0.5 + (P.aggression - 0.5) * 0.25 - P.tightness * 0.02;

  // Hand strength: weak hands cannot win a showdown, so they reach for the pot.
  p += (0.5 - eq) * 0.4;

  // How much the pot matters to this stack, and how scary paying the pot again would be.
  const pay = Math.min(pot, me.stack, opp.stack);
  p += Math.min(1, pot / Math.max(1, me.stack + me.total)) * 0.12;
  const fear = me.stack > 0 ? pay / me.stack : 0;
  if (fear > 0.5) p -= (fear - 0.5) * 0.5;
  if (me.stack === 0 || opp.stack === 0) p += 0.05; // nothing more to lose by it

  // What they have done to me before.
  const read = readOn(meId, oppId);
  if (read && read.rounds > 0) {
    const rate = read.steals / read.rounds;
    const weight = difficulty === 'easy' ? 0.3 : difficulty === 'medium' ? 0.6 : 1;
    p += (rate - 0.35) * 0.4 * weight;
    if (read.last === 'steal') p += 0.12 * weight; // tit-for-tat: punish the last betrayal
    // A proven-honest opponent: strong hands just split; weak hands see a sucker.
    if (read.rounds >= 2 && rate === 0) p += eq < 0.45 ? 0.1 * weight : -0.15 * weight;
    // Exploit reads (hard bots only): a habitual stealer must be stolen from, since splitting just hands over the pot.
    if (difficulty === 'hard' && read.rounds >= 3 && rate >= 0.75) p = Math.max(p, 0.85);
  }

  // My own last result.
  switch (lastOutcome.get(meId)) {
    case 'betrayed': p += 0.18; break;  // revenge
    case 'got-away': p += 0.08; break;  // greed
    case 'mutual': p -= 0.12; break;    // burned my fingers
    case 'honest': p -= 0.04; break;
  }

  // Stay unreadable: a little noise, and never a certainty either way, so nobody can learn "strong hand = split".
  p += (rand() - 0.5) * (difficulty === 'easy' ? 0.25 : 0.12);
  return Math.max(0.1, Math.min(0.9, p));
}

/** Chips the opponent put in on the river street (bets, raises, calls). */
export function riverAggression(events: HandEvent[], oppId: string): number {
  let onRiver = false;
  let total = 0;
  for (const e of events) {
    if (e.t === 'street') onRiver = e.street === 'river';
    else if (onRiver && e.t === 'action' && e.id === oppId) total += e.added;
  }
  return total;
}

export function stealChoice(ctx: ChoiceContext): string {
  const rand = ctx.rand ?? Math.random;
  if (ctx.decision.phaseId !== 'split-steal') return ctx.decision.defaultChoice;
  return rand() < stealProbability(ctx) ? 'steal' : 'split';
}
