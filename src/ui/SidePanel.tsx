import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../host/table';
import { VARIANT } from '../variant';
import { describeEvents } from './format';
import { StatsPanel } from './StatsPanel';
import type { HandRecord } from './stats';

export function SidePanel({ snap, history }: { snap: Snapshot; history: HandRecord[] }) {
  const [tab, setTab] = useState<'log' | 'stats' | 'rules'>('log');
  return (
    <aside className="side">
      <div className="tabs">
        <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>Hand log</button>
        <button className={tab === 'stats' ? 'on' : ''} onClick={() => setTab('stats')}>Stats</button>
        <button className={tab === 'rules' ? 'on' : ''} onClick={() => setTab('rules')}>Rules</button>
      </div>
      <div className="side-body">{tab === 'log' ? <Log snap={snap} /> : tab === 'stats' ? <StatsPanel snap={snap} history={history} /> : <Rules />}</div>
    </aside>
  );
}

function Log({ snap }: { snap: Snapshot }) {
  const ref = useRef<HTMLDivElement>(null);
  const view = snap.view;
  const name = (id: string) => (id === snap.viewerId && snap.players.filter((p) => p.isHuman).length === 1 ? 'You' : snap.players.find((p) => p.id === id)?.name ?? id);
  const lines = view ? describeEvents(view.events, name) : [];
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [lines.length]);
  if (!view) return <div className="muted">The log fills in once the first hand is dealt.</div>;
  return (
    <div className="log" ref={ref}>
      <div className="log-head">Hand #{view.handNumber} · blinds {view.config.smallBlind}/{view.config.bigBlind}</div>
      {lines.map((l, k) => (
        <div key={k} className={`log-line ${l.kind} ${l.id && l.id === snap.viewerId ? 'me' : ''}`}>{l.text}</div>
      ))}
    </div>
  );
}

export function Rules() {
  return (
    <div className="rules">
      {VARIANT.howToPlay.length > 0 && (
        <>
          <h3>{VARIANT.name}</h3>
          <ul className="rules-list">{VARIANT.howToPlay.map((r, k) => <li key={k}>{r}</li>)}</ul>
        </>
      )}
      <h3>Hand ranking</h3>
      <ol className="ladder">
        {VARIANT.rules.ranking.ladder.map((h) => (
          <li key={h.name}><b>{h.name}</b><span>{h.example}</span></li>
        ))}
      </ol>
      <h3>Hold'em basics</h3>
      <ul className="rules-list">
        <li>Everyone gets two private cards. Five shared cards come out in three steps: the flop (3), the turn and the river.</li>
        <li>Make the best five-card hand from your two cards and the five on the board.</li>
        <li>No-Limit: you can bet any amount up to your whole stack at any time. A raise must be at least as big as the last bet or raise.</li>
        <li>If you go all-in for less, you can only win the part of the pot you matched; the rest becomes a side pot.</li>
        <li>Keys: F fold · C check/call · R raise · A all-in · 1/2/3 bet sizes · ↑↓ adjust.</li>
      </ul>
    </div>
  );
}
