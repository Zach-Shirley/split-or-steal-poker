import type { HandEvent } from '../engine/types';
import { cardText } from './Card';

export const chips = (n: number) => n.toLocaleString('en-US');

const STREET_NAMES = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;

export interface LogLine {
  kind: 'street' | 'action' | 'result' | 'post';
  text: string;
  id?: string;
}

/** Human-readable action log for a hand. */
export function describeEvents(events: HandEvent[], name: (id: string) => string): LogLine[] {
  const out: LogLine[] = [];
  // "You call" vs "Vera calls": drop the third-person s for you.
  const say = (id: string, verb: string) => `${name(id)} ${name(id) === 'You' ? verb.slice(0, -1) : verb}`;
  for (const e of events) {
    switch (e.t) {
      case 'post':
        out.push({ kind: 'post', id: e.id, text: `${say(e.id, 'posts')} ${e.kind === 'ante' ? 'ante' : e.kind === 'sb' ? 'small blind' : 'big blind'} ${chips(e.amount)}${e.allIn ? ' (all-in)' : ''}` });
        break;
      case 'action': {
        let t: string;
        if (e.type === 'fold') t = say(e.id, 'folds');
        else if (e.type === 'check') t = say(e.id, 'checks');
        else if (e.type === 'call') t = `${say(e.id, 'calls')} ${chips(e.added)}`;
        else if (e.type === 'bet') t = `${say(e.id, 'bets')} ${chips(e.to)}`;
        else t = `${say(e.id, 'raises')} to ${chips(e.to)}`;
        out.push({ kind: 'action', id: e.id, text: t + (e.allIn ? ' (all-in)' : '') });
        break;
      }
      case 'street':
        out.push({ kind: 'street', text: `${STREET_NAMES[e.street]}: ${e.cards.map(cardText).join(' ')}` });
        break;
      case 'refund':
        out.push({ kind: 'result', id: e.id, text: `Uncalled ${chips(e.amount)} returned to ${name(e.id)}` });
        break;
      case 'show':
        out.push({ kind: 'result', id: e.id, text: `${say(e.id, 'shows')} ${e.cards.map(cardText).join(' ')}: ${e.description}` });
        break;
      case 'muck':
        out.push({ kind: 'result', id: e.id, text: say(e.id, 'mucks') });
        break;
      case 'decide':
        out.push({ kind: 'street', text: `${e.ids.map(name).join(' and ')} must choose` });
        break;
      case 'reveal':
        out.push({ kind: 'result', text: Object.entries(e.choices).map(([id, c]) => `${name(id)}: ${c}`).join(' · ') });
        break;
      case 'charge':
        out.push({ kind: 'result', id: e.id, text: `${say(e.id, 'pays')} ${chips(e.amount)} into the ${events.some((x) => x.t === 'carry') ? 'next pot' : 'pot'}` });
        break;
      case 'carry':
        out.push({ kind: 'result', text: `${chips(e.amount)} rolls into the next pot` });
        break;
      case 'note':
        out.push({ kind: 'result', text: e.text });
        break;
      case 'award': {
        const shared = events.filter((x) => x.t === 'award' && x.potName === e.potName).length > 1;
        out.push({ kind: 'result', id: e.id, text: `${say(e.id, shared ? 'splits' : 'wins')} ${chips(e.amount)} from the ${e.potName.toLowerCase()}${e.description ? ` with ${e.description}` : ''}` });
        break;
      }
    }
  }
  return out;
}

/** Last visible action label per player on the current street, for seat bubbles. */
export function seatLabels(events: HandEvent[]): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const e of events) {
    if (e.t === 'street') {
      for (const k of Object.keys(labels)) delete labels[k];
    } else if (e.t === 'post') {
      labels[e.id] = e.kind === 'sb' ? 'SB' : e.kind === 'bb' ? 'BB' : 'Ante';
    } else if (e.t === 'action') {
      labels[e.id] = e.allIn && e.type !== 'fold' && e.type !== 'check'
        ? 'All-in'
        : e.type === 'fold' ? 'Fold' : e.type === 'check' ? 'Check' : e.type === 'call' ? 'Call' : e.type === 'bet' ? 'Bet' : 'Raise';
    }
  }
  return labels;
}
