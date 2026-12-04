import { useEffect, useState } from 'react';
import { VARIANT } from '../variant';

const KEY = `${VARIANT.rules.id}:tutorial-seen`;
export const tutorialSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* storage unavailable */ } };

interface Step { title: string; lines: string[]; icon: string }

function steps(): Step[] {
  const out: Step[] = [
    { icon: '♠', title: `Welcome to ${VARIANT.name}`, lines: ['It plays like No-Limit Texas Hold\'em with one twist. This two-minute tour covers the twist, the controls and where to find your stats.', 'Win every chip at the table to win the game.'] },
  ];
  const rules = VARIANT.howToPlay;
  for (let i = 0; i < rules.length; i += 2) {
    out.push({ icon: '★', title: rules.length > 2 ? `The twist (${Math.floor(i / 2) + 1}/${Math.ceil(rules.length / 2)})` : 'The twist', lines: rules.slice(i, i + 2) });
  }
  out.push(
    { icon: '⌨', title: 'Your turn', lines: ['Fold, check/call or raise with the buttons. Keys: F fold · C check/call · R raise · A all-in · 1/2/3 bet sizes.', 'Some moments, like a sealed choice or a discard, show a 20-second timer. If it runs out a safe default is picked for you.'] },
    { icon: '▤', title: 'Your tools', lines: ['The side panel has the Hand log, Stats with your hand history, and the full Rules.', 'Settings holds game speed, sound and the four-colour deck. Press the ? button any time to see this tour again.'] },
  );
  return out;
}

export function Tutorial({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const all = steps();
  const s = all[i];
  const last = i === all.length - 1;
  const close = () => { markSeen(); onClose(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); last ? close() : setI((x) => x + 1); }
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal-back tut-back" role="dialog" aria-modal="true" aria-label="How to play">
      <div className="modal tut">
        <div className="tut-icon">{s.icon}</div>
        <h2>{s.title}</h2>
        {s.lines.map((l, k) => <p key={k}>{l}</p>)}
        <div className="tut-dots">{all.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
        <div className="modal-foot">
          <button className="icon-btn" onClick={close}>Skip</button>
          <span style={{ display: 'flex', gap: 8 }}>
            {i > 0 && <button className="icon-btn" onClick={() => setI(i - 1)}>Back</button>}
            <button className="btn primary" onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Start playing' : 'Next'}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
