/**
 * What really sounds together: plays a scene through the real phase machine and the real band
 * on a fake audio context that keeps every gain automation, works out how loud each note is
 * at any time, and reports the times when notes that share no triad overlap.
 *
 * What is measured is each note on its own way out of the band. The room (reverberation), the
 * filters and the effects are not in it. Nobody listens to anything here.
 */
import { PlayFlow } from '../../src/ui/flow.js';
import { createBand } from '../../src/ui/band.js';
import { chordAt } from '../../src/ui/score.js';

const RATE = 8000;
/** A note counts while it is above a hundredth of its own peak. */
const HEARD = 0.01;
/** The longest delay on the way through the tape: the fixed part and the wow. */
const WOW = 0.00165;

/** An AudioParam that remembers its automation and can say its value at any time. */
class Param {
  value = 0;
  events = [];
  add(event) {
    this.events.push(event);
    this.events.sort((a, b) => a.t - b.t);
  }
  setValueAtTime(v, t) { this.add({ kind: 'set', v, t }); }
  linearRampToValueAtTime(v, t) { this.add({ kind: 'ramp', v, t }); }
  exponentialRampToValueAtTime(v, t) { this.linearRampToValueAtTime(v, t); }
  setTargetAtTime(v, t, tau) { this.add({ kind: 'target', v, t, tau }); }
  setValueCurveAtTime() {}
  cancelScheduledValues(t) { this.events = this.events.filter((event) => event.t < t); }
  at(time) {
    let value = this.value;
    let from = 0;
    let target = null;
    const now = (t) => (target ? target.v + (value - target.v) * Math.exp(-(t - from) / target.tau) : value);
    for (const event of this.events) {
      if (event.kind === 'ramp') {
        if (time < event.t) return value + ((event.v - value) * (time - from)) / (event.t - from);
        [value, target] = [event.v, null];
      } else {
        if (time < event.t) return now(time);
        value = event.kind === 'set' ? event.v : now(event.t);
        target = event.kind === 'target' ? event : null;
      }
      from = event.t;
    }
    return now(time);
  }
}

/** An audio context on a fake clock. `starts` lists every source that was started. */
export function fakeContext(clock) {
  const starts = [];
  const node = (kind) => {
    const made = {
      kind, next: [], stopAt: Infinity, startAt: null, setPeriodicWave() {},
      connect(to) { made.next.push(to); return to; },
      start(t = clock.now() / 1000) { made.startAt = t; starts.push(made); },
      stop(t = clock.now() / 1000) { made.stopAt = t; },
    };
    for (const name of ['gain', 'frequency', 'detune', 'Q', 'pan', 'delayTime', 'threshold', 'knee', 'ratio', 'attack', 'release']) made[name] = new Param();
    return made;
  };
  return {
    starts,
    state: 'running',
    destination: node('out'),
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    close: () => Promise.resolve(),
    sampleRate: RATE,
    get currentTime() { return clock.now() / 1000; },
    createDynamicsCompressor: () => node('limiter'),
    createConvolver: () => node('room'),
    createGain: () => node('gain'),
    createOscillator: () => node('osc'),
    createBufferSource: () => node('buffer'),
    createBiquadFilter: () => node('filter'),
    createStereoPanner: () => node('pan'),
    createWaveShaper: () => node('shaper'),
    createDelay: () => node('delay'),
    createPeriodicWave: () => ({}),
    createBuffer(_, length) {
      const data = new Float32Array(length);
      return { length, getChannelData: () => data };
    },
  };
}

export function fakeTime() {
  let now = 0;
  let timers = [];
  return {
    now: () => now,
    set: (fn, ms) => { const timer = { at: now + ms, fn }; timers.push(timer); return timer; },
    clear: (timer) => { timers = timers.filter((t) => t !== timer); },
    /** The page stands still: time goes by and no timer runs until the next `advance`. */
    stall(ms) { now += ms; },
    pending: () => timers.length,
    advance(ms) {
      const end = now + ms;
      for (let next; (next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0]);) {
        timers = timers.filter((t) => t !== next);
        now = Math.max(now, next.at);
        next.fn();
      }
      now = end;
    },
  };
}

/** The loudest moment of a struck note's buffer from each 4 ms on: how it dies away. */
const falls = new WeakMap();
function fallOf(buffer) {
  if (!falls.has(buffer)) {
    const data = buffer.getChannelData(0);
    const step = RATE * 0.004;
    const peaks = Array.from({ length: Math.ceil(data.length / step) }, (_, i) => data.subarray(i * step, (i + 1) * step).reduce((m, v) => Math.max(m, Math.abs(v)), 0));
    falls.set(buffer, (s) => (s < 0 ? 0 : peaks[Math.floor(s / 0.004)] ?? 0));
  }
  return falls.get(buffer);
}

