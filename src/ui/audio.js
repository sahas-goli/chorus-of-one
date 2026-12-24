/**
 * Synthesized sound: every effect is built from oscillators and noise with WebAudio, and the
 * band (band.js) plays the score. The context is created on the first user gesture
 * (`unlock`), never before.
 *
 * Effects and music have a switch each. Both go through the mute, a limiter and a soft
 * ceiling, so that however much happens on one beat, nothing clips.
 */
import { createBand, roomWave } from './band.js';
import { curtainNotes, fanfareNotes, overtureNotes, titleNotes, tonicOf } from './score.js';

const PIECES = { title: titleNotes, curtain: curtainNotes };
/** A beat of a replay is played this long after it is asked for, so that late timers do not show. */
const LEAD = 0.045;

/**
 * Whether the browser will let audio start now. Creating or resuming an AudioContext
 * outside a user activation logs a warning, so `unlock` asks first. Browsers that report
 * activation are believed; for the others, a key that is never an activation (Escape, a
 * bare modifier, Tab) is turned down.
 * @param {Event} [event] the event `unlock` was called from, if any
 * @param {{userActivation?: {isActive: boolean, hasBeenActive: boolean}}} [nav]
 */
export function gestureAllowsAudio(event, nav = globalThis.navigator) {
  const activation = nav?.userActivation;
  if (activation && typeof activation.hasBeenActive === 'boolean') return activation.isActive || activation.hasBeenActive;
  if (event?.type === 'keydown') return !['Escape', 'Esc', 'Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock'].includes(event.key);
  return true;
}

