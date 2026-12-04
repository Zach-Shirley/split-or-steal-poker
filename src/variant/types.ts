import type { BotContext, ChoiceContext } from '../bots/bot';
import type { Rules } from '../engine/rules';
import type { HandState, PlayerAction } from '../engine/types';
import type { TableView } from '../engine/view';

/**
 * A variant is everything that makes this poker game this poker game.
 * `rules` is what the engine runs; the rest is for the app around it.
 * See VARIANT_GUIDE.md.
 */
export interface Variant {
  /** Engine plug points: deck, hand ranking, decision phases, payout hook. `rules.id` namespaces saved data. */
  rules: Rules;
  /** Full name, e.g. "Joker Hold'em". */
  name: string;
  /** One line under the title. */
  tagline: string;
  /** Short rule lines shown in the Rules panel, above the hand ranking. Plain Hold'em: none. */
  howToPlay: string[];
  /** Text printed on the felt. */
  feltLabel: string;
  /** Table size the setup screen allows (engine supports 2 and up). */
  seats: { min: number; max: number };
  bots?: {
    /**
     * Betting decisions. `fallback` is the stock Hold'em bot; call it for the normal
     * cases and only change what the variant needs.
     */
    decide?(ctx: BotContext, fallback: (ctx: BotContext) => PlayerAction): PlayerAction;
    /** A choice in one of the variant's decision phases; `ctx.decision.phaseId` says which. */
    choose?(ctx: ChoiceContext): string;
    /** Called with every finished hand, so bots can remember how people played. */
    observe?(hand: HandState): void;
    /** Called when a fresh game starts (not a resume): forget everything. */
    newGame?(): void;
  };
  ui?: {
    /** A small badge on a seat (emoji or 1-3 characters), e.g. a top hat on the chip leader. */
    seatBadge?(view: TableView, playerId: string): { icon: string; title: string } | null;
  };
}
