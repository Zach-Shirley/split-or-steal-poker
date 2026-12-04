import type { Difficulty } from '../bots/bot';
import { VARIANT } from '../variant';

export interface SeatSetup {
  kind: 'human' | 'bot';
  name: string;
  level: Difficulty;
}

export interface GameSettings {
  seats: SeatSetup[];
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  /** Raise the blinds every `handsPerLevel` hands. */
  blindsUp: boolean;
  handsPerLevel: number;
}

export interface Preferences {
  /** Delay multiplier: 1 normal, 0.5 fast, 1.6 relaxed. */
  speed: number;
  sound: boolean;
  fourColor: boolean;
  autoDeal: boolean;
}

const BOT_NAMES = ['Vera', 'Marco', 'Dex', 'Juno', 'Otis', 'Priya', 'Sal', 'Wren', 'Kofi', 'Ines'];

export const botName = (i: number) => BOT_NAMES[i % BOT_NAMES.length];

export function defaultSeats(n: number): SeatSetup[] {
  return Array.from({ length: n }, (_, i) =>
    i === 0 ? { kind: 'human', name: 'You', level: 'medium' } : { kind: 'bot', name: botName(i - 1), level: 'medium' },
  );
}

export const DEFAULT_SETTINGS: GameSettings = {
  seats: defaultSeats(Math.min(6, VARIANT.seats.max)),
  startingStack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  blindsUp: true,
  handsPerLevel: 10,
};

export const DEFAULT_PREFS: Preferences = { speed: 1, sound: true, fourColor: false, autoDeal: true };

/** Blind multipliers per level; level 0 is the starting blinds. */
const LEVELS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];

export function blindsFor(level: number, sb: number, bb: number): { sb: number; bb: number } {
  const m = LEVELS[Math.min(level, LEVELS.length - 1)];
  const nbb = Math.max(2, Math.round((bb * m) / 2) * 2);
  return { sb: Math.max(1, Math.round((sb / bb) * nbb)), bb: nbb };
}

/** Saved data is namespaced by the variant id so variants on one origin (the arcade) never collide. */
export const storageKey = (name: string) => `${VARIANT.rules.id}:${name}:v1`;

export function loadJSON<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(storageKey(name));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const isObj = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x);
    return isObj(fallback) && isObj(parsed) ? { ...fallback, ...parsed } : parsed;
  } catch {
    return fallback;
  }
}

export function saveJSON(name: string, value: unknown) {
  try {
    localStorage.setItem(storageKey(name), JSON.stringify(value));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}
