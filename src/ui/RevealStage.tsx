import { useEffect, useState } from 'react';
import type { TableView } from '../engine/view';
import { REVEAL_MS } from '../host/table';
import { chips } from './format';
import { sfx } from './sound';

interface Props { view: TableView; names: (id: string) => string; speed: number; soundOn: boolean }

/**
 * The big moment: both choices are revealed together. A beat of silence, a countdown,
 * two doors flipping at once, then what it means. Shown over the table so the hot-seat
 * players all watch the same screen. Tap to skip.
 */
export function RevealStage({ view, names, speed, soundOn }: Props) {
  const reveal = view.events.find((e) => e.t === 'reveal');
  const [gone, setGone] = useState(false);
  const total = REVEAL_MS * speed;

  useEffect(() => {
    setGone(false);
    const t = setTimeout(() => setGone(true), total);
    const cues: ReturnType<typeof setTimeout>[] = [];
    if (soundOn) {
      const sting = Object.values(reveal?.t === 'reveal' ? reveal.choices : {}).filter((c) => c === 'steal').length;
      const verdictSfx = sting === 2 ? sfx.doublecross : sting === 1 ? sfx.betrayal : sfx.trust;
      for (const [ms, fn] of [[600, sfx.turn], [1250, sfx.turn], [1900, sfx.turn], [2300, sfx.flip], [2460, sfx.flip], [3100, verdictSfx]] as const) cues.push(setTimeout(fn, ms * speed));
    }
    return () => { clearTimeout(t); cues.forEach(clearTimeout); };
  }, [view.handNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!reveal || reveal.t !== 'reveal' || gone) return null;
  const ids = view.decision?.ids ?? Object.keys(reveal.choices);
  const [a, b] = Object.keys(reveal.choices);
  const steals = ids.filter((id) => reveal.choices[id] === 'steal');
  const charges = view.events.flatMap((e) => (e.t === 'charge' ? [e] : []));
  const note = view.events.flatMap((e) => (e.t === 'note' ? [e.text] : [])).join(' ');
  const kind = steals.length === 2 ? 'double' : steals.length === 1 ? 'steal' : 'split';
  // Both stole but the cards decide: nothing rolled over, and any last chips paid are already in the pot.
  const showdown = kind === 'double' && !view.carryOut;
  const pot = (view.results ?? []).reduce((x, r) => x + r.amount, 0) - (showdown ? charges.reduce((x, c) => x + c.amount, 0) : 0);
  const verdict =
    kind === 'split' ? { big: 'TRUST HOLDS', small: 'Both split. Cards decide it.' }
    : kind === 'steal' ? { big: 'BETRAYAL', small: `${names(steals[0])} ${names(steals[0]) === 'You' ? 'steal' : 'steals'} ${chips(view.results?.[0]?.amount ?? pot)}.` }
    : { big: 'DOUBLE CROSS', small: showdown ? (charges.length ? 'Both stole and paid their last chips. Showdown.' : 'Both stole with nothing left to pay. Showdown.') : 'You both went for it. Everything rolls over.' };

  const step = (ms: number) => ({ animationDelay: `${ms * speed}ms` });
  return (
    <div className={`reveal-stage rv-${kind}`} style={{ '--rv': `${speed}` } as React.CSSProperties} onClick={() => setGone(true)}>
      <div className="rv-flash" style={step(1950)} />
      <div className="rv-rain" aria-hidden>
        {Array.from({ length: kind === 'double' ? 26 : 16 }, (_, k) => (
          <i key={k} style={{ left: `${(k * 37 + 11) % 100}%`, animationDelay: `${(3100 + (k % 7) * 140) * speed}ms`, animationDuration: `${(1700 + (k % 5) * 260) * speed}ms` }} />
        ))}
      </div>
      <div className="rv-inner">
        <div className="rv-eyebrow">Heads up on the river · pot {chips(pot)}</div>
        <div className="rv-count" aria-hidden>
          <span style={step(600)}>3</span><span style={step(1250)}>2</span><span style={step(1900)}>1</span>
        </div>
        <div className="rv-doors">
          {[a, b].map((id, i) => {
            const c = reveal.choices[id];
            return (
              <div key={id} className="rv-door">
                <div className="rv-name">{names(id)}</div>
                <div className="rv-card">
                  <div className="rv-face rv-back" style={step(2300 + i * 160)}><span>?</span></div>
                  <div className={`rv-face rv-front ${c}`} style={step(2300 + i * 160)}>{c === 'steal' ? 'STEAL' : 'SPLIT'}</div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="rv-verdict" style={step(3100)}>
          <div className="rv-big">{verdict.big}</div>
          <div className="rv-small">{verdict.small}</div>
          {charges.length > 0 && (
            <div className="rv-charges">
              {charges.map((c, k) => <span key={k}>−{chips(c.amount)} {names(c.id)}</span>)}
            </div>
          )}
          {note && <div className="rv-note">{note}</div>}
        </div>
        <div className="rv-skip">tap to skip</div>
      </div>
    </div>
  );
}
