import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalTable, type Snapshot } from '../src/host/table';
import type { GameSettings } from '../src/host/settings';
import { holdem } from '../src/variant/holdem';
import { exampleSplitStealRules } from '../src/variant/examples';
import type { Variant } from '../src/variant/types';

const PREFS = { speed: 0.01, sound: false, fourColor: false, autoDeal: false };

function settings(kinds: ('human' | 'bot')[], stack = 300): GameSettings {
  return {
    seats: kinds.map((kind, i) => ({ kind, name: `${kind}${i}`, level: 'easy' })),
    startingStack: stack, smallBlind: 5, bigBlind: 10, blindsUp: true, handsPerLevel: 5,
  };
}

/** Drive the table: humans always call/check (or shove when `shove`), pick the first decision option. */
function run(t: LocalTable, maxHands: number, onSnap?: (s: Snapshot) => void, shove = false) {
  let hands = 0;
  for (let guard = 0; guard < 200000; guard++) {
    const s = t.getSnapshot();
    onSnap?.(s);
    if (s.status === 'game-over') break;
    if (s.status === 'hand-over') {
      if (++hands > maxHands) break;
      t.nextHand();
      continue;
    }
    if (s.passTo) { t.reveal(s.passTo); continue; }
    const la = s.view?.legal;
    if (la) {
      if (shove && la.canRaise) t.act({ type: la.raiseKind, to: la.maxRaiseTo });
      else t.act(la.canCheck ? { type: 'check' } : { type: 'call' });
      continue;
    }
    if (s.view?.decision?.mustChoose) { t.choose(s.view.decision.options[0].id); continue; }
    vi.advanceTimersByTime(50);
  }
  return hands;
}

afterEach(() => vi.useRealTimers());

describe('LocalTable host', () => {
  it('vs bots: plays to game over with chips conserved', () => {
    vi.useFakeTimers();
    const t = new LocalTable(settings(['human', 'bot', 'bot', 'bot']), { variant: holdem, prefs: PREFS });
    t.nextHand();
    run(t, 400, (s) => {
      if (s.status !== 'playing') expect(s.players.reduce((a, p) => a + p.stack, 0) + s.carry).toBe(1200);
    }, true);
    const end = t.getSnapshot();
    expect(end.status).toBe('game-over');
    t.destroy();
  });

  it('hot-seat: never shows a human cards that are not theirs', () => {
    vi.useFakeTimers();
    const t = new LocalTable(settings(['human', 'human', 'bot']), { variant: holdem, prefs: PREFS });
    t.nextHand();
    let passes = 0;
    run(t, 30, (s) => {
      if (s.passTo) passes++;
      const v = s.view;
      if (!v || v.phase === 'complete') return;
      for (const p of v.players) {
        if (p.id !== s.viewerId && !p.shown) expect(p.hole.every((c) => c === null)).toBe(true);
      }
      // With two or more humans left, cards are only face up for the human whose turn it is.
      // (Once one human is out, the other sees their own cards all the time, like vs bots.)
      const humansLeft = s.players.filter((p) => p.isHuman && !p.busted).length;
      if (s.viewerId && humansLeft > 1) expect(v.toActId === s.viewerId || v.decision?.ids.includes(s.viewerId)).toBe(true);
    });
    expect(passes).toBeGreaterThan(2);
    t.destroy();
  });

  it('runs a variant decision phase with bots and a human, carrying chips between hands', () => {
    vi.useFakeTimers();
    const v: Variant = { ...holdem, rules: exampleSplitStealRules, bots: { choose: () => 'steal' } };
    const t = new LocalTable(settings(['human', 'bot']), { variant: v, prefs: PREFS });
    t.nextHand();
    let decisions = 0;
    let carried = 0;
    run(t, 40, (s) => {
      if (s.view?.decision?.mustChoose) decisions++;
      if (s.status === 'hand-over' && s.carry > 0) carried++;
      if (s.status !== 'playing') expect(s.players.reduce((a, p) => a + p.stack, 0) + s.carry).toBe(600);
    });
    expect(decisions).toBeGreaterThan(0);
    expect(carried).toBe(0); // human always splits, bot always steals: the bot takes it
    t.destroy();
  });
});