/** When a note is heard, from and to, in seconds; null when it never is. */
function heard({ note, src, cut, t }) {
  const gains = [];
  for (let at = src; at !== cut; at = at.next[0]) if (at.next[0].kind === 'gain') gains.push(at.next[0].gain);
  const fall = src.buffer ? fallOf(src.buffer) : () => 1;
  const loud = (time) => (time < t || time >= src.stopAt ? 0 : gains.reduce((level, gain) => level * gain.at(time), fall(time - t)));
  const steps = [];
  for (let time = t; time < Math.min(src.stopAt, t + 4); time += 0.002) steps.push(loud(time));
  const least = Math.max(...steps, 0) * HEARD;
  const first = steps.findIndex((level) => level > least);
  if (first < 0) return null;
  const last = steps.findLastIndex((level) => level > least);
  const late = note.tape ? src.delay + WOW : 0;
  return { from: t + first * 0.002 + (note.tape ? src.delay - WOW : 0), to: t + (last + 1) * 0.002 + late };
}

const TRIADS = Array.from({ length: 12 }, (_, root) => [3, 4].map((third) => [root, (root + third) % 12, (root + 7) % 12])).flat();

/**
 * @param {object} run
 * @param {object} run.level
 * @param {string[]} run.scripts the player's takes, in order (the tapes left out)
 * @param {number} run.ms milliseconds between presses
 * @param {boolean} [run.tempo] every press is in time, and opening night runs at that pace
 * @returns {{notes: number, clashes: {from: number, ms: number, notes: string[]}[], bent: number, passing: number}}
 *   clashes: overlaps of more than 30 ms outside every triad (or outside the dominant seventh the
 *   replay's score names), notes that bend and passing notes left out and counted instead
 */
export function soundOf({ level, scripts, ms, tempo = false }) {
  const clock = fakeTime();
  const band = createBand(fakeContext(clock), { dry: { kind: 'dry' }, wet: { kind: 'wet' } });
  const all = new Map();
  const { beats, act } = level;
  const host = Object.fromEntries(['sync', 'card', 'toast', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'solved', 'progress', 'help', 'exit'].map((name) => [name, () => {}]));
  let night = false;
  host.music = (notes, replay, chord) => {
    band.play(notes, clock.now() / 1000 + (replay ? 0.045 : 0), chord);
    night ||= Boolean(replay);
    for (const held of band.sounding) {
      if (all.has(held)) continue;
      const beat = replay ? replay.beat : flow.session.beat - 1;
      const named = replay ? chordAt(act, beat, beats) : null;
      const passing = named && held.note.voice === 'clarinet' && ![...named.triad, named.seventh].includes(held.note.midi % 12);
      all.set(held, { passing, named });
      // The tape's own delay, read off the way the note takes.
      for (let at = held.cut; at?.next?.length; at = at.next[0]) if (at.kind === 'delay') held.src.delay = at.delayTime.value;
    }
  };
  host.hush = () => band.hush();
  host.judge = () => (tempo ? { mark: 'in', off: 0 } : null);
  const flow = new PlayFlow({ level, host, clock, pulse: () => (tempo ? ms : null) });
  flow.start();
  flow.command('continue');
  scripts.forEach((script, i) => {
    if (i) {
      clock.advance(700);
      flow.command('continue');
      clock.advance(110);
    }
    for (const action of script) {
      clock.advance(ms);
      flow.command(action);
    }
  });
  clock.advance(20000);
  const spans = [];
  let bent = 0;
  let passing = 0;
  for (const [held, about] of all) {
    const { note } = held;
    if (note.part === 'brush') continue;
    if (note.bend) bent += 1;
    else if (about.passing) passing += 1;
    else {
      const span = heard(held);
      if (span) spans.push({ ...span, pc: note.midi % 12, named: about.named, name: `${note.voice} ${note.midi}` });
    }
  }
  const times = [...new Set(spans.flatMap((span) => [span.from, span.to]))].sort((a, b) => a - b);
  const clashes = [];
  let open = null;
  for (let i = 0; i + 1 < times.length; i += 1) {
    const on = spans.filter((span) => span.from <= times[i] && span.to > times[i]);
    const within = (classes) => on.every((span) => classes.includes(span.pc));
    if (TRIADS.some(within) || on.some(({ named }) => named?.seventh != null && within([...named.triad, named.seventh]))) {
      open = null;
      continue;
    }
    if (!open) clashes.push((open = { from: times[i], ms: 0, notes: on.map(({ name }) => name) }));
    open.ms = (times[i + 1] - open.from) * 1000;
  }
  return { notes: spans.length, clashes: clashes.filter((clash) => clash.ms > 30), longest: Math.max(0, ...clashes.map((clash) => clash.ms)), bent, passing, night, solved: flow.session.status === 'solved' };
}
