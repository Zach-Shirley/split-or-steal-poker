import { chooseDefault, decide, PERSONALITIES, thinkTime, type BotContext, type Difficulty, type Personality } from '../bots/bot';
import { secureRandomInt, shuffle } from '../engine/deck';
import { advanceStreet, applyAction, applyChoice, pendingChoices, startHand } from '../engine/hand';
import type { HandSeat, HandState, PlayerAction } from '../engine/types';
import { viewFor, type TableView } from '../engine/view';
import { VARIANT, type Variant } from '../variant';
import { blindsFor, DEFAULT_PREFS, loadJSON, saveJSON, type GameSettings, type Preferences } from './settings';

/**
 * LocalTable is the "host": it owns the full hand state (deck included) and gives the
 * UI only what the current viewer may see. It runs bots, deals streets, carries chips
 * between hands and handles hot-seat play (several humans passing one device).
 * A future multiplayer server would take this role and send each client its own view.
 */

/** How long the reveal show runs (the overlay in the UI uses the same number). */
export const REVEAL_MS = 5200;

export interface TablePlayer {
  id: string;
  name: string;
  seat: number;
  stack: number;
  isHuman: boolean;
  level: Difficulty;
  personality: Personality | null;
  busted: boolean;
  /** Finishing place once busted (1 = winner). */
  finish: number | null;
}

export type TableStatus = 'playing' | 'hand-over' | 'game-over';

export interface Snapshot {
  settings: GameSettings;
  prefs: Preferences;
  players: TablePlayer[];
  /** What the current viewer may see. */
  view: TableView | null;
  /** Whose cards the screen is showing (null = nobody's: hot-seat between turns, or showdown). */
  viewerId: string | null;
  /** Hot-seat: the human who must take the device before play continues. */
  passTo: string | null;
  status: TableStatus;
  level: number;
  blinds: { sb: number; bb: number };
  handsUntilLevel: number;
  thinkingId: string | null;
  /** Chips waiting to join the next pot. */
  carry: number;
  autoDealAt: number | null;
  winnerId: string | null;
}

interface SavedSession {
  settings: GameSettings;
  players: TablePlayer[];
  buttonSeat: number;
  handNumber: number;
  carry: number;
  /** A hand in progress (everything but the variant's rules, which are code), so leaving cannot undo it. */
  hand?: Omit<HandState, 'rules'> | null;
}

export function savedSession(): SavedSession | null {
  const s = loadJSON<SavedSession | null>('session', null);
  return s && Array.isArray(s.players) && s.players.length >= 2 ? s : null;
}

export class LocalTable {
  readonly variant: Variant;
  private settings: GameSettings;
  private prefs: Preferences;
  private players: TablePlayer[] = [];
  private hand: HandState | null = null;
  private buttonSeat = -1;
  private handNumber = 0;
  private carry = 0;
  private status: TableStatus = 'hand-over';
  private thinkingId: string | null = null;
  /** Hot-seat: the human currently looking at the screen. */
  private revealedTo: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private autoDealAt: number | null = null;
  private listeners = new Set<(s: Snapshot) => void>();
  private snapshot!: Snapshot;

  constructor(settings: GameSettings, opts: { resume?: boolean; variant?: Variant; prefs?: Preferences } = {}) {
    this.variant = opts.variant ?? VARIANT;
    this.settings = settings;
    this.prefs = opts.prefs ?? loadJSON('prefs', DEFAULT_PREFS);
    const saved = opts.resume ? savedSession() : null;
    if (saved) {
      this.settings = saved.settings;
      this.players = saved.players;
      this.buttonSeat = saved.buttonSeat;
      this.handNumber = saved.handNumber;
      this.carry = saved.carry;
      // A hand saved as 'complete' still has to be finished: its chips and carry are not paid out yet.
      if (saved.hand) {
        this.hand = { ...saved.hand, rules: this.variant.rules } as HandState;
        this.status = 'playing';
      }
    } else {
      this.variant.bots?.newGame?.();
      this.seatPlayers();
    }
    this.publish();
    if (this.hand) this.schedule(this.delay(this.hand.phase === 'complete' ? this.afterChoiceMs() : 650));
  }

  private seatPlayers() {
    const styles = shuffle(PERSONALITIES);
    this.players = this.settings.seats.map((s, seat) => ({
      id: `s${seat}`,
      name: s.name.trim() || (s.kind === 'human' ? `Player ${seat + 1}` : `Bot ${seat + 1}`),
      seat,
      stack: this.settings.startingStack,
      isHuman: s.kind === 'human',
      level: s.level,
      personality: s.kind === 'bot' ? styles[seat % styles.length] : null,
      busted: false,
      finish: null,
    }));
    const n = this.players.length;
    // nextHand moves the button forward once, so start one seat back.
    this.buttonSeat = (secureRandomInt(n) - 1 + n) % n;
  }

  subscribe(fn: (s: Snapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snapshot);
    return () => this.listeners.delete(fn);
  }

  getSnapshot = () => this.snapshot;

  destroy() {
    this.clearTimer();
    this.listeners.clear();
  }

