import type { CSSProperties } from 'react';
import { chips } from './format';

/** Casino-style denominations: white 1, red 5, green 25, black 100, purple 500, orange 1000. */
export const DENOMS = [
  { v: 1000, face: '#e39a2d', edge: '#8a5a12', stripe: '#fff4dc' },
  { v: 500, face: '#7a48c8', edge: '#3d2170', stripe: '#efe6ff' },
  { v: 100, face: '#202020', edge: '#000000', stripe: '#f2f2f2' },
  { v: 25, face: '#1f8a4c', edge: '#0b4425', stripe: '#eafff2' },
  { v: 5, face: '#c8102e', edge: '#62060f', stripe: '#ffe9ec' },
  { v: 1, face: '#f2efe9', edge: '#8f8a80', stripe: '#3a6fd0' },
];

/** Split an amount into the fewest chips. */
export function breakdown(amount: number): { v: number; n: number }[] {
  const out: { v: number; n: number }[] = [];
  let left = Math.max(0, Math.floor(amount));
  for (const d of DENOMS) {
    const n = Math.floor(left / d.v);
    if (n > 0) out.push({ v: d.v, n });
    left -= n * d.v;
  }
  return out;
}

const MAX_PER_STACK = 10;

/**
 * A few short stacks of chips, one per denomination, with the exact amount
 * in a small label underneath.
 */
export function ChipStack({ amount, size = 'sm', label = true, className = '', style }: {
  amount: number;
  size?: 'xs' | 'sm' | 'md';
  label?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  if (amount <= 0) return null;
  const parts = breakdown(amount);
  return (
    <div className={`chipstack ${size} ${className}`} style={style} title={`${chips(amount)} chips`}>
      <div className="chip-cols">
        {parts.map(({ v, n }) => {
          const d = DENOMS.find((x) => x.v === v)!;
          const shown = Math.min(n, MAX_PER_STACK);
          return (
            <div key={v} className="chip-col" style={{ height: `calc(var(--chip) + ${shown - 1} * var(--step))` }}>
              {Array.from({ length: shown }, (_, i) => (
                <span
                  key={i}
                  className="chip"
                  style={{ bottom: `calc(${i} * var(--step))`, '--face': d.face, '--edge': d.edge, '--stripe': d.stripe } as CSSProperties}
                />
              ))}
            </div>
          );
        })}
      </div>
      {label && <span className="chip-label">{chips(amount)}</span>}
    </div>
  );
}
