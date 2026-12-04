import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../host/table';

export interface HandRecord {
  hand: number;
  /** Chip change per player id over this hand. */
  net: Record<string, number>;
  /** Players who took a pot, with the largest amount each won and the hand shown, if any. */
  won: Record<string, { amount: number; description?: string }>;
  /** Players who folded this hand. */
  folded: string[];
  pot: number;
}

/** Records one entry per finished hand. Lives only for the game in progress. */
export function useHistory(snap: Snapshot): HandRecord[] {
  const [history, setHistory] = useState<HandRecord[]>([]);
  const last = useRef<{ hand: number; stacks: Record<string, number> } | null>(null);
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
    for (const e of v.events) {
      if (e.t === 'award') {
        pot = Math.max(pot, e.pot);
        const cur = won[e.id];
        if (!cur || e.amount > cur.amount) won[e.id] = { amount: e.amount, description: e.description ?? cur?.description };
      } else if (e.t === 'action' && e.type === 'fold') folded.push(e.id);
    }
    last.current = { hand: v.handNumber, stacks };
    const rec: HandRecord = { hand: v.handNumber, net, won, folded, pot };
    setHistory((h) => [...h, rec].slice(-200));
  }, [snap]);
  return history;
}