export function createAudio({ muted = false, music = true, effects = true, allowed = gestureAllowsAudio } = {}) {
  let ctx = null;
  let master = null;
  let bus = null;
  let band = null;
  let horns = null;
  let noise = null;
  let clapping = null;
  let isMuted = muted;
  const on = { music, effects };
  let act = 1;
  /** The piece under way: its notes, the time it began and the next note to hand to the band. */
  let piece = null;
  /** The context time of a replay's first beat. */
  let anchor = null;

  /** How loud each bus is when it is on. */
  const LEVEL = { music: 0.75, effects: 1.35 };
  /** @param {'music'|'effects'} kind @param {number} room share that is sent through the room */
  function busFor(kind, room, reverb) {
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const send = ctx.createGain();
    for (const node of [dry, wet]) node.gain.value = on[kind] ? LEVEL[kind] : 0;
    send.gain.value = room;
    dry.connect(master);
    dry.connect(send);
    send.connect(reverb);
    wet.connect(reverb);
    return { dry, wet };
  }

  function ensure() {
    if (ctx) return true;
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) return false;
    try {
      ctx = new Ctor();
      wire();
    } catch {
      // Half a set-up is none: the next gesture tries again.
      ctx?.close?.()?.catch?.(() => {});
      ctx = null;
      return false;
    }
    return true;
  }

  function wire() {
    // A piece that is waiting for sound goes on when there is some.
    ctx.onstatechange = () => {
      if (piece && piece.timer === null) feed();
    };
    const rate = ctx.sampleRate;
    master = ctx.createGain();
    master.gain.value = isMuted ? 0 : 1;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 4;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    // The compressor turns itself up; this takes it back to where quiet sound is unchanged.
    const trim = ctx.createGain();
    trim.gain.value = 0.6;
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i - 1024) / 1024;
      const over = Math.abs(x) - 0.66;
      return over <= 0 ? x : Math.sign(x) * (0.66 + 0.16 * Math.tanh(over / 0.16));
    });
    const reverb = ctx.createConvolver();
    const room = ctx.createBuffer(2, Math.floor(rate * 1.5), rate);
    for (let channel = 0; channel < 2; channel += 1) room.getChannelData(channel).set(roomWave(rate, channel));
    reverb.buffer = room;
    reverb.connect(master);
    master.connect(limiter);
    limiter.connect(trim);
    trim.connect(ceiling);
    ceiling.connect(ctx.destination);
    bus = { music: busFor('music', 0, reverb), effects: busFor('effects', 0.1, reverb) };
    band = createBand(ctx, bus.music);
    horns = createBand(ctx, bus.effects);
    noise = ctx.createBuffer(1, rate, rate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < rate; i += 1) data[i] = Math.random() * 2 - 1;
  }

  /** A pitch of the act's key: `step` semitones above the tonic in the given octave. */
  const pitch = (step, octave = 5) => 440 * 2 ** ((12 * (octave + 1) + ((tonicOf(act) + 5) % 12) - 5 + step - 69) / 12);

  function env(gain, t, peak, attack, decay) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function tone({ type = 'sine', from, to = from, at = 0, attack = 0.005, decay = 0.1, peak = 0.3, vibrato = 0, top = 0 }) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + attack + decay);
    if (vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 18;
      depth.gain.value = vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + attack + decay + 0.05);
    }
    env(gain, t, peak, attack, decay);
    let out = osc;
    if (top) {
      out = ctx.createBiquadFilter();
      out.type = 'lowpass';
      out.frequency.value = top;
      osc.connect(out);
    }
    out.connect(gain).connect(bus.effects.dry);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  function burst({ at = 0, attack = 0.002, decay = 0.06, peak = 0.3, filter = 'bandpass', freq = 1500, freqTo = freq, q = 1 }) {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.loopStart = Math.random() * 0.5;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t);
    if (freqTo !== freq) biquad.frequency.exponentialRampToValueAtTime(freqTo, t + attack + decay);
    biquad.Q.value = q;
    const gain = ctx.createGain();
    env(gain, t, peak, attack, decay);
    src.connect(biquad).connect(gain).connect(bus.effects.dry);
    src.start(t, Math.random() * 0.8);
    src.stop(t + attack + decay + 0.05);
  }

  /**
   * Many hands: single claps, thick in the middle and thinning out. Each clap is a burst of
   * noise that rings for a moment at the pitch of its own pair of hands.
   */
  function applause(duration = 3.4) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    if (clapping?.length !== length) {
      clapping = ctx.createBuffer(2, length, rate);
      for (let channel = 0; channel < 2; channel += 1) {
        const data = clapping.getChannelData(channel);
        for (let i = 0; i < duration * 95; i += 1) {
          const pos = Math.random();
          const density = Math.sin(Math.min(1, pos * 1.25) * Math.PI) ** 0.6;
          if (Math.random() > density + 0.15) continue;
          const len = Math.floor(rate * (0.012 + Math.random() * 0.014));
          const start = Math.floor(pos * (length - len));
          const amp = (0.25 + Math.random() * 0.5) * (0.4 + density * 0.6);
          // A resonator: hands clap between about 700 and 2100 Hz.
          const pole = 0.93;
          const turn = 2 * pole * Math.cos((2 * Math.PI * (700 + Math.random() * 1400)) / rate);
          let x1 = 0;
          let x2 = 0;
          let y1 = 0;
          let y2 = 0;
          for (let k = 0; k < len; k += 1) {
            const x = (Math.random() * 2 - 1) * Math.exp((-6 * k) / len);
            const y = x - x2 + turn * y1 - pole * pole * y2;
            x2 = x1;
            x1 = x;
            y2 = y1;
            y1 = y;
            data[start + k] += y * amp * 0.05 * Math.min(1, (len - k) / 60);
          }
        }
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = clapping;
    src.connect(bus.effects.dry);
    src.start();
  }

  /**
   * The effects that carry news (a door, a plate, a crate, a blocked move) are noise or sit
   * low, away from the band, and those with a pitch are tuned to the act. The footsteps are
   * softer while the band plays, since the note tells of the same step.
   */
  const under = () => (on.music ? 0.45 : 0.8);
  const SOUNDS = {
    step: ({ role = 0 } = {}) => {
      burst({ peak: 0.2 * under(), decay: 0.035, freq: 2400 + role * 250, q: 1.5 });
      tone({ from: 170 + role * 22, to: 90, decay: 0.06, peak: 0.22 * under() });
    },
    echoStep: ({ role = 0 } = {}) => {
      burst({ peak: 0.14 * under(), decay: 0.03, freq: 1900 + role * 200, q: 1.5 });
    },
    wait: () => tone({ type: 'triangle', from: pitch(0, 4), decay: 0.04, peak: 0.05 }),
    bump: () => {
      tone({ from: 120, to: 48, decay: 0.14, peak: 0.4 });
      // The knock in the middle is what a small speaker can play of it.
      tone({ type: 'triangle', from: 420, to: 210, decay: 0.07, peak: 0.26 });
      burst({ peak: 0.3, decay: 0.07, filter: 'lowpass', freq: 900 });
    },
    flub: () => {
      tone({ type: 'triangle', from: pitch(7), to: pitch(-12), decay: 0.26, peak: 0.32, vibrato: 14 });
      tone({ type: 'sine', from: pitch(-24), to: pitch(-17), at: 0.26, decay: 0.1, peak: 0.16 });
    },
    push: () => {
      burst({ peak: 1.7, attack: 0.02, decay: 0.2, freq: 460, freqTo: 300, q: 1.6 });
      burst({ peak: 0.5, at: 0.05, attack: 0.02, decay: 0.12, freq: 900, freqTo: 700, q: 3 });
    },
    plate: () => {
      tone({ type: 'triangle', from: 1250, decay: 0.03, peak: 0.24 });
      tone({ type: 'triangle', from: 640, at: 0.03, decay: 0.07, peak: 0.3 });
    },
    doorOpen: () => {
      tone({ type: 'sawtooth', from: 150, to: 330, attack: 0.03, decay: 0.26, peak: 0.24, vibrato: 22, top: 2400 });
      burst({ peak: 0.3, attack: 0.02, decay: 0.24, freq: 900, freqTo: 1900, q: 6 });
    },
    doorClose: () => {
      tone({ type: 'sawtooth', from: 300, to: 140, attack: 0.02, decay: 0.18, peak: 0.2, vibrato: 22, top: 2000 });
      tone({ from: 95, to: 55, at: 0.15, decay: 0.08, peak: 0.3 });
      burst({ at: 0.15, peak: 0.4, decay: 0.05, filter: 'lowpass', freq: 800 });
    },
    curtain: () => burst({ peak: 0.2, attack: 0.18, decay: 0.45, filter: 'lowpass', freq: 500, freqTo: 1800, q: 0.4 }),
    clapper: () => {
      burst({ peak: 0.6, decay: 0.03, freq: 1900, q: 0.8 });
      tone({ type: 'triangle', from: 1800, to: 900, decay: 0.03, peak: 0.2 });
      tone({ from: 190, to: 110, decay: 0.07, peak: 0.3 });
    },
    undo: () => tone({ type: 'triangle', from: pitch(4, 4), to: pitch(-3, 4), decay: 0.07, peak: 0.12 }),
    ui: () => tone({ type: 'triangle', from: pitch(0), to: pitch(4), decay: 0.05, peak: 0.1 }),
    // Two notes that fall and stop short of home.
    stuck: () => {
      const [first, second] = act === 2 ? [0, -5] : [4, -1];
      tone({ type: 'triangle', from: pitch(first, 4), decay: 0.16, peak: 0.14 });
      tone({ type: 'triangle', from: pitch(second, 4), at: 0.16, decay: 0.3, peak: 0.14 });
    },
    mark: () => {
      tone({ from: pitch(12), decay: 0.25, peak: 0.1 });
      tone({ from: pitch(19), at: 0.01, decay: 0.18, peak: 0.05 });
    },
    ribbon: ({ index = 0 } = {}) => {
      const base = pitch(index ? 16 : 12);
      tone({ from: base, decay: 0.5, peak: 0.16 });
      tone({ from: base * 2, decay: 0.3, peak: 0.05 });
    },
    applause: ({ seconds } = {}) => applause(seconds),
    fanfare: () => horns.play(fanfareNotes(act), ctx.currentTime),
    overture: () => horns.play(overtureNotes(act), ctx.currentTime),
  };

  const running = () => Boolean(ctx) && ctx.state === 'running';

  /** Hands the band the next second or so of the piece, and comes back for more while there is sound. */
  function feed() {
    const mine = piece;
    if (!mine) return;
    clearTimeout(mine.timer);
    mine.timer = null;
    if (!running() || mine.next >= mine.notes.length) return;
    try {
      mine.start ??= ctx.currentTime + 0.02;
      const at = ctx.currentTime - mine.start;
      const from = mine.next;
      while (mine.next < mine.notes.length && mine.notes[mine.next].at < at + 1.4) mine.next += 1;
      // What was due while the page stood still is left out, not played all at once.
      band.play(mine.notes.slice(from, mine.next).filter((note) => note.at > at - 0.05), mine.start);
    } catch {
      /* a failed sound must never break the game */
    }
    mine.timer = setTimeout(feed, 300);
  }

  /** The context time at which a sound must start to be heard at `ms` of performance.now(). */
  function heardAt(ms) {
    const stamp = ctx.getOutputTimestamp?.();
    if (stamp?.performanceTime > 0) return stamp.contextTime + (ms - stamp.performanceTime) / 1000;
    return ctx.currentTime + (ms - performance.now()) / 1000 - (ctx.outputLatency || ctx.baseLatency || 0);
  }

  return {
    /**
     * Call from a user gesture (click, key, touch) to start audio. Does nothing, quietly,
     * until the browser counts a gesture as a user activation.
     * @param {Event} [event]
     */
    unlock(event) {
      if (ctx && ctx.state === 'running') return;
      if (!allowed(event)) return;
      const first = !ctx;
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      // A piece that waits for the first gesture starts a moment after it, in case that
      // gesture was the button that leaves the screen.
      if (first && piece) piece.timer = setTimeout(feed, 350);
    },
    get muted() {
      return isMuted;
    },
    setMuted(value) {
      isMuted = Boolean(value);
      if (master) master.gain.setTargetAtTime(isMuted ? 0 : 1, ctx.currentTime, 0.01);
    },
    /** Switches the music or the effects on or off. @param {'music'|'effects'} kind */
    setOn(kind, value) {
      on[kind] = Boolean(value);
      for (const node of bus ? [bus[kind].dry, bus[kind].wet] : []) node.gain.setTargetAtTime(on[kind] ? LEVEL[kind] : 0, ctx.currentTime, 0.02);
    },
    /** The act being played: the effects are tuned to its key. */
    setAct(value) {
      act = value;
    },
    /** Plays a named effect; silently does nothing before `unlock` or when muted. */
    play(name, options) {
      if (!running() || isMuted || !on.effects) return;
      try {
        SOUNDS[name]?.(options);
      } catch {
        /* a failed sound must never break the game */
      }
    },
    /**
     * Plays the notes of one beat (score.js).
     * @param {object[]} notes
     * @param {{beat: number, pace: number}} [replay] a beat of a replay, whose beats are
     *   `pace` ms apart: it is placed exactly, however late the timer that asked for it was
     * @param {number[]} [chord] the pitch classes of the beat (see band.js)
     */
    notes(notes, replay = null, chord = null) {
      if (!running() || isMuted || !on.music) return;
      try {
        const now = ctx.currentTime;
        let start = now;
        if (replay) {
          const offset = (replay.beat * replay.pace) / 1000;
          if (replay.beat === 0 || anchor === null || Math.abs(anchor + offset - now - LEAD) > 0.06) anchor = now + LEAD - offset;
          start = anchor + offset;
        }
        band.play(notes, start, chord);
      } catch {
        /* as above */
      }
    },
    /**
     * One tick of the pulse of "Play in tempo", to be heard at `ms`: a woodblock on every
     * beat, the heavy one higher, and a soft brush with the light one, so that the pulse is a
     * figure of two beats. Neither has a part in the harmony.
     * @param {number} level 1 in full, less while nobody plays (tempo.js)
     */
    tick(ms, level, strong) {
      if (!running() || isMuted) return;
      const out = on.music ? band : on.effects ? horns : null;
      const notes = [{ part: 'tick', voice: 'tick', midi: 12 * 7 + tonicOf(act) + (strong ? 0 : -5), at: 0, len: 0.2, vel: level * (strong ? 1 : 0.7) }];
      if (!strong) notes.push({ part: 'swish', voice: 'swish', midi: 60, at: 0, len: 0.16, vel: level });
      try {
        out?.play(notes, heardAt(ms));
      } catch {
        /* as above */
      }
    },
    /** Takes back every tick that has not begun and was to be heard after `ms`. */
    cancelTicks(ms) {
      if (!ctx) return;
      const from = Math.max(ctx.currentTime, heardAt(ms));
      for (const players of [band, horns]) players.cancel('tick', from);
    },
    /** Lets every note of the band die away. */
    hush(fall) {
      band?.hush(fall);
    },
    /**
     * Starts a set piece ('title' or 'curtain'), or fades out whatever is playing with null.
     * A piece asked for before the first gesture waits for it.
     */
    piece(name) {
      if (piece) {
        clearTimeout(piece.timer);
        band?.hush(0.12);
      }
      piece = name ? { name, notes: PIECES[name](), start: null, next: 0, timer: null } : null;
      if (piece && ctx) feed();
    },
    /** A hidden tab is silent, and goes on where it was when it is looked at again. */
    setHidden(hidden) {
      if (!ctx) return;
      if (hidden) ctx.suspend().catch(() => {});
      else ctx.resume().catch(() => {});
    },
  };
}
