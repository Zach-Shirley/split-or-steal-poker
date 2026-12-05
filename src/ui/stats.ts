import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../host/table';
import { loadJSON, saveJSON } from '../host/settings';

export interface HandRecord {
  hand: number;
  /** Chip change per player id over this hand. */
  net: Record<string, number>;
  /** Players who took a pot, with the largest amount each won and the hand shown, if any. */
  won: Record<string, { amount: number; description?: string }>;
  /** Players who folded this hand. */
  folded: string[];
  pot: number;
  /** Sealed split/steal choices revealed this hand, by player id. */
  choices?: Record<string, string>;
}

interface Stored { history: HandRecord[]; last: { hand: number; stacks: Record<string, number> } | null }
const KEY = 'history';
/** Called when a brand-new game starts, so a resumed game keeps its history and a new one does not. */
export function clearHistory() { saveJSON(KEY, null); }

/** Records one entry per finished hand. Lives only for the game in progress. */
export function useHistory(snap: Snapshot): HandRecord[] {
  const [stored] = useState(() => loadJSON<Stored | null>(KEY, null));
  const [history, setHistory] = useState<HandRecord[]>(() => (stored && Array.isArray(stored.history) ? stored.history : []));
  const last = useRef<{ hand: number; stacks: Record<string, number> } | null>(stored?.last ?? null);
  useEffect(() => {
    const v = snap.view;
    if (!v || v.phase !== 'complete' || snap.status === 'playing') return;
    if (last.current && last.current.hand === v.handNumber) return;
    const before = last.current?.stacks ?? Object.fromEntries(snap.players.map((p) => [p.id, snap.settings.startingStack]));
    const stacks = Object.fromEntries(snap.players.map((p) => [p.id, p.stack]));
    const net: Record<string, number> = {};
    for (const p of snap.players) net[p.id] = p.stack - (before[p.id] ?? p.stack);
    const won: HandRecord['won'] = {};
    const folded: string[] = [];
    let pot = 0;
    let choices: Record<string, string> | undefined;
    for (const e of v.events) {
      if (e.t === 'award') {
        pot = Math.max(pot, e.pot);
        const cur = won[e.id];
        if (!cur || e.amount > cur.amount) won[e.id] = { amount: e.amount, description: e.description ?? cur?.description };
      } else if (e.t === 'action' && e.type === 'fold') folded.push(e.id);
      else if (e.t === 'reveal' && e.phase === 'split-steal') choices = e.choices;
    }
    last.current = { hand: v.handNumber, stacks };
    const rec: HandRecord = { hand: v.handNumber, net, won, folded, pot, choices };
    setHistory((h) => {
      const next = [...h, rec].slice(-200);
      saveJSON(KEY, { history: next, last: last.current } satisfies Stored);
      return next;
    });
  }, [snap]);
  return history;
}