  setPrefs(p: Partial<Preferences>) {
    this.prefs = { ...this.prefs, ...p };
    saveJSON('prefs', this.prefs);
    if (this.status === 'hand-over') this.scheduleAutoDeal();
    this.publish();
  }

  private humans() {
    return this.players.filter((p) => p.isHuman && !p.busted);
  }

  private level() {
    return this.settings.blindsUp ? Math.floor(Math.max(0, this.handNumber - 1) / this.settings.handsPerLevel) : 0;
  }

  private blinds() {
    return blindsFor(this.level(), this.settings.smallBlind, this.settings.bigBlind);
  }

  private delay(ms: number) {
    return ms * this.prefs.speed;
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** The human who needs the screen right now, if any. */
  private humanNeeded(): string | null {
    const s = this.hand;
    if (!s || this.status !== 'playing') return null;
    const isHuman = (id: string) => this.players.find((p) => p.id === id)?.isHuman;
    if (s.phase === 'betting' && s.toAct !== null && isHuman(s.players[s.toAct].id)) return s.players[s.toAct].id;
    if (s.phase === 'decision') {
      const pend = pendingChoices(s).filter((id) => isHuman(id));
      if (pend.length) return pend.includes(this.revealedTo ?? '') ? this.revealedTo : pend[0];
    }
    return null;
  }

  private viewer(): { viewerId: string | null; passTo: string | null } {
    const humans = this.humans();
    if (humans.length <= 1) {
      // One human (or none left): their cards are always shown. A busted human watches with cards hidden.
      return { viewerId: humans[0]?.id ?? null, passTo: null };
    }
    const need = this.humanNeeded();
    if (need && need !== this.revealedTo) return { viewerId: null, passTo: need };
    return { viewerId: need ? this.revealedTo : null, passTo: null };
  }

  private publish() {
    const lvl = this.level();
    const { viewerId, passTo } = this.viewer();
    const alive = this.players.filter((p) => !p.busted);
    this.snapshot = {
      settings: this.settings,
      prefs: this.prefs,
      players: this.players.map((p) => ({ ...p })),
      view: this.hand ? viewFor(this.hand, viewerId) : null,
      viewerId,
      passTo,
      status: this.status,
      level: lvl,
      blinds: this.blinds(),
      handsUntilLevel: this.settings.blindsUp ? this.settings.handsPerLevel - (Math.max(0, this.handNumber - 1) % this.settings.handsPerLevel) : 0,
      thinkingId: this.thinkingId,
      carry: this.hand && this.hand.phase !== 'complete' ? this.hand.carryIn : this.carry,
      autoDealAt: this.autoDealAt,
      winnerId: this.status === 'game-over' && alive.length === 1 ? alive[0].id : null,
    };
    if (this.status === 'playing') this.saveSession();
    for (const fn of this.listeners) fn(this.snapshot);
  }

  /** Hot-seat: the named human has the device; show their cards. */
  reveal(id: string) {
    if (this.viewer().passTo !== id) return;
    this.revealedTo = id;
    this.publish();
  }

  /** Deal the next hand. */
  nextHand() {
    if (this.status !== 'hand-over') return;
    this.clearTimer();
    this.autoDealAt = null;
    const active = this.players.filter((p) => !p.busted && p.stack > 0);
    if (active.length < 2) return;
    const n = this.players.length;
    let b = this.buttonSeat;
    for (let k = 0; k < n; k++) {
      b = (b + 1) % n;
      if (!this.players[b].busted && this.players[b].stack > 0) break;
    }
    this.buttonSeat = b;
    const dealt: HandSeat[] = active.map((p) => ({ id: p.id, name: p.name, seat: p.seat, stack: p.stack }));
    const buttonIdx = dealt.findIndex((p) => p.seat === b);
    this.handNumber++;
    const { sb, bb } = this.blinds();
    this.hand = startHand({ smallBlind: sb, bigBlind: bb, ante: 0 }, dealt, buttonIdx, {
      handNumber: this.handNumber, rules: this.variant.rules, carryIn: this.carry,
    });
    this.carry = 0;
    this.revealedTo = null;
    this.status = 'playing';
    this.publish();
    this.schedule(this.delay(650));
  }

  /** A human's betting action. Ignored unless it is that human's turn and they hold the screen. */
  act(action: PlayerAction) {
    const s = this.hand;
    if (!s || this.status !== 'playing' || s.phase !== 'betting' || s.toAct === null) return;
    const id = s.players[s.toAct].id;
    if (this.viewer().viewerId !== id) return;
    this.hand = applyAction(s, action);
    this.afterHuman();
  }

  /** A human's choice in a decision phase. */
  choose(optionId: string) {
    const s = this.hand;
    const { viewerId } = this.viewer();
    if (!s || s.phase !== 'decision' || !viewerId || !pendingChoices(s).includes(viewerId)) return;
    this.hand = applyChoice(s, viewerId, optionId);
    this.afterHuman();
  }

  private afterHuman() {
    // Hot-seat: hide this player's cards again before the next person looks.
    if (this.humans().length > 1) this.revealedTo = null;
    this.publish();
    this.schedule(this.delay(this.hand?.phase === 'complete' ? this.afterChoiceMs() : 350));
  }

  /** Wait after a choice: long enough for the reveal show when the choices were just revealed. */
  private afterChoiceMs(): number {
    const h = this.hand;
    if (!h || h.phase !== 'complete') return 400;
    return h.events.some((e) => e.t === 'reveal') ? REVEAL_MS + 400 : 900;
  }

  private schedule(ms: number) {
    this.clearTimer();
    this.timer = setTimeout(() => this.step(), ms);
  }

  private botCtx(id: string, view: TableView): BotContext {
    const bot = this.players.find((p) => p.id === id)!;
    return { view, personality: bot.personality ?? PERSONALITIES[4], difficulty: bot.level, rules: this.variant.rules };
  }

  /** Advance whatever comes next: a bot decision, a new street, a decision phase or the end of the hand. */
  private step() {
    const s = this.hand;
    if (!s || this.status !== 'playing') return;
    if (s.phase === 'complete') return this.finishHand();
    if (s.phase === 'between-streets') {
      this.hand = advanceStreet(s);
      this.publish();
      const pause = this.hand.runout ? 1300 : 750;
      return this.schedule(this.delay(this.hand.phase === 'complete' ? 900 : pause));
    }
    if (s.phase === 'decision') {
      const botId = pendingChoices(s).find((id) => !this.players.find((p) => p.id === id)?.isHuman);
      if (!botId) return; // waiting for humans
      if (this.thinkingId !== botId) {
        this.thinkingId = botId;
        this.publish();
        return this.schedule(this.delay(thinkTime() + 300));
      }
      const view = viewFor(s, botId);
      const ctx = { ...this.botCtx(botId, view), decision: view.decision! };
      let choice = this.variant.bots?.choose?.(ctx) ?? chooseDefault(ctx);
      if (!view.decision!.options.some((o) => o.id === choice)) choice = view.decision!.defaultChoice;
      this.thinkingId = null;
      this.hand = applyChoice(s, botId, choice);
      this.publish();
      return this.schedule(this.delay(this.afterChoiceMs()));
    }
    const actor = s.players[s.toAct!];
    if (this.players.find((p) => p.id === actor.id)?.isHuman) return; // wait for the UI
    if (this.thinkingId !== actor.id) {
      this.thinkingId = actor.id;
      this.publish();
      return this.schedule(this.delay(thinkTime()));
    }
    const ctx = this.botCtx(actor.id, viewFor(s, actor.id));
    const custom = this.variant.bots?.decide;
    let action = custom ? custom(ctx, decide) : decide(ctx);
    this.thinkingId = null;
    try {
      this.hand = applyAction(s, action);
    } catch {
      // A variant bot returned something illegal: fall back to the stock bot rather than freezing.
      action = decide(ctx);
      this.hand = applyAction(s, action);
    }
    this.publish();
    this.schedule(this.delay(300));
  }

  private finishHand() {
    const s = this.hand!;
    this.thinkingId = null;
    this.revealedTo = null;
    for (const p of s.players) this.players.find((t) => t.id === p.id)!.stack = p.stack;
    this.carry = s.carryOut;
    this.variant.bots?.observe?.(s);
    this.status = 'hand-over';

    const alive = () => this.players.filter((p) => !p.busted);
    // Players who bust on the same hand: whoever started it with more chips places higher.
    const newlyBusted = this.players
      .filter((p) => !p.busted && p.stack === 0)
      .sort((a, b) => (s.startStacks[a.id] ?? 0) - (s.startStacks[b.id] ?? 0));
    for (const p of newlyBusted) {
      p.finish = alive().length;
      p.busted = true;
    }
    const left = alive();
    const humansLeft = left.some((p) => p.isHuman);
    if (left.length === 1) {
      // The last player standing also collects anything still rolling over.
      left[0].stack += this.carry;
      this.carry = 0;
      left[0].finish = 1;
      this.status = 'game-over';
    } else if (!humansLeft) {
      this.status = 'game-over';
    }
    this.saveSession();
    this.scheduleAutoDeal();
    this.publish();
  }

  private scheduleAutoDeal() {
    this.clearTimer();
    this.autoDealAt = null;
    if (this.status !== 'hand-over' || !this.prefs.autoDeal) return;
    const ms = this.delay(4200);
    this.autoDealAt = Date.now() + ms;
    this.timer = setTimeout(() => this.nextHand(), ms);
  }

  /** Pause auto-deal (e.g. while reading the log). */
  holdAutoDeal() {
    if (this.status !== 'hand-over') return;
    this.clearTimer();
    this.autoDealAt = null;
    this.publish();
  }

  private saveSession() {
    if (this.status === 'game-over') {
      LocalTable.clearSession();
      return;
    }
    const data: SavedSession = {
      settings: this.settings, players: this.players, buttonSeat: this.buttonSeat, handNumber: this.handNumber, carry: this.carry,
      hand: this.status === 'playing' && this.hand ? (({ rules: _rules, ...rest }) => rest)(this.hand) : null,
    };
    saveJSON('session', data);
  }

  static clearSession() {
    saveJSON('session', null);
  }
}
