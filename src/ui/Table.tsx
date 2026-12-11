import { useMemo, type CSSProperties, useEffect, useState } from 'react';
import type { Card as CardT } from '../engine/cards';
import type { PlayerView } from '../engine/view';
import type { Snapshot, TablePlayer } from '../host/table';
import { VARIANT } from '../variant';
import { Card } from './Card';
import { ChipStack } from './Chips';
import { chips, seatLabels } from './format';
import { RevealStage } from './RevealStage';
import { reputationFor } from './reputation';
import type { HandRecord } from './stats';

const ranking = VARIANT.rules.ranking;

interface SeatGeom { x: number; y: number; bx: number; by: number }

/** Seats around an ellipse, the anchor seat at the bottom, then clockwise. */
function geometry(n: number, narrow: boolean): SeatGeom[] {
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const g = { x: 50 + 46 * c, y: 50 + 43 * s, bx: 50 + 29 * c, by: 50 + 25 * s };
    // On a phone the board is nearly as wide as the table, so side seats must stay
    // above or below it or they hide the first and last community cards.
    if (narrow && Math.abs(c) > 0.5) {
      const upper = s < 0.15;
      g.y = upper ? Math.min(g.y, 21) : Math.max(g.y, 78);
      g.by = upper ? g.y + 1 : g.y - 3;
      g.bx = c < 0 ? 36 : 64;
    }
    return g;
  });
}