describe('resume', () => {
  const store = new Map<string, string>();
  const two = settings(['human', 'human']);
  const resume = () => new LocalTable(two, { prefs: PREFS, resume: true });
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    vi.useFakeTimers();
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Two humans check and call until `done`. */
  function playUntil(t: LocalTable, done: (s: Snapshot) => boolean) {
    for (let guard = 0; guard < 1000 && !done(t.getSnapshot()); guard++) {
      const s = t.getSnapshot();
      if (s.passTo) t.reveal(s.passTo);
      else if (s.view?.legal) t.act(s.view.legal.canCheck ? { type: 'check' } : { type: 'call' });
      else vi.advanceTimersToNextTimer();
    }
    expect(done(t.getSnapshot())).toBe(true);
  }

  it('leaving mid-hand brings back the same hand, not a fresh deal', () => {
    const t = new LocalTable(two, { prefs: PREFS });
    t.nextHand();
    playUntil(t, (s) => s.view?.street === 'flop' && !!s.view.legal);
    const before = t.getSnapshot().view!;
    t.destroy();
    const r = resume();
    r.nextHand(); // the app also asks for a deal on resume
    playUntil(r, (s) => !!s.view?.legal);
    const after = r.getSnapshot().view!;
    expect([after.handNumber, after.board, after.pot, after.toActId]).toEqual([before.handNumber, before.board, before.pot, before.toActId]);
    expect(after.players.map((p) => p.hole)).toEqual(before.players.map((p) => p.hole));
    r.destroy();
  });

  it('leaving during the choice keeps the locked choice, and leaving after it keeps the result and the carry', () => {
    const t = new LocalTable(two, { prefs: PREFS });
    t.nextHand();
    playUntil(t, (s) => !!s.view?.decision?.mustChoose);
    const first = t.getSnapshot().viewerId!;
    t.choose('steal');
    t.destroy();

    const r = resume();
    playUntil(r, (s) => !!s.view?.decision?.mustChoose);
    expect(r.getSnapshot().viewerId).not.toBe(first);
    expect(r.getSnapshot().view!.decision!.locked).toEqual([first]);
    r.choose('steal');
    const end = r.getSnapshot();
    expect(end.status).toBe('playing');
    expect(end.view!.phase).toBe('complete');
    expect(end.view!.carryOut).toBeGreaterThan(0);
    r.destroy();

    const again = resume();
    again.nextHand();
    expect(again.getSnapshot().view!.handNumber).toBe(1);
    vi.advanceTimersByTime(5000);
    const over = again.getSnapshot();
    expect(over.status).toBe('hand-over');
    expect(over.carry).toBe(end.view!.carryOut);
    expect(over.players.map((p) => p.stack)).toEqual(end.view!.players.map((p) => p.stack));
    again.destroy();

    const next = resume(); // finished hands are not replayed
    expect(next.getSnapshot().status).toBe('hand-over');
    expect(next.getSnapshot().carry).toBe(over.carry);
    next.destroy();
  });

  it('a save from before hands were stored still loads', () => {
    new LocalTable(two, { prefs: PREFS }).nextHand();
    const key = [...store.keys()].find((k) => k.includes('session'))!;
    const { hand: _hand, ...old } = JSON.parse(store.get(key)!);
    vi.clearAllTimers();
    store.set(key, JSON.stringify({ ...old, handNumber: 4, carry: 30 }));
    const r = resume();
    expect(r.getSnapshot().status).toBe('hand-over');
    expect(r.getSnapshot().carry).toBe(30);
    r.nextHand();
    expect(r.getSnapshot().view!.handNumber).toBe(5);
    r.destroy();
  });
});
