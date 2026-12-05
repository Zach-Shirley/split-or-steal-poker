import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerAction } from '../engine/types';
import { LocalTable, type Snapshot } from '../host/table';
import { DEFAULT_SETTINGS, loadJSON, saveJSON, type GameSettings, type Preferences } from '../host/settings';
import { VARIANT } from '../variant';
import { ActionBar } from './ActionBar';
import { DecisionPanel, PassScreen } from './Decision';
import { chips } from './format';
import { Setup } from './Setup';
import { SidePanel } from './SidePanel';
import { clearHistory, useHistory } from './stats';
import { Tutorial, tutorialSeen } from './Tutorial';
import { setSoundEnabled, sfx } from './sound';
import { Table, ordinal } from './Table';

// A fresh Game (and so fresh stats) for every new table, but not for a re-render of the same one.
const tableIds = new WeakMap<LocalTable, number>();
let nextTableId = 0;
const tableKey = (t: LocalTable) => { if (!tableIds.has(t)) tableIds.set(t, nextTableId++); return tableIds.get(t)!; };

export function App() {
  const [table, setTable] = useState<LocalTable | null>(null);
  const settings = loadJSON<GameSettings>('settings', DEFAULT_SETTINGS);

  const start = (s: GameSettings, resume = false) => {
    if (!resume) {
      saveJSON('settings', s);
      LocalTable.clearSession();
      clearHistory();
    }
    const t = new LocalTable(s, { resume });
    setTable(t);
    setTimeout(() => t.nextHand(), 300);
  };

  useEffect(() => () => table?.destroy(), [table]);

  if (!table) return <Setup initial={settings} onStart={(s) => start(s)} onResume={() => start(settings, true)} />;
  return <Game key={tableKey(table)} table={table} onQuit={() => { table.destroy(); setTable(null); }} onRestart={(s) => { table.destroy(); start(s); }} />;
}

function useSnapshot(table: LocalTable): Snapshot {
  return useSyncExternalStore(useCallback((cb) => table.subscribe(cb), [table]), table.getSnapshot);
}

