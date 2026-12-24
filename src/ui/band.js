/**
 * The band: plays the notes of score.js with WebAudio. Plucked and struck instruments are
 * rendered once for each pitch into a buffer; the blown ones are an oscillator with a wave of
 * their own. Each voice plays one note at a time, so however fast the keys come, the new
 * note takes the place of the old one and nothing piles up.
 */

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** The same "random" numbers every time (mulberry32), so that a sound is always itself. */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Scales to a peak of 1 and fades the last 30 ms, so that a buffer never ends in a click. */
function finish(data, rate) {
  let peak = 1e-9;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  const fade = Math.min(data.length, Math.floor(rate * 0.03));
  for (let i = 0; i < data.length; i += 1) data[i] *= Math.min(1, (data.length - i) / fade) / peak;
  return data;
}

/**
 * A string or a bar that is struck once: [ratio, level, seconds to fall to a third] for each
 * partial. Every partial is a two-pole resonator, which costs no sine for each sample.
 */
export function struckWave(freq, rate, partials, seconds) {
  const data = new Float32Array(Math.floor(rate * seconds));
  for (const [ratio, level, fall] of partials) {
    if (freq * ratio > rate * 0.4) continue;
    const angle = (2 * Math.PI * freq * ratio) / rate;
    const keep = Math.exp(-1 / (fall * rate));
    const turn = 2 * keep * Math.cos(angle);
    let before = 0;
    let now = level * keep * Math.sin(angle);
    for (let n = 1; n < data.length; n += 1) {
      data[n] += now;
      [before, now] = [now, turn * now - keep * keep * before];
    }
  }
  for (let n = 0; n < rate * 0.0025; n += 1) data[n] *= n / (rate * 0.0025);
  return finish(data, rate);
}

/** The partials of a plucked string: `pick` is where the finger is, `soft` how round the tone. */
export const string = (pick, soft, ring) => Array.from({ length: 14 }, (_, i) => {
  const n = i + 1;
  return [n * (1 + 0.00012 * n * n), Math.sin(Math.PI * n * pick) / n ** soft, ring / (1 + 0.32 * i)];
});

/** A brush on a snare drum: noise without its bottom and its top. */
function brushWave(rate) {
  const data = new Float32Array(Math.floor(rate * 0.16));
  const random = dice(7);
  let low = 0;
  let lower = 0;
  for (let n = 0; n < data.length; n += 1) {
    const t = n / rate;
    low += (random() * 2 - 1 - low) * 0.32;
    lower += (low - lower) * 0.09;
    data[n] = (low - lower) * Math.min(1, t / 0.006) * Math.exp(-t / 0.032);
  }
  return finish(data, rate);
}

/** The room: a small wooden theatre, as a burst of noise that dies away and darkens. */
export function roomWave(rate, channel, seconds = 1.5) {
  const data = new Float32Array(Math.floor(rate * seconds));
  const random = dice(101 + channel * 17);
  let dark = 0;
  for (let n = 0; n < data.length; n += 1) {
    const t = n / rate;
    dark += (random() * 2 - 1 - dark) * (0.5 * Math.exp(-t / 0.35) + 0.06);
    data[n] = t < 0.012 ? 0 : dark * Math.exp(-t / 0.26) * Math.min(1, (t - 0.012) / 0.02);
  }
  // The first few echoes come off the walls.
  for (const [at, level] of [[0.017, 0.5], [0.026, -0.36], [0.039, 0.28], [0.053, -0.2]]) {
    data[Math.floor((at + channel * 0.0031) * rate)] += level;
  }
  return finish(data, rate);
}

/**
 * A house applauding: people, not claps. Each has a pace, a pair of hands with its own pitch and
 * a seat (which sets the level in either ear and how dull it is), and stops at a time of their own.
 * @returns {Float32Array[]} left and right
 */
