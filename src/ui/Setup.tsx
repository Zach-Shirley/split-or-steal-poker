import { useState } from 'react';
import type { Difficulty } from '../bots/bot';
import { savedSession } from '../host/table';
import { botName, defaultSeats, type GameSettings, type SeatSetup } from '../host/settings';
import { VARIANT } from '../variant';
import { NumberField } from './NumberField';

const LEVELS: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

export function Setup({ initial, onStart, onResume }: {
  initial: GameSettings;
  onStart: (s: GameSettings) => void;
  onResume: () => void;
}) {
  const [s, setS] = useState<GameSettings>(initial);
  const canResume = !!savedSession();
  const { min, max } = VARIANT.seats;

  const setSeats = (n: number) => {
    const next = s.seats.slice(0, n);
    while (next.length < n) next.push({ kind: 'bot', name: botName(next.length - 1), level: 'medium' });
    setS({ ...s, seats: next });
  };
  const setSeat = (i: number, patch: Partial<SeatSetup>) => {
    setS({ ...s, seats: s.seats.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  };
  const toggleKind = (i: number) => {
    const cur = s.seats[i];
    const humanCount = s.seats.filter((x) => x.kind === 'human').length;
    if (cur.kind === 'human') setSeat(i, { kind: 'bot', name: botName(i) });
    else setSeat(i, { kind: 'human', name: `Player ${humanCount + 1}` });
  };
  const preset = (kind: 'bots' | 'hotseat') => {
    if (kind === 'bots') setS({ ...s, seats: defaultSeats(Math.max(min, Math.min(6, max))) });
    else setS({ ...s, seats: Array.from({ length: Math.max(min, 2) }, (_, i) => ({ kind: 'human', name: `Player ${i + 1}`, level: 'medium' })) });
  };
  const humans = s.seats.filter((x) => x.kind === 'human').length;
  const valid = s.bigBlind > 0 && s.smallBlind > 0 && s.smallBlind <= s.bigBlind && s.startingStack >= s.bigBlind * 2;

  return (
    <div className="setup">
      <div className="setup-card">
        <div className="eyebrow">Foundry Arcade · Poker</div>
        <h1><span className="suit-mark">♠</span> {VARIANT.name}</h1>
        <p className="tag">{VARIANT.tagline}</p>
        <ol className="how-short">
          <li><b>Play Hold'em.</b> Bet, call, fold as normal.</li>
          <li><b>Two left on the river?</b> You both secretly pick <span className="g">SPLIT</span> or <span className="r">STEAL</span>.</li>
          <li><b>Split + split</b> is a showdown. <b>One steals</b>: they take it all. <b>Both steal</b>: each pays the pot again and it rolls over.</li>
        </ol>

        <div className="mode-pick">
          <button className={`mode ${humans === 1 ? 'on' : ''}`} onClick={() => preset('bots')}>
            <b>Vs bots</b><span>You against up to five bots at three skill levels.</span>
          </button>
          <button className={`mode ${humans > 1 ? 'on' : ''}`} onClick={() => preset('hotseat')}>
            <b>Hot-seat</b><span>Friends share one screen. Cards hide between turns.</span>
          </button>
        </div>

        <div className="seat-count">
          <span>Seats</span>
          <div className="seg">
            {Array.from({ length: max - min + 1 }, (_, k) => min + k).map((n) => (
              <button key={n} className={s.seats.length === n ? 'on' : ''} onClick={() => setSeats(n)}>{n}</button>
            ))}
          </div>
        </div>

        <div className="seat-list">
          {s.seats.map((seat, i) => (
            <div key={i} className={`seat-row ${seat.kind}`}>
              <span className="seat-num">{i + 1}</span>
              <button className={`kind-btn ${seat.kind}`} onClick={() => toggleKind(i)} title="Switch human / bot">
                {seat.kind === 'human' ? 'Human' : 'Bot'}
              </button>
              <input
                className="seat-name"
                value={seat.name}
                maxLength={14}
                onChange={(e) => setSeat(i, { name: e.target.value })}
                aria-label={`Seat ${i + 1} name`}
              />
              {seat.kind === 'bot' ? (
                <div className="seg small-seg">
                  {LEVELS.map((l) => (
                    <button key={l.id} className={seat.level === l.id ? 'on' : ''} onClick={() => setSeat(i, { level: l.id })}>{l.label}</button>
                  ))}
                </div>
              ) : (
                <span className="seat-hint">{humans > 1 ? 'passes the device' : 'that’s you'}</span>
              )}
            </div>
          ))}
        </div>

        <div className="form-grid">
          <label>Starting stack
            <NumberField value={s.startingStack} min={20} max={1000000} onCommit={(n) => setS({ ...s, startingStack: n })} />
          </label>
          <label>Blinds
            <span className="blinds-in">
              <NumberField value={s.smallBlind} min={1} max={100000} onCommit={(n) => setS({ ...s, smallBlind: n })} ariaLabel="Small blind" />
              <span>/</span>
              <NumberField value={s.bigBlind} min={1} max={100000} onCommit={(n) => setS({ ...s, bigBlind: n })} ariaLabel="Big blind" />
            </span>
          </label>
          <label className="toggle-line">
            <span><input type="checkbox" checked={s.blindsUp} onChange={(e) => setS({ ...s, blindsUp: e.target.checked })} /> Blinds go up</span>
            <small>every {s.handsPerLevel} hands, so games finish</small>
          </label>
        </div>

        <div className="setup-actions">
          {humans === 0 && <p className="warn">Make at least one seat human.</p>}
          {!valid && <p className="warn">Blinds need small ≤ big, and stacks of at least two big blinds.</p>}
          {canResume && <button className="btn ghost" onClick={onResume}>Resume last game</button>}
          <button className="btn primary big" disabled={!valid || s.seats.length < 2 || humans === 0} onClick={() => onStart(s)}>
            Deal me in
          </button>
        </div>
      </div>
    </div>
  );
}
