// Tiny synthesized sound effects (no audio files).
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noise(duration: number, freq: number, gain: number, q = 1) {
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * duration);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

function tone(freq: number, duration: number, gain: number, type: OscillatorType = 'sine', when = 0) {
  const a = ac();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = a.currentTime + when;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + duration + 0.05);
}

export const sfx = {
  /** Last-seconds countdown tick for timed choices. */
  tick: () => tone(1500, 0.05, 0.07, 'square'),
  /** All-in: chips pushed, then a rising swell. */
  allin: () => {
    tone(2400, 0.05, 0.08, 'triangle'); tone(3100, 0.05, 0.07, 'triangle', 0.05); tone(2700, 0.06, 0.06, 'triangle', 0.1);
    tone(180, 0.5, 0.1, 'sawtooth', 0.12); tone(270, 0.5, 0.08, 'sawtooth', 0.2); tone(360, 0.45, 0.07, 'sawtooth', 0.3);
  },
  /** A big pot taken down: the win chime with a sparkle on top. */
  bigwin: () => {
    tone(660, 0.18, 0.12); tone(880, 0.18, 0.12, 'sine', 0.12); tone(1320, 0.3, 0.1, 'sine', 0.24);
    tone(1760, 0.5, 0.08, 'sine', 0.38); tone(2217, 0.6, 0.06, 'sine', 0.5);
  },
  fanfare: () => {
    [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.35, 0.12, 'triangle', k * 0.14));
    tone(1047, 1.1, 0.12, 'triangle', 0.6); tone(1319, 1.1, 0.09, 'sine', 0.6); tone(1568, 1.1, 0.07, 'sine', 0.6);
  },
  lose: () => { tone(392, 0.4, 0.1, 'triangle'); tone(330, 0.4, 0.1, 'triangle', 0.25); tone(262, 0.9, 0.11, 'triangle', 0.5); },
  card: () => noise(0.09, 2800, 0.35, 0.8),
  chips: () => {
    tone(2400, 0.05, 0.08, 'triangle');
    tone(3100, 0.05, 0.06, 'triangle', 0.04);
    tone(2700, 0.06, 0.05, 'triangle', 0.08);
  },
  check: () => {
    noise(0.05, 300, 0.6, 2);
    setTimeout(() => noise(0.05, 300, 0.5, 2), 110);
  },
  fold: () => noise(0.18, 1500, 0.25, 0.5),
  win: () => {
    tone(660, 0.18, 0.12);
    tone(880, 0.18, 0.12, 'sine', 0.12);
    tone(1320, 0.3, 0.1, 'sine', 0.24);
  },
  turn: () => tone(880, 0.12, 0.08, 'sine'),
  /** Reveal show: a card whoosh, then a sting that matches the verdict. */
  flip: () => { noise(0.22, 900, 0.5, 0.8); tone(180, 0.18, 0.1, 'triangle'); },
  trust: () => { tone(523, 0.5, 0.1); tone(659, 0.5, 0.1, 'sine', 0.1); tone(784, 0.7, 0.1, 'sine', 0.2); },
  betrayal: () => { tone(220, 0.35, 0.14, 'sawtooth'); tone(233, 0.5, 0.12, 'sawtooth', 0.04); noise(0.3, 400, 0.5, 1); },
  doublecross: () => { tone(55, 0.9, 0.3, 'sine'); tone(110, 0.7, 0.14, 'sawtooth'); tone(116, 0.7, 0.12, 'sawtooth', 0.05); noise(0.6, 250, 0.7, 0.7); },
};
