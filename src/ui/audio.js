/**
 * Synthesized sound: every effect is built from oscillators and noise with WebAudio.
 * The context is created on the first user gesture (`unlock`), never before.
 */

const NOTES = { C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5, G4: 392.0, C4: 261.63, E4: 329.63 };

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

export function createAudio({ muted = false, allowed = gestureAllowsAudio } = {}) {
  let ctx = null;
  let master = null;
  let noise = null;
  let isMuted = muted;

  function ensure() {
    if (ctx) return true;
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) return false;
    try {
      ctx = new Ctor();
    } catch {
      ctx = null;
      return false;
    }
    master = ctx.createGain();
    master.gain.value = isMuted ? 0 : 0.5;
    master.connect(ctx.destination);
    const length = ctx.sampleRate;
    noise = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return true;
  }

  function env(gain, t, peak, attack, decay) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function tone({ type = 'sine', from, to = from, at = 0, attack = 0.005, decay = 0.1, peak = 0.3, vibrato = 0 }) {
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
    osc.connect(gain).connect(master);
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
    src.connect(biquad).connect(gain).connect(master);
    src.start(t, Math.random() * 0.8);
    src.stop(t + attack + decay + 0.05);
  }

  function applause(duration = 3.4) {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      const claps = Math.floor(duration * 95);
      for (let i = 0; i < claps; i += 1) {
        const pos = Math.random();
        const density = Math.sin(Math.min(1, pos * 1.25) * Math.PI) ** 0.6;
        if (Math.random() > density + 0.15) continue;
        const start = Math.floor(pos * (length - 1200));
        const len = 500 + Math.floor(Math.random() * 600);
        const amp = (0.25 + Math.random() * 0.5) * (0.4 + density * 0.6);
        for (let k = 0; k < len; k += 1) {
          data[start + k] += (Math.random() * 2 - 1) * amp * Math.exp((-6 * k) / len);
        }
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1700;
    band.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.55;
    src.connect(band).connect(gain).connect(master);
    src.start();
  }

  function brass(freq, at, len, peak = 0.16) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.value = freq;
    osc2.frequency.value = freq * 1.003;
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(2600, t + 0.05);
    lp.frequency.linearRampToValueAtTime(1300, t + len);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.025);
    gain.gain.setValueAtTime(peak, t + len * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(lp);
    osc2.connect(lp);
    lp.connect(gain).connect(master);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + len + 0.05);
    osc2.stop(t + len + 0.05);
  }

  const SOUNDS = {
    step: ({ role = 0 } = {}) => {
      burst({ peak: 0.2, decay: 0.035, freq: 2400 + role * 250, q: 1.5 });
      tone({ from: 170 + role * 22, to: 90, decay: 0.06, peak: 0.22 });
    },
    echoStep: ({ role = 0 } = {}) => {
      burst({ peak: 0.07, decay: 0.03, freq: 3000 + role * 250, q: 2 });
    },
    wait: () => tone({ type: 'triangle', from: 520, decay: 0.04, peak: 0.05 }),
    bump: () => {
      tone({ from: 120, to: 48, decay: 0.14, peak: 0.45 });
      burst({ peak: 0.18, decay: 0.07, filter: 'lowpass', freq: 500 });
    },
    flub: () => {
      tone({ type: 'triangle', from: 980, to: 300, decay: 0.26, peak: 0.24, vibrato: 14 });
      tone({ type: 'sine', from: 220, to: 330, at: 0.26, decay: 0.1, peak: 0.16 });
    },
    push: () => burst({ peak: 0.2, attack: 0.01, decay: 0.13, freq: 420, freqTo: 300, q: 2.5 }),
    plate: () => {
      tone({ type: 'square', from: 1250, decay: 0.025, peak: 0.1 });
      tone({ type: 'square', from: 640, at: 0.02, decay: 0.04, peak: 0.09 });
    },
    doorOpen: () => {
      tone({ type: 'sawtooth', from: 150, to: 330, attack: 0.03, decay: 0.2, peak: 0.07, vibrato: 22 });
      burst({ peak: 0.05, attack: 0.02, decay: 0.2, freq: 900, freqTo: 1900, q: 6 });
    },
    doorClose: () => {
      tone({ type: 'sawtooth', from: 300, to: 140, attack: 0.02, decay: 0.16, peak: 0.06, vibrato: 22 });
      tone({ from: 95, to: 55, at: 0.15, decay: 0.08, peak: 0.3 });
    },
    curtain: () => burst({ peak: 0.2, attack: 0.18, decay: 0.45, filter: 'lowpass', freq: 500, freqTo: 1800, q: 0.4 }),
    clapper: () => {
      burst({ peak: 0.5, decay: 0.03, filter: 'highpass', freq: 1800 });
      tone({ type: 'square', from: 1800, to: 900, decay: 0.03, peak: 0.16 });
      tone({ from: 190, to: 110, decay: 0.07, peak: 0.3 });
    },
    undo: () => tone({ type: 'triangle', from: 480, to: 330, decay: 0.07, peak: 0.12 }),
    ui: () => tone({ type: 'triangle', from: 700, to: 880, decay: 0.05, peak: 0.1 }),
    stuck: () => {
      tone({ type: 'triangle', from: 392, decay: 0.16, peak: 0.14 });
      tone({ type: 'triangle', from: 311, at: 0.16, decay: 0.3, peak: 0.14 });
    },
    mark: () => {
      tone({ from: 1320, decay: 0.25, peak: 0.1 });
      tone({ from: 1980, at: 0.01, decay: 0.18, peak: 0.05 });
    },
    ribbon: ({ index = 0 } = {}) => {
      const base = index ? NOTES.E6 : NOTES.C6;
      tone({ from: base, decay: 0.5, peak: 0.16 });
      tone({ from: base * 2, decay: 0.3, peak: 0.05 });
    },
    applause: () => applause(),
    fanfare: () => {
      brass(NOTES.G4, 0, 0.14);
      brass(NOTES.C5, 0.14, 0.14);
      brass(NOTES.E5, 0.28, 0.14);
      brass(NOTES.G5, 0.42, 0.5, 0.14);
      brass(NOTES.C5, 0.42, 0.5, 0.08);
      brass(NOTES.E5, 0.42, 0.5, 0.08);
    },
    overture: () => {
      brass(NOTES.C4, 0, 0.16, 0.1);
      brass(NOTES.E4, 0.16, 0.16, 0.1);
      brass(NOTES.G4, 0.32, 0.34, 0.11);
    },
  };

  return {
    /**
     * Call from a user gesture (click, key, touch) to start audio. Does nothing, quietly,
     * until the browser counts a gesture as a user activation.
     * @param {Event} [event]
     */
    unlock(event) {
      if (ctx && ctx.state === 'running') return;
      if (!allowed(event)) return;
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    get muted() {
      return isMuted;
    },
    setMuted(value) {
      isMuted = Boolean(value);
      if (master) master.gain.setTargetAtTime(isMuted ? 0 : 0.5, ctx.currentTime, 0.01);
    },
    /** Plays a named effect; silently does nothing before `unlock` or when muted. */
    play(name, options) {
      if (!ctx || isMuted || ctx.state !== 'running') return;
      try {
        SOUNDS[name]?.(options);
      } catch {
        /* a failed sound must never break the game */
      }
    },
  };
}