export function applauseWave(rate, seconds, people = 34) {
  const random = dice(733);
  const out = [new Float32Array(Math.floor(rate * seconds)), new Float32Array(Math.floor(rate * seconds))];
  const ring = Math.exp((-Math.PI * 620) / rate);
  for (let person = 0; person < people; person += 1) {
    const every = 0.19 + random() * 0.1;
    const turn = 2 * ring * Math.cos((2 * Math.PI * (800 + random() * 1500)) / rate);
    const near = random() ** 2;
    const bright = 0.5 + 0.45 * near;
    const seat = 0.15 + random() * 0.7;
    const ears = [1 - seat, seat].map((share) => Math.sqrt(share) * (0.25 + 0.75 * near));
    const stop = seconds * (0.45 + 0.5 * random());
    for (let at = random() * 0.35; at < stop; at += every * (0.92 + random() * 0.16)) {
      const force = 0.28 * Math.min(1, 0.3 + (1.4 * (stop - at)) / seconds) * (0.6 + random() * 0.4);
      const fall = rate * (0.0022 + random() * 0.0016);
      let [y1, y2, heard] = [0, 0, 0];
      for (let k = 0, n = Math.floor(at * rate); k < fall * 9 && n < out[0].length; k += 1, n += 1) {
        const slap = (random() * 2 - 1) * Math.exp(-k / fall);
        const y = slap + turn * y1 - ring * ring * y2;
        [y2, y1] = [y1, y];
        heard += (y * 0.13 + slap * 0.8 - heard) * bright;
        out[0][n] += heard * force * ears[0];
        out[1][n] += heard * force * ears[1];
      }
    }
  }
  return out;
}

const STRUCK = {
  pluck: (freq, rate) => struckWave(freq, rate, string(0.22, 1.05, 0.55), 1.6),
  harp: (freq, rate) => struckWave(freq, rate, string(0.4, 1.5, 0.38), 1.3),
  celesta: (freq, rate) => struckWave(freq, rate, [[1, 1, 0.34], [2, 0.16, 0.16], [4, 0.1, 0.07]], 1.5),
  brush: (freq, rate) => brushWave(rate),
  // The pulse of "Play in tempo": a small woodblock, and a brush that answers it on the light beat.
  tick: (freq, rate) => struckWave(freq, rate, [[1, 1, 0.018], [2.7, 0.25, 0.008]], 0.12),
  swish: (freq, rate) => brushWave(rate),
};
/** The instruments of the pulse. They have no part in the harmony, and only `cancel` stops them. */
const PULSE = ['tick', 'swish'];
/** The blown instruments: harmonics, attack and release in seconds, brightness as harmonics let through. */
const BLOWN = {
  clarinet: { harmonics: [1, 0.05, 0.46, 0.05, 0.2, 0.05, 0.08, 0.03, 0.03], attack: 0.028, release: 0.09, open: 7, hold: 0.7, vibrato: 6 },
  horn: { harmonics: [1, 0.62, 0.42, 0.24, 0.12, 0.06, 0.03], attack: 0.05, release: 0.13, open: 5, hold: 0.75, vibrato: 3 },
  pit: { harmonics: [1, 0.34, 0.2, 0.1, 0.06, 0.03], attack: 0.09, release: 0.2, open: 4, hold: 0.9, vibrato: 2 },
  brass: { harmonics: [1, 0.8, 0.62, 0.45, 0.3, 0.2, 0.12, 0.07], attack: 0.022, release: 0.08, open: 9, hold: 0.72, vibrato: 3 },
};
/** Loudness, place on the stage (-1 left, 1 right) and share of the room for each instrument. */
const MIX = {
  clarinet: [0.25, -0.18, 0.3], pluck: [0.42, 0.1, 0.14], celesta: [0.16, 0.34, 0.4], horn: [0.21, -0.34, 0.4],
  pit: [0.066, 0, 0.5], harp: [0.17, 0.22, 0.35], brush: [0.1, 0.05, 0.25], brass: [0.17, 0, 0.35],
  tick: [0.36, 0, 0.15], swish: [0.11, 0.05, 0.25],
};
/** With this many notes at once soft extras are left out: never a role's own note. */
const MOST = 32;
/** The time constant, in seconds, with which a note that is not in the new chord is let go: down to a hundredth in 23 ms. */
const CLEAR = 0.005;

