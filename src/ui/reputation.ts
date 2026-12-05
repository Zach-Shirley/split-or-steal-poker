import type { HandRecord } from './stats';

export type RepLabel = 'Honest' | 'Mixed' | 'Backstabber';
export interface Reputation { label: RepLabel; steals: number; total: number; title: string }

/** Minimum number of sealed choices before a reputation is shown. */
export const MIN_CHOICES = 3;

export function classify(steals: number, total: number): RepLabel | null {
  if (total < MIN_CHOICES) return null;
  const rate = steals / total;
  if (rate <= 0.15) return 'Honest';
  if (rate <= 0.5) return 'Mixed';
  return 'Backstabber';
}

/** Reputation for one player from recorded hands, or null if too few sealed choices. */
export function reputationFor(history: HandRecord[], id: string): Reputation | null {
  let steals = 0;
  let total = 0;
  for (const h of history) {
    const c = h.choices?.[id];
    if (c === undefined) continue;
    total++;
    if (c === 'steal') steals++;
  }
  const label = classify(steals, total);
  return label ? { label, steals, total, title: `${steals}/${total} steals` } : null;
}
