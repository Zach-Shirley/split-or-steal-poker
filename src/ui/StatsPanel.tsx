import type { Snapshot } from '../host/table';
import { chips } from './format';
import type { HandRecord } from './stats';

function signed(n: number) {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${chips(Math.abs(n))}`;
}

export function StatsPanel({ snap, history }: { snap: Snapshot; history: HandRecord[] }) {
  const humans = snap.players.filter((p) => p.isHuman);
  const hero = humans.length === 1 ? humans[0] : null;
  if (history.length === 0) return <div className="muted">Stats and hand history appear after the first hand finishes.</div>;
  const ids = hero ? [hero.id] : humans.map((p) => p.id);
  const label = (id: string) => (hero ? 'You' : snap.players.find((p) => p.id === id)?.name ?? id);
  return (
    <div className="stats">
      {ids.map((id) => {
        const played = history.length;
        const wins = history.filter((h) => h.won[id]).length;
        const net = history.reduce((a, h) => a + (h.net[id] ?? 0), 0);
        const biggest = history.reduce((a, h) => Math.max(a, h.won[id]?.amount ?? 0), 0);
        const folds = history.filter((h) => h.folded.includes(id)).length;
        let streak = 0;
        for (let i = history.length - 1; i >= 0 && history[i].won[id]; i--) streak++;
        return (
          <div key={id} className="stat-block">
            <h3>{label(id)}</h3>
            <div className="stats-grid">
              <div><b>{played}</b><span>Hands</span></div>
              <div><b>{wins}</b><span>Won</span></div>
              <div><b>{Math.round((wins / played) * 100)}%</b><span>Win rate</span></div>
              <div><b className={net >= 0 ? 'pos' : 'neg'}>{signed(net)}</b><span>Net chips</span></div>
              <div><b>{biggest ? chips(biggest) : '-'}</b><span>Biggest pot</span></div>
              <div><b>{Math.round((folds / played) * 100)}%</b><span>Folded</span></div>
              {streak > 1 && <div><b>{streak}</b><span>Win streak</span></div>}
            </div>
          </div>
        );
      })}
      {history.some((h) => h.choices) && (
        <>
          <h3>Trust record</h3>
          <div className="trust">
            {snap.players.map((p) => {
              const picks = history.map((h) => h.choices?.[p.id]).filter(Boolean) as string[];
              if (picks.length === 0) return null;
              const steals = picks.filter((c) => c === 'steal').length;
              const rate = Math.round((steals / picks.length) * 100);
              return (
                <div key={p.id} className="trust-row">
                  <span className="trust-name">{p.isHuman && hero ? 'You' : p.name}</span>
                  <span className="trust-bar"><i style={{ width: `${rate}%` }} /></span>
                  <span className="trust-n">{steals}/{picks.length} steals</span>
                </div>
              );
            })}
          </div>
        </>
      )}
      <h3>Hand history</h3>
      <div className="hist">
        {[...history].reverse().map((h) => {
          const id = ids[0];
          const w = h.won[id];
          const pick = h.choices?.[id];
          const result = w ? (w.description ? `won with ${w.description}` : 'won the pot') : h.folded.includes(id) ? 'folded' : 'lost';
          return (
            <div key={h.hand} className="hist-row">
              <span className="hist-n">#{h.hand}</span>
              <span className="hist-r">{result}{pick ? ` · you ${pick === 'steal' ? 'stole' : 'split'}` : ''}</span>
              <b className={(h.net[id] ?? 0) >= 0 ? 'pos' : 'neg'}>{signed(h.net[id] ?? 0)}</b>
            </div>
          );
        })}
      </div>
    </div>
  );
}