/**
 * @param {BaseAudioContext} ctx
 * @param {{dry: AudioNode, wet: AudioNode}} out where the band is heard: straight, and
 *   through the room
 */
export function createBand(ctx, { dry, wet }) {
  const strips = new Map();
  const buffers = new Map();
  const waves = new Map();
  const voices = new Map();
  let sounding = [];
  let tape = null;

  const gain = (value) => {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  };

  function strip(part) {
    let input = strips.get(part);
    if (!input) {
      const [level, place, room] = MIX[part];
      input = gain(level);
      const send = gain(room);
      const pan = ctx.createStereoPanner();
      pan.pan.value = place;
      input.connect(pan);
      pan.connect(dry);
      pan.connect(send);
      send.connect(wet);
      strips.set(part, input);
    }
    return input;
  }

  /** An old tape machine: no bottom, no top, a little too loud for the tape, and a slow wow. */
  function tapeStrip() {
    if (tape) return tape;
    tape = gain(1.2);
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 380;
    const high = ctx.createBiquadFilter();
    high.type = 'lowpass';
    high.frequency.value = 2300;
    const heat = ctx.createWaveShaper();
    heat.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(((i - 256) / 256) * 2.2) / 2.2);
    const delay = ctx.createDelay(0.05);
    // Just more than the wow needs: a longer one would drag the old chord into the new.
    delay.delayTime.value = 0.002;
    // 1.6 ms at 0.7 Hz bends the pitch by about 12 cents either way, 0.05 ms at 7 Hz by 4.
    for (const [rate, depth] of [[0.7, 0.0016], [7, 0.00005]]) {
      const lfo = ctx.createOscillator();
      const amount = gain(depth);
      lfo.frequency.value = rate;
      lfo.connect(amount);
      amount.connect(delay.delayTime);
      lfo.start();
    }
    const send = gain(0.12);
    tape.connect(low);
    low.connect(high);
    high.connect(heat);
    heat.connect(delay);
    delay.connect(dry);
    delay.connect(send);
    send.connect(wet);
    return tape;
  }

  /** Leads a note to its instrument's strip, or at the same level to the tape. */
  function lead(note, node) {
    if (!note.tape) {
      node.connect(strip(note.part));
      return;
    }
    // The tape takes the bottom away, so the bass is recorded louder.
    const level = gain(MIX[note.part][0] * (note.part === 'pluck' ? 1.6 : 1));
    node.connect(level);
    level.connect(tapeStrip());
  }

  function struck(note, t) {
    const key = `${note.part}${note.midi}`;
    let buffer = buffers.get(key);
    if (!buffer) {
      const data = STRUCK[note.part](hz(note.midi), ctx.sampleRate);
      buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
      buffer.getChannelData(0).set(data);
      buffers.set(key, buffer);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (note.bend) {
      src.detune.setValueAtTime(0, t);
      src.detune.linearRampToValueAtTime(note.bend * 100, t + note.len);
    }
    const cut = gain(note.vel);
    src.connect(cut);
    lead(note, cut);
    const natural = buffer.length / ctx.sampleRate;
    if (note.len < natural) cut.gain.setTargetAtTime(0, t + note.len, 0.03);
    const end = t + Math.min(natural, note.len + 0.25);
    src.start(t);
    src.stop(end);
    return { src, cut, end, t, note };
  }

  function waveOf(part, spec) {
    let wave = waves.get(part);
    if (!wave) {
      wave = {
        shape: ctx.createPeriodicWave(new Float32Array(spec.harmonics.length + 1), Float32Array.from([0, ...spec.harmonics])),
        // The pitch, in cents, over two seconds: it slides in from just below, and a held
        // note begins to swing.
        sway: Float32Array.from({ length: 200 }, (_, i) => {
          const s = i / 100;
          return -14 * Math.exp(-s / 0.022) + spec.vibrato * Math.min(1, Math.max(0, (s - 0.25) / 0.4)) * Math.sin(2 * Math.PI * 5.1 * s);
        }),
      };
      waves.set(part, wave);
    }
    return wave;
  }

  function blown(note, t) {
    const spec = BLOWN[note.part];
    const wave = waveOf(note.part, spec);
    const len = Math.max(note.len, spec.attack + 0.03);
    const freq = hz(note.midi);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(wave.shape);
    osc.frequency.value = freq;
    if (note.bend) {
      osc.detune.setValueAtTime(0, t + len * 0.3);
      osc.detune.linearRampToValueAtTime(note.bend * 100, t + len);
    } else osc.detune.setValueCurveAtTime(wave.sway, t, 2);
    const lip = ctx.createBiquadFilter();
    lip.type = 'lowpass';
    lip.Q.value = 0.4;
    // Louder is brighter, and every note opens as it speaks.
    const top = Math.min(6500, freq * spec.open * (0.45 + 0.55 * note.vel) + 300);
    lip.frequency.setValueAtTime(top * 0.5, t);
    lip.frequency.linearRampToValueAtTime(top, t + spec.attack * 1.5);
    lip.frequency.setTargetAtTime(top * 0.7, t + spec.attack * 1.5, 0.3);
    const breath = gain(0);
    breath.gain.setValueAtTime(0, t);
    breath.gain.linearRampToValueAtTime(note.vel, t + spec.attack);
    breath.gain.setTargetAtTime(note.vel * spec.hold, t + spec.attack, 0.18);
    breath.gain.setTargetAtTime(0, t + len, spec.release / 3);
    const cut = gain(1);
    osc.connect(lip);
    lip.connect(breath);
    breath.connect(cut);
    lead(note, cut);
    const end = t + len + spec.release * 2.5;
    osc.start(t);
    osc.stop(end);
    return { src: osc, cut, end, t, note };
  }

  /** Lets a note go at `t`: too quick to blur the next one, too slow to click. */
  function release(held, t, fall = 0.014) {
    if (held.t > t) {
      // It has not begun, and never will.
      held.cut.gain.setValueAtTime(0, t);
      held.src.stop(t);
      held.end = t;
      return;
    }
    if (held.end <= t + fall * 9) return;
    // A struck note has a fall of its own to come, which would take over from this one.
    held.cut.gain.cancelScheduledValues(t);
    held.cut.gain.setTargetAtTime(0, t, fall);
    held.end = t + fall * 9;
    held.src.stop(held.end);
  }

  return {
    /** The notes that were asked for and have not ended, for the tests. */
    get sounding() {
      return sounding;
    },
    /**
     * @param {object[]} notes from score.js
     * @param {number} start the context time of their beat
     * @param {number[]} [chord] the pitch classes of the beat: whatever still sounds, or is
     *   still to sound, and is not one of them is let go as the beat begins
     */
    play(notes, start, chord = null) {
      const now = ctx.currentTime;
      sounding = sounding.filter((held) => held.end > now);
      if (chord) {
        const turn = Math.max(now, start + Math.min(0, ...notes.map((note) => note.at)));
        for (const held of sounding) {
          const { part, midi, bend } = held.note;
          if (part !== 'brush' && !PULSE.includes(part) && (bend || !chord.includes(midi % 12))) release(held, turn, CLEAR);
        }
      }
      for (const note of notes) {
        if (sounding.length >= MOST && note.vel < 0.5 && (note.voice !== note.part || note.part === 'brush')) continue;
        const t = Math.max(now, start + note.at);
        const voice = note.tape ? `${note.voice} on tape` : note.voice;
        const before = voices.get(voice);
        if (before) release(before, t);
        const held = STRUCK[note.part] ? struck(note, t) : blown(note, t);
        voices.set(voice, held);
        sounding.push(held);
      }
    },
    /** Everybody stops, softly: `fall` is a time constant in seconds. The pulse has its own `cancel`. */
    hush(fall = 0.03) {
      for (const held of sounding) if (!PULSE.includes(held.note.part)) release(held, ctx.currentTime, fall);
      voices.clear();
    },
    /** Takes back the notes of an instrument that would begin after `t`; 'tick' stands for the whole pulse. */
    cancel(part, t) {
      const parts = part === 'tick' ? PULSE : [part];
      for (const held of sounding) if (parts.includes(held.note.part) && held.t > t) release(held, t);
    },
  };
}