const NARROW = '(max-width: 600px)';
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function Table({ snap, history = [] }: { snap: Snapshot; history?: HandRecord[] }) {
  const { view, players: tablePlayers, prefs } = snap;
  // Keep the first human at the bottom of the screen.
  const anchor = Math.max(0, tablePlayers.findIndex((p) => p.isHuman));
  const narrow = useNarrow();
  const geo = useMemo(() => geometry(tablePlayers.length, narrow), [tablePlayers.length, narrow]);
  const labels = view ? seatLabels(view.events) : {};
  const complete = view?.phase === 'complete';
  const results = complete ? view!.results ?? [] : [];

  // Best five cards per visible hand, for highlights and hand names.
  const bestByPlayer = useMemo(() => {
    const m = new Map<string, { best: Set<CardT>; desc: string; short: string }>();
    if (!view || view.board.length < 3) return m;
    for (const p of view.players) {
      if (p.folded || p.hole.some((c) => c === null)) continue;
      const v = ranking.evaluate([...(p.hole as CardT[]), ...view.board]);
      m.set(p.id, { best: new Set(v.best), desc: ranking.describe(v), short: ranking.short(v) });
    }
    return m;
  }, [view]);

  const winnerIds = new Set(results.flatMap((r) => r.winners));
  const mainWinner = results[0]?.winners[0];
  const highlight = complete && mainWinner && results[0].description ? bestByPlayer.get(mainWinner)?.best ?? null : null;
  const winnings: Record<string, number> = {};
  for (const r of results) for (const [id, amt] of Object.entries(r.shares)) winnings[id] = (winnings[id] ?? 0) + amt;
  const pv = (tp: TablePlayer): PlayerView | undefined => view?.players.find((p) => p.id === tp.id);
  const decision = view?.decision ?? null;
  const potShown = complete ? results.reduce((a, r) => a + r.amount, 0) : view?.pot ?? snap.carry;

  return (
    <div className="table-wrap">
      <div className="rail">
        <div className="felt">
          <div className="felt-logo">{VARIANT.feltLabel}</div>
          <div className="board">
            {Array.from({ length: 5 }, (_, i) => {
              const c = view?.board[i];
              return c === undefined ? (
                <div key={`slot${i}`} className="card-slot" />
              ) : (
                <Card
                  key={`${view!.handNumber}-${c}`}
                  card={c}
                  size="lg"
                  fourColor={prefs.fourColor}
                  className="flip-in"
                  delay={i < 3 && view!.street === 'flop' ? i * 120 : 0}
                  glow={!!highlight?.has(c)}
                  dim={!!highlight && !highlight.has(c)}
                />
              );
            })}
          </div>
          {view && !complete && view.collectedPot > 0 && (
            <ChipStack amount={view.collectedPot} size="md" label={false} className="pot-chips" key={`pot-${view.street}`} />
          )}
          {(view || snap.carry > 0) && (
            <div className="pot">
              Pot <b>{chips(potShown)}</b>
              {!complete && view && view.carryIn > 0 && <span className="pot-sub"> (incl. {chips(view.carryIn)} carried)</span>}
              {!view && <span className="pot-sub"> waiting for the next hand</span>}
            </div>
          )}
          {complete && view?.events.some((e) => e.t === 'reveal') && (
            <RevealStage view={view} names={(id) => tablePlayers.find((t) => t.id === id)?.name ?? id} speed={prefs.speed} soundOn={prefs.sound} />
          )}
          {complete && <WinnerBanner snap={snap} bestByPlayer={bestByPlayer} />}
        </div>
      </div>

      {tablePlayers.map((tp, k) => {
        const g = geo[(k - anchor + tablePlayers.length) % tablePlayers.length];
        const p = pv(tp);
        const isViewer = tp.id === snap.viewerId;
        const toAct = view?.toActId === tp.id && !complete;
        const thinking = snap.thinkingId === tp.id;
        const best = bestByPlayer.get(tp.id);
        const won = complete && winnerIds.has(tp.id);
        const showHighlight = complete && best && results.some((r) => r.description);
        const deciding = decision?.ids.includes(tp.id);
        const locked = decision?.locked.includes(tp.id);
        const badge = view ? VARIANT.ui?.seatBadge?.(view, tp.id) : null;
        const stack = p ? p.stack : tp.stack;
        const rep = tp.isHuman && tp.id === snap.viewerId ? null : reputationFor(history, tp.id);
        return (
          <div key={tp.id}>
            <div
              className={`seat ${isViewer ? 'hero' : ''} ${p?.folded ? 'folded' : ''} ${toAct || (deciding && !locked) ? 'to-act' : ''} ${won ? 'won' : ''} ${tp.busted ? 'busted' : ''} ${!p && !tp.busted && view ? 'sitting-out' : ''}`}
              style={{ left: `${g.x}%`, top: `${g.y}%` }}
              data-seat={tp.id}
            >
              <div className="hole">
                {p && !(p.folded && !isViewer) && p.hole.map((c, j) => (
                  <Card
                    key={`${view!.handNumber}-${j}-${c === null ? 'x' : c}`}
                    card={c}
                    size={isViewer ? 'lg' : 'md'}
                    fourColor={prefs.fourColor}
                    className={c !== null && !isViewer ? 'flip-in' : 'deal-in'}
                    delay={j * 160 + k * 40}
                    glow={!!showHighlight && c !== null && won && best!.best.has(c)}
                    dim={!!showHighlight && c !== null && !best!.best.has(c)}
                  />
                ))}
                {p?.mucked && <div className="muck-tag">Mucked</div>}
              </div>
              {!tp.busted && stack > 0 && (
                <ChipStack amount={stack} size="xs" label={false} className="seat-stack" key={`st-${stack}`} />
              )}
              <div className={`plate ${thinking ? 'thinking' : ''}`}>
                <div className="plate-top">
                  {badge && <span className="seat-badge" title={badge.title}>{badge.icon}</span>}
                  <span className="pname">{tp.name}</span>
                  {p && <span className="pos-badge">{p.position}</span>}
                </div>
                <div className="pstack">
                  {tp.busted ? `Out${tp.finish ? ` · ${ordinal(tp.finish)}` : ''}` : chips(stack)}
                  {p?.allIn && !complete && <span className="allin-tag">ALL-IN</span>}
                </div>
                <div className="pstyle">{tp.isHuman ? 'Human' : `${tp.level} bot`}</div>
                {rep && <div className={`rep-tag rep-${rep.label.toLowerCase()}`} title={rep.title}>{rep.label}</div>}
                {deciding && <div className={`bubble ${locked ? 'b-locked' : 'b-deciding'}`}>{locked ? (decision!.visible[tp.id] ? decision!.visible[tp.id] : 'Locked') : 'Choosing…'}</div>}
                {!deciding && labels[tp.id] && !complete && <div className={`bubble b-${labels[tp.id].toLowerCase().replace(/\W/g, '')}`}>{labels[tp.id]}</div>}
                {won && <div className="win-amt">+{chips(winnings[tp.id] ?? 0)}</div>}
                {showHighlight && best && <div className="hand-name">{best.short}</div>}
                {isViewer && !complete && best && !p?.folded && <div className="hand-name live">{best.short}</div>}
              </div>
              {view?.buttonId === tp.id && <div className="dealer-btn" title="Dealer button">D</div>}
            </div>
            {p && p.committed > 0 && !complete && (
              <ChipStack
                amount={p.committed}
                className="bet bet-fly"
                style={{ left: `${g.bx}%`, top: `${g.by}%`, '--from-x': `${g.x}%`, '--from-y': `${g.y}%` } as CSSProperties}
                key={`${view!.street}-${p.committed}`}
              />
            )}
            {won && (winnings[tp.id] ?? 0) > 0 && (
              <ChipStack
                amount={winnings[tp.id]}
                className="bet win-chips"
                style={{ left: `${g.bx}%`, top: `${g.by}%`, '--from-x': '50%', '--from-y': '50%' } as CSSProperties}
                key={`win-${view!.handNumber}`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function WinnerBanner({ snap, bestByPlayer }: { snap: Snapshot; bestByPlayer: Map<string, { best: Set<CardT>; desc: string }> }) {
  const view = snap.view!;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? id;
  const results = view.results ?? [];
  const notes = view.events.filter((e) => e.t === 'note').map((e) => (e.t === 'note' ? e.text : ''));
  return (
    <div className="winner-banner">
      {results.map((r, k) => {
        const best = r.description ? bestByPlayer.get(r.winners[0]) : undefined;
        const split = r.winners.length > 1;
        if (r.winners.length === 0) return null;
        return (
          <div key={k} className="wb-row">
            {results.length > 1 && <span className="wb-pot">{r.name}</span>}
            <span className="wb-text">
              {split ? (
                <>Split: {r.winners.map(name).join(' & ')} ({r.winners.map((id) => chips(r.shares[id])).join(' / ')})</>
              ) : (
                <><b>{name(r.winners[0])}</b> {name(r.winners[0]) === 'You' ? 'win' : 'wins'} {chips(r.shares[r.winners[0]])}</>
              )}
              {r.description ? <> with <b>{r.description.split(' (')[0]}</b></> : !notes.length && <span className="muted"> · everyone else folded</span>}
            </span>
            {best && (
              <span className="wb-cards">
                {[...best.best].map((c) => <Card key={c} card={c} size="sm" fourColor={snap.prefs.fourColor} />)}
              </span>
            )}
          </div>
        );
      })}
      {notes.map((n, k) => <div key={`n${k}`} className="wb-note">{n}</div>)}
      {view.carryOut > 0 && <div className="wb-note carry">{chips(view.carryOut)} rolls into the next pot</div>}
    </div>
  );
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
