import { isJoker, rankName, rankOf, type Card } from './cards';
import { encodeScore, evaluate, type HandValue } from './evaluator';

/**
 * Optional helper for wild-card variants. Not used by plain Hold'em.
 *
 * `FIVE_OF_A_KIND` sits one above the standard straight flush (8), so it beats a royal flush.
 */
export const FIVE_OF_A_KIND = 9;

/**
 * Standard evaluation that also understands five of a kind. Accepts duplicate cards,
 * which only appear when a wild card copies a card that is already there.
 */
export function evaluateAllowingFives(cards: readonly Card[]): HandValue {
  const byRank = new Map<number, Card[]>();
  for (const c of cards) {
    const r = rankOf(c);
    byRank.set(r, [...(byRank.get(r) ?? []), c]);
  }
  let five = 0;
  for (const [r, cs] of byRank) if (cs.length >= 5 && r > five) five = r;
  if (five) {
    return { score: encodeScore(FIVE_OF_A_KIND, [five]), category: FIVE_OF_A_KIND, best: byRank.get(five)!.slice(0, 5), tiebreak: [five] };
  }
  return evaluate(cards);
}

/**
 * Best hand when every joker may be any card (rank and suit), chosen separately for
 * each player: tries all 52 substitutes per joker and keeps the highest score.
 * `best` reports the joker itself (not its substitute) so the UI can draw it;
 * `wilds` maps each joker to the card it stood for.
 */
export function evaluateWithWilds(
  cards: readonly Card[],
  natural: (cards: readonly Card[]) => HandValue = evaluateAllowingFives,
): HandValue & { wilds?: Record<number, Card> } {
  const jokers = cards.filter(isJoker);
  if (jokers.length === 0) return natural(cards);
  const rest = cards.filter((c) => !isJoker(c));
  let best: (HandValue & { wilds?: Record<number, Card> }) | null = null;
  const tryAll = (fixed: Card[], left: Card[], subs: Card[]) => {
    if (left.length === 0) {
      const v = natural(fixed);
      if (!best || v.score > best.score) {
        // Swap each substitute in `best` back to the joker it came from.
        const wilds: Record<number, Card> = {};
        const used = v.best.slice();
        jokers.forEach((j, k) => {
          wilds[j] = subs[k];
          const at = used.lastIndexOf(subs[k]);
          if (at >= 0) used[at] = j;
        });
        best = { ...v, best: used, wilds };
      }
      return;
    }
    for (let c = 0; c < 52; c++) tryAll([...fixed, c], left.slice(1), [...subs, c]);
  };
  tryAll(rest, jokers, []);
  return best!;
}

export const describeFiveOfAKind = (v: HandValue) => `Five of a Kind, ${rankName(v.tiebreak[0], true)}`;