function Game({ table, onQuit, onRestart }: { table: LocalTable; onQuit: () => void; onRestart: (s: GameSettings) => void }) {
  const snap = useSnapshot(table);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(() => !tutorialSeen());
  const history = useHistory(snap);
  const { view } = snap;
  useSounds(snap);

  const act = (a: PlayerAction) => table.act(a);
  const passName = snap.passTo ? snap.players.find((p) => p.id === snap.passTo)?.name ?? '' : null;
  const myTurn = !!view?.legal;
  const deciding = !!view?.decision;

  return (
    <div className="game">
      <header className="topbar">
        <div className="brand"><span className="suit-mark">♠</span> {VARIANT.name}</div>
        <div className="tb-info">
          <span>Hand <b>#{view?.handNumber ?? 0}</b></span>
          <span>Blinds <b>{snap.blinds.sb}/{snap.blinds.bb}</b></span>
          {snap.settings.blindsUp && <span>Up in <b>{snap.handsUntilLevel}</b></span>}
          {snap.carry > 0 && (!view || view.phase === 'complete') && <span className="carry-pill">Next pot <b>{chips(snap.carry)}</b></span>}
        </div>
        <div className="tb-actions">
          <button className="icon-btn" aria-label="How to play" onClick={() => setTutorialOpen(true)}>?</button>
          <button className="icon-btn" onClick={() => setSettingsOpen(true)}>Settings</button>
          <button className="icon-btn" onClick={onQuit}>Menu</button>
        </div>
      </header>

      <div className="main">
        <div className="play">
          <Table snap={snap} history={history} />
          <div className="controls">
            {myTurn && view ? (
              <ActionBar view={view} onAct={act} />
            ) : deciding && view ? (
              <DecisionPanel view={view} onChoose={(id) => table.choose(id)} />
            ) : (
              <StatusBar snap={snap} onNext={() => table.nextHand()} onHold={() => table.holdAutoDeal()} />
            )}
          </div>
        </div>
        <SidePanel snap={snap} history={history} />
      </div>

      {passName && snap.passTo && <PassScreen name={passName} onReveal={() => table.reveal(snap.passTo!)} />}
      {snap.status === 'game-over' && <GameOver snap={snap} onAgain={() => onRestart(snap.settings)} onMenu={onQuit} />}
      {tutorialOpen && <Tutorial onClose={() => setTutorialOpen(false)} />}
      {settingsOpen && <SettingsModal prefs={snap.prefs} onChange={(p) => table.setPrefs(p)} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function StatusBar({ snap, onNext, onHold }: { snap: Snapshot; onNext: () => void; onHold: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!snap.autoDealAt) return;
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [snap.autoDealAt]);
  useEffect(() => {
    if (snap.status !== 'hand-over') return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-back')) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'n') { e.preventDefault(); onNext(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snap.status, onNext]);

  const view = snap.view;
  const name = (id: string | null) => snap.players.find((p) => p.id === id)?.name ?? '';
  let text: string;
  if (snap.status === 'game-over') text = 'Game over.';
  else if (snap.status === 'hand-over') text = !view ? 'Ready to deal.' : 'Hand over.';
  else if (snap.thinkingId) text = `${name(snap.thinkingId)} is thinking…`;
  else if (view?.runout) text = 'All-in. Running out the board…';
  else if (view?.toActId) text = `Waiting for ${name(view.toActId)}…`;
  else text = 'Dealing…';
  const secs = snap.autoDealAt ? Math.max(0, Math.ceil((snap.autoDealAt - Date.now()) / 1000)) : null;

  return (
    <div className={`status-bar ${snap.status === 'hand-over' ? 'win' : ''}`}>
      <span>{text}</span>
      {snap.status === 'hand-over' && (
        <>
          {secs !== null && <button className="icon-btn" onClick={onHold}>Hold ({secs}s)</button>}
          <button className="btn primary" onClick={onNext}>Next hand <kbd>N</kbd></button>
        </>
      )}
    </div>
  );
}

function GameOver({ snap, onAgain, onMenu }: { snap: Snapshot; onAgain: () => void; onMenu: () => void }) {
  const humans = snap.players.filter((p) => p.isHuman);
  const winner = snap.players.find((p) => p.id === snap.winnerId);
  const solo = humans.length === 1 ? humans[0] : null;
  let title = winner ? `${winner.name} wins the table` : 'Game over';
  if (solo && winner?.id === solo.id) title = 'You win the table!';
  else if (solo && solo.busted) title = `You finished ${ordinal(solo.finish ?? snap.players.length)}`;
  return (
    <div className="modal-back">
      <div className="modal gameover">
        <div className="eyebrow">Game over</div>
        <h2>{title}</h2>
        <ol className="standings">
          {snap.players.slice().sort((a, b) => (a.finish ?? 0) - (b.finish ?? 0) || b.stack - a.stack).map((p) => (
            <li key={p.id}><span>{p.finish ? ordinal(p.finish) : '—'}</span><b>{p.name}</b><span>{p.busted ? 'out' : chips(p.stack)}</span></li>
          ))}
        </ol>
        <div className="modal-foot">
          <button className="btn ghost" onClick={onMenu}>Menu</button>
          <button className="btn primary" onClick={onAgain}>Play again</button>
        </div>
      </div>
    </div>
  );
}

function SettingsModal({ prefs, onChange, onClose }: { prefs: Preferences; onChange: (p: Partial<Preferences>) => void; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const speeds = [{ v: 1.6, l: 'Relaxed' }, { v: 1, l: 'Normal' }, { v: 0.5, l: 'Fast' }];
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <div className="set-row">
          <span>Game speed</span>
          <div className="seg">
            {speeds.map((s) => <button key={s.v} className={prefs.speed === s.v ? 'on' : ''} onClick={() => onChange({ speed: s.v })}>{s.l}</button>)}
          </div>
        </div>
        <label className="toggle"><input type="checkbox" checked={prefs.sound} onChange={(e) => onChange({ sound: e.target.checked })} /><span>Sound effects</span></label>
        <label className="toggle"><input type="checkbox" checked={prefs.fourColor} onChange={(e) => onChange({ fourColor: e.target.checked })} /><span>Four-color deck<small>Clubs green, diamonds blue.</small></span></label>
        <label className="toggle"><input type="checkbox" checked={prefs.autoDeal} onChange={(e) => onChange({ autoDeal: e.target.checked })} /><span>Auto-deal the next hand</span></label>
        <div className="modal-foot"><span /><button className="btn primary" onClick={onClose}>Done</button></div>
      </div>
    </div>
  );
}

/** Synthesized sound effects driven by snapshot changes. */
function useSounds(snap: Snapshot) {
  const prev = useRef<Snapshot | null>(null);
  useEffect(() => {
    setSoundEnabled(snap.prefs.sound);
    const p = prev.current;
    prev.current = snap;
    if (p && p.status !== 'game-over' && snap.status === 'game-over') {
      const hs = snap.players.filter((x) => x.isHuman);
      (hs.length === 1 && snap.winnerId === hs[0].id ? sfx.fanfare : sfx.lose)();
    }
    const v = snap.view;
    if (!p || !v) return;
    const pv = p.view;
    if (!pv || pv.handNumber !== v.handNumber) { sfx.card(); return; }
    const added = v.events.slice(pv.events.length);
    for (const e of added) {
      if (e.t === 'street') sfx.card();
      else if (e.t === 'action') {
        if (e.type === 'fold') sfx.fold();
        else if (e.type === 'check') sfx.check();
        else if (e.allIn) sfx.allin();
        else sfx.chips();
      } else if (e.t === 'award' && e.id === snap.viewerId) (e.amount >= v.config.bigBlind * 20 ? sfx.bigwin : sfx.win)();
      else if (e.t === 'reveal') sfx.turn();
    }
    if (v.legal && !pv.legal) sfx.turn();
  }, [snap]);
}
