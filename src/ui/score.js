/**
 * The score: which note is played, by whom and when. Pure logic, no Web Audio; band.js plays
 * what this file writes.
 *
 * Every role is one player of a small theatre band. A move plays the role's next note, a
 * wait is a breath, a blocked move is a note that cracks. The note comes from the chord of
 * the beat, and the chords are counted back from the curtain, so any mix of roles and moves
 * starts on notes of one chord, and every take ends on a cadence: home when the scene works,
 * on the dominant while a role is still to come, on a deceptive chord when it does not work.
 * The band lets go of what does not belong to the next chord (band.js).
 *
 * A note is {part, voice, midi, at, len, vel, bend?, tape?}: `at` in seconds after its beat,
 * `len` in seconds, `vel` 0 to 1, `bend` the semitones it falls by, `tape` true when it is
 * heard from a tape. A voice plays one note at a time.
 */

/** The instrument of each role: the Lead, the Rival, the Fool, the Queen. */
export const PARTS = Object.freeze(['clarinet', 'pluck', 'celesta', 'horn']);
/** The lowest and highest note of each role, so that no two roles sit on each other. */
const RANGE = [[64, 82], [40, 57], [79, 94], [52, 66]];
/** Steps up or down the chord by the move: up and right lie higher than left and down. */
const LEAN = { U: 1, R: 0, L: -1, D: -2 };

/**
 * Each act's key and chords. `middle[n]` is what stands between the opening chord and the
 * cadence when there is room for n more chords. `pulse` is a beat of "Play in tempo" in ms.
 * `figure` is each role's motif: steps along the chord over four beats.
 */
const ACT_SCORES = Object.freeze({
  // Rehearsal: F major, a chain of falling thirds. Warm and plain.
  1: {
    tonic: 5, pulse: 600, from: 'F', pre: 'Gm', dom: 'C7', home: 'F', hang: 'Dm',
    middle: [[], ['Dm'], ['Dm', 'Bb'], ['Am', 'Dm', 'Bb'], ['C/E', 'Dm', 'Am', 'Bb'], ['C/E', 'Dm', 'Am', 'Bb', 'F/A']],
    figure: [[0, 1, 2, 1], [0, 1, 0, 2], [1, 0, 2, 0], [0, 0, 1, 1]],
  },
  // Props: D minor, round the circle of fifths on tiptoe, with a major chord for the ta-da.
  2: {
    tonic: 2, pulse: 560, from: 'Dm', pre: 'Gm', dom: 'A7', home: 'D', hang: 'Bb',
    middle: [[], ['Bb'], ['F', 'Bb'], ['C', 'F', 'Bb'], ['Gm', 'C', 'F', 'Bb'], ['Dm/F', 'Gm', 'C', 'F', 'Bb']],
    figure: [[0, 0, 1, -1], [0, 2, 1, 2], [0, 1, 0, 1], [0, 0, 0, 1]],
  },
  // Tapes: G minor over a falling bass, which finds its way home to B flat major.
  3: {
    tonic: 10, pulse: 640, from: 'Gm', pre: 'Cm', dom: 'F7', home: 'Bb', hang: 'Gm',
    middle: [[], ['Eb'], ['Eb', 'Bb/D'], ['Dm/F', 'Eb', 'Bb/D'], ['F/A', 'Bb', 'Eb', 'Bb/D'], ['Dm/F', 'Eb', 'Gm', 'Eb', 'Bb/D']],
    figure: [[2, 1, 1, 0], [0, 1, 0, 1], [2, 1, 0, 1], [1, 1, 0, 0]],
  },
});
const scoreOf = (act) => ACT_SCORES[act] ?? ACT_SCORES[1];

/** A beat of "Play in tempo", in milliseconds. */
export const pulseOf = (act) => scoreOf(act).pulse;
/** The pitch class the act comes home to: the effects with a pitch are tuned to it. */
export const tonicOf = (act) => scoreOf(act).tonic;

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClass = (name) => (NAMES[name[0]] + (name[1] === 'b' ? 11 : name[1] === '#' ? 1 : 0)) % 12;
/** "Bb4" as a MIDI number (C4 is 60). */
const midiOf = (name) => pitchClass(name) + 12 * (Number(name.at(-1)) + 1);

/**
 * @param {string} name such as "F", "Dm", "C7" or "Bb/D"
 * @returns {{name: string, triad: number[], seventh: number|null, bass: number}} pitch classes
 */
export function chord(name) {
  const [, root, minor, seventh, bass] = /^([A-G][b#]?)(m?)(7?)(?:\/([A-G][b#]?))?$/.exec(name);
  const r = pitchClass(root);
  return {
    name,
    triad: [r, (r + (minor ? 3 : 4)) % 12, (r + 7) % 12],
    seventh: seventh ? (r + 10) % 12 : null,
    bass: bass ? pitchClass(bass) : r,
  };
}

/**
 * The chord of a beat, counted back from the curtain so that the cadence always lands: the
 * last beat is home, the two before it the dominant, the two before that lead there.
 * @param {number} act
 * @param {number} beat 0-based
 * @param {number} beats in the take
 * @param {'home'|'open'|'hang'} [ending] how the last beat ends: the scene works, a role is
 *   still to come, or the scene does not work
 */
export function chordAt(act, beat, beats, ending = 'home') {
  const score = scoreOf(act);
  const left = beats - 1 - beat;
  if (left <= 0) return chord({ home: score.home, open: score.dom, hang: score.hang }[ending]);
  const group = Math.ceil(left / 2);
  const groups = Math.ceil((beats - 1) / 2);
  if (beat === 0 || (group === groups && groups > 2)) return chord(score.from);
  if (group === 1) return chord(score.dom);
  if (group === 2) return chord(score.pre);
  const middle = score.middle[Math.min(groups - 3, score.middle.length - 1)];
  return chord(middle[groups - 1 - group] ?? score.from);
}

/** A strong beat: the last one, and every second one before it. */
const strong = (beat, beats) => (beats - 1 - beat) % 2 === 0;
/** Rises to its height at about two thirds of the way and falls away again. */
const arch = (p) => (p < 0.65 ? Math.sin((Math.PI / 2) * (p / 0.65)) : Math.cos((Math.PI / 2) * ((p - 0.65) / 0.35)));

function ladder(classes, [low, high]) {
  const notes = [];
  for (let midi = low; midi <= high; midi += 1) if (classes.includes(midi % 12)) notes.push(midi);
  return notes;
}
const nearest = (notes, target) => notes.reduce((best, midi, i) => (Math.abs(midi - target) < Math.abs(notes[best] - target) ? i : best), 0);
const clampTo = (notes, i) => notes[Math.max(0, Math.min(notes.length - 1, i))];

/**
 * The note a role plays on a beat. The role's line has a shape of its own (a motif that is
 * repeated over the changing chords and an arch over the whole take); the move leans on it.
 * @param {number} role 0-based
 * @param {string} [action] U, D, L, R or W
 */
export function noteFor(act, role, beat, beats, action = 'W', ending = 'home') {
  const harmony = chordAt(act, beat, beats, ending);
  const last = beat >= beats - 1;
  const p = beats > 1 ? beat / (beats - 1) : 1;
  const figure = scoreOf(act).figure[role];
  const step = figure[(((beat - (beats - 1)) % 4) + 4) % 4];
  if (role === 1) {
    // The bass keeps the root under the strong beats and walks on the weak ones.
    const roots = ladder([harmony.bass], RANGE[1]);
    const root = roots[nearest(roots, 45)];
    if (last) return root;
    if (strong(beat, beats)) return action === 'U' && root + 12 <= RANGE[1][1] ? root + 12 : root;
    const notes = ladder(harmony.triad, RANGE[1]);
    return clampTo(notes, nearest(notes, root) + step + (LEAN[action] ?? 0));
  }
  const notes = ladder(harmony.triad, RANGE[role]);
  if (last) {
    // The last chord is set out so that it is whole: root on top of the tune, third in the
    // celesta, fifth in the horn.
    const own = ladder([harmony.triad[{ 0: 0, 2: 1, 3: 2 }[role]]], RANGE[role]);
    return own[nearest(own, { 0: 74, 2: 86, 3: 60 }[role])];
  }
  if (role === 0 && beat === beats - 2) {
    // The note before the last leads into it by a step, from above or from below.
    const goal = noteFor(act, 0, beat + 1, beats, 'W', 'home');
    return action === 'U' ? notes.find((midi) => midi > goal) : notes.findLast((midi) => midi < goal);
  }
  const target = { 0: 67 + 8 * arch(p), 2: 82 + 5 * arch(p), 3: 57 + 3 * arch(p) }[role];
  return clampTo(notes, nearest(notes, target) + step + (LEAN[action] ?? 0));
}

const LENGTHS = { clarinet: 0.62, pluck: 1.2, celesta: 1.2, horn: 0.85 };
/** The second, softer note of the Fool's skip, and what a role in time adds: next in the chord. */
function neighbour(act, role, beat, beats, midi, steps, ending) {
  const notes = ladder(chordAt(act, beat, beats, ending).triad, RANGE[role]);
  const i = notes.indexOf(midi);
  return notes[i + steps] ?? notes[i - steps] ?? midi;
}

/**
 * What is heard when a beat is played in rehearsal, where the player sets the time.
 * @param {object} beatInfo
 * @param {{role: number, kind: 'move'|'wait'|'bump'|'flub', action: string, live: boolean,
 *   taped: boolean, timing?: 'in'|'off'|null, ring?: boolean}[]} beatInfo.voices the
 *   roles on stage; `ring` is a role of a handoff that was landed together on this beat
 * @param {boolean} [beatInfo.fast] the beat is run through (Hold): no breaths
 */
export function beatNotes({ act, beat, beats, ending = 'home', voices, fast = false }) {
  const last = beat >= beats - 1;
  const accent = strong(beat, beats) ? 0.92 : 0.76;
  const notes = [];
  for (const { role, kind, action, live, taped, timing, ring } of voices) {
    if (kind === 'wait' && !last && !ring && (!live || fast)) continue;
    const part = PARTS[role];
    const midi = noteFor(act, role, beat, beats, action, ending);
    const note = { part, voice: part, midi, at: 0, len: LENGTHS[part], vel: accent * (live ? 0.9 : 0.5) };
    if (taped) note.tape = true;
    if (last) Object.assign(note, { len: 1.5, vel: live ? 0.9 : 0.62 });
    else if (kind === 'wait') Object.assign(note, { len: 0.22, vel: 0.32 });
    if (kind === 'bump') Object.assign(note, { len: 0.1, vel: note.vel * 0.7 });
    // The last chord stands: a flub on it is heard as an effect, and the note does not fall.
    if (kind === 'flub' && !last) Object.assign(note, { len: 0.24, bend: -3 });
    if (timing === 'off') Object.assign(note, { len: note.len * 0.5, vel: note.vel * 0.72 });
    if (ring) Object.assign(note, { len: Math.max(note.len, 1.4), vel: 0.85 });
    notes.push(note);
    if (ring) notes.push({ ...note, voice: `${part}!`, vel: 0.5, midi: neighbour(act, role, beat, beats, midi, role === 0 ? -1 : 1, ending) });
    if (part === 'celesta' && kind === 'move') {
      notes.push({ ...note, voice: 'celesta+', at: 0.11, vel: note.vel * 0.55, midi: neighbour(act, role, beat, beats, midi, 1, ending) });
    }
    if (timing === 'in' && kind !== 'wait') {
      // In time: the note is doubled a step or two away in the chord, and rings longer.
      notes.push({ ...note, voice: `${part}*`, vel: note.vel * 0.5, len: note.len * 1.3, midi: neighbour(act, role, beat, beats, midi, role === 0 ? -2 : 2, ending) });
    }
  }
  // With the whole cast on stage the pit fills in the last chord, softly, so that how the
  // scene ends can be told by ear even when the roles only have its root between them.
  if (last && ending !== 'open') {
    ladder(chordAt(act, beat, beats, ending).triad, [55, 66]).slice(0, 3).forEach((midi, i) => {
      notes.push({ part: 'pit', voice: `pit${i}`, midi, at: 0, len: 1.5, vel: 0.6 });
    });
  }
  return notes;
}

/** On opening night a beat that was off the pulse is heard this many ms early or late at most. */
export const LATE_MS = 110;
/** Seconds between the notes of the flourish on a landed handoff. */
const FLOURISH_STEP = 0.075;

/** A small number that is always the same for the same place: how a player is a little early or late. */
const sway = (role, beat) => (((role + 1) * 37 + (beat + 3) * 61) % 17) / 8 - 1;

/** The notes of each act's scale, for passing notes; the dominant's third is raised over it. */
function scaleOver(act, harmony) {
  const { tonic } = scoreOf(act);
  const major = act === 2 ? 5 : tonic; // D minor shares its notes with F major
  const scale = [0, 2, 4, 5, 7, 9, 11].map((step) => (major + step) % 12);
  const third = harmony.triad[1];
  return scale.filter((pc) => harmony.triad.includes(pc) || (pc !== (third + 1) % 12 && pc !== (third + 11) % 12)).concat(harmony.triad);
}

/**
 * Opening night: the whole run as a finished piece for the band and the pit. The roles play
 * the notes of their takes; what the player's own tempo left out is added here, since all of
 * it is known: notes that last until the next one, passing notes, chords, bass and brushes
 * in the pit, a growing sound and a last chord that is rolled and rings.
 * @param {object} run
 * @param {object[][]} run.events the events of each beat (sim.js)
 * @param {number} run.roles
 * @param {number} run.taped roles on tape: each is heard from its tape until the flub that
 *   sets it free, and live from then on
 * @param {number} run.pace milliseconds a beat
 * @param {({mark: string, off: number}|null)[][]} [run.timing] how each beat was pressed in
 *   "Play in tempo", by role
 * @param {{beat: number, roles: number[]}[]} [run.rings] the handoffs that were landed together
 *   (handoff.js): both roles ring on that beat
 * @returns {object[][]} the notes of each beat
 */
export function openingNotes({ act, events, roles, taped = 0, pace, timing = [], rings = [] }) {
  const beats = events.length;
  const beat$ = pace / 1000;
  const slow = pace >= 320;
  const at = (role, beat) => events[beat]?.find((e) => e.role === role && ['move', 'bump', 'flub'].includes(e.type)) ?? null;
  const score = [];
  const entered = Array(roles).fill(false);
  const onTape = Array.from({ length: roles }, (_, role) => role < taped);
  for (let beat = 0; beat < beats; beat += 1) {
    const last = beat === beats - 1;
    const left = beats - 1 - beat;
    const heavy = strong(beat, beats);
    const harmony = chordAt(act, beat, beats);
    const swell = 0.76 + 0.24 * (beat / Math.max(1, beats - 1));
    const accent = (heavy ? 0.95 : 0.8) * swell;
    // How long the chord under this beat still lasts, in beats.
    const chordLeft = last ? 1 : Math.max(1, ((left - 1) % 2) + 1);
    const notes = [];
    for (let role = 0; role < roles; role += 1) {
      const part = PARTS[role];
      const event = at(role, beat);
      const flub = Boolean(event) && event.type !== 'move';
      if (flub) onTape[role] = false;
      const changes = heavy || beat === 0;
      const ring = rings.some((r) => r.beat === beat && r.roles.includes(role));
      if (event) entered[role] = true;
      else if (!last && !ring && !(entered[role] && changes)) continue;
      const midi = noteFor(act, role, beat, beats, event?.action ?? 'W');
      const played = timing[role]?.[beat] ?? null;
      // The player's own timing is heard: a beat on the pulse keeps a little of its lean, and one
      // that was off comes in early or late by half of what it was (at most LATE_MS) and thin.
      const thin = played?.mark === 'off' && !last;
      const lean = thin ? Math.max(-LATE_MS, Math.min(LATE_MS, played.off * 0.5)) : played ? Math.max(-40, Math.min(40, played.off * 0.35)) : null;
      const off = lean === null ? sway(role, beat) * 0.009 : lean / 1000;
      let sustain = 1;
      while (sustain < chordLeft && !at(role, beat + sustain)) sustain += 1;
      const note = { part, voice: part, midi, at: off, len: sustain * beat$ * 0.96, vel: event ? accent : 0.5 * swell };
      if (part === 'pluck' || part === 'celesta') note.len = 1.3;
      if (onTape[role]) note.tape = true;
      if (flub && !last) Object.assign(note, { len: Math.min(0.3, beat$ * 0.9), bend: -3 });
      if (thin) Object.assign(note, { vel: note.vel * 0.5, len: Math.min(note.len, beat$ * 0.35), thin: true });
      if (ring) Object.assign(note, { len: 1.4, vel: 1 });
      if (last) Object.assign(note, { at: [0.03, 0, 0.07, 0.015][role], len: 1.7, vel: 1 });
      notes.push(note);
      if (ring) notes.push({ ...note, voice: `${part}!`, vel: 0.6, midi: neighbour(act, role, beat, beats, midi, role === 0 ? -1 : 1) });
      if (last || flub) {
        if (last && part === 'celesta') {
          for (const n of [1, 2]) notes.push({ ...note, voice: `celesta${n}`, at: 0.07 + n * 0.07, vel: 0.8, midi: neighbour(act, role, beat, beats, midi, n, 'home') });
        }
        continue;
      }
      if (played?.mark === 'in') notes.push({ ...note, voice: `${part}*`, vel: note.vel * 0.45, midi: neighbour(act, role, beat, beats, midi, role === 0 ? -2 : 2) });
      const next = at(role, beat + 1);
      if (part === 'celesta' && event) {
        notes.push({ ...note, voice: 'celesta+', at: off + beat$ / 2, vel: note.vel * 0.6, midi: neighbour(act, role, beat, beats, midi, 1) });
      } else if (part === 'clarinet' && event && next && !heavy && !ring) {
        // Into a strong beat the tune steps through the gap instead of leaping over it.
        const goal = noteFor(act, role, beat + 1, beats, next.action);
        const between = ladder(scaleOver(act, harmony), [Math.min(midi, goal) + 1, Math.max(midi, goal) - 1]);
        if (between.length && Math.abs(goal - midi) <= 7) {
          note.len = beat$ * 0.5;
          notes.push({ ...note, voice: part, at: off + beat$ / 2, len: beat$ * 0.46, vel: note.vel * 0.7, midi: goal > midi ? between.at(-1) : between[0] });
        }
      }
    }
    if (heavy || beat === 0) {
      const classes = harmony.seventh === null ? harmony.triad : [...harmony.triad.slice(0, 2), harmony.seventh];
      const middle = ladder(classes, [55, 66]);
      for (const midi of middle.slice(0, 3)) {
        notes.push({ part: 'pit', voice: `pit${middle.indexOf(midi)}`, midi, at: 0, len: last ? 1.8 : chordLeft * beat$ * 0.97, vel: (last ? 0.85 : 0.6) * swell });
      }
      // The pit has a bass of its own for the beats the Rival leaves empty.
      if (roles < 2 || !(at(1, beat) || last || entered[1])) {
        notes.push({ part: 'pluck', voice: 'pit-bass', midi: noteFor(act, 1, beat, beats), at: 0, len: 1.2, vel: 0.62 * swell });
      }
    }
    // A handoff that was landed gets a flourish of its own: the chord run upwards on the
    // celesta, high above the band, and the brush struck hard.
    if (rings.some((r) => r.beat === beat)) {
      for (const [i, midi] of ladder(harmony.triad, [84, 100]).slice(0, 4).entries()) {
        notes.push({ part: 'celesta', voice: `flourish${i}`, midi, at: i * FLOURISH_STEP, len: 1.4, vel: 0.9, flourish: true });
      }
      notes.push({ part: 'brush', voice: 'flourish-brush', midi: 0, at: 0, len: 0.14, vel: 0.9, flourish: true });
    }
    if (last && roles < 2) notes.push({ part: 'pluck', voice: 'pit-low', midi: noteFor(act, 1, beat, beats), at: 0, len: 1.6, vel: 0.7 });
    if (!last) {
      notes.push({ part: 'brush', voice: 'brush', midi: 0, at: 0, len: 0.1, vel: heavy ? 0.6 : 0.35 });
      if (slow) {
        // Unless the replay is a hurried one, the half beats are filled: oom-pah.
        notes.push({ part: 'brush', voice: 'brush', midi: 0, at: beat$ / 2, len: 0.1, vel: 0.3 });
        for (const [i, midi] of ladder(harmony.triad, [62, 73]).slice(0, 2).entries()) {
          notes.push({ part: 'harp', voice: `harp${i}`, midi, at: beat$ / 2, len: 0.7, vel: 0.5 * swell });
        }
      }
    }
    score.push(notes);
  }
  return score;
}

/* ------------------------------------------------------------ set pieces */

/** "F4:1 G4:.5 -:2" (name, length in counts, "-" for a rest) as notes. */
function line(part, text, { count, vel = 0.8, from = 0, voice = part }) {
  const notes = [];
  let at = from;
  for (const token of text.trim().split(/\s+/)) {
    const [name, length] = token.split(':');
    const len = Number(length) * count;
    // A chord is written F4+A4+C5.
    if (name !== '-') {
      name.split('+').forEach((pitch, i) => {
        notes.push({ part, voice: i ? `${voice}/${i}` : voice, midi: midiOf(pitch), at, len: part === 'pluck' || part === 'celesta' || part === 'harp' ? Math.max(1.2, len) : len * 0.95, vel });
      });
    }
    at += len;
  }
  return notes;
}
const rest = (counts) => (counts ? `-:${counts} ` : '');

/**
 * The title piece, "One at a Time": a waltz of sixteen bars and a close in F major. The tune
 * grows from four notes, one for each role (do, re, sol, mi). One clarinet begins alone, and
 * the others join every four bars, as the takes do.
 */
export function titleNotes() {
  const count = 0.42;
  const bass = (text, vel) => text.trim().split(/\s+/).map((n) => `${n}:3`).join(' ');
  const oomPah = (text) => text.trim().split(/\s+/).map((c) => `-:1 ${c}:1 ${c}:1`).join(' ');
  return [
    ...line('clarinet', `
      F4:1 G4:1 C5:1    A4:3              G4:1 A4:1 D5:1    Bb4:2 G4:1
      A4:1 C5:1 F5:1    D5:2 Bb4:1        C5:1 Bb4:1 G4:1   A4:3
      D5:1 E5:1 A5:1    E5:2 C5:1         D5:1 F5:1 Bb5:1   A5:2 F5:1
      G5:1 F5:1 D5:1    E5:1 D5:1 Bb4:1   F4:1 G4:1 C5:1    E5:2 G5:1
      F5:5`, { count, vel: 0.85 }),
    ...line('pluck', `${rest(12)} ${bass('F2 Bb2 C3 F2  D3 A2 Bb2 A2  G2 C3 A2 C3')} F2:3`, { count, vel: 0.72 }),
    ...line('harp', `${rest(12)} ${oomPah('A3+C4 Bb3+D4 Bb3+E4 A3+C4  A3+D4 C4+E4 Bb3+D4 C4+F4  Bb3+D4 Bb3+E4 C4+F4 Bb3+E4')} A3+C4+F4:3`, { count, vel: 0.4 }),
    ...line('celesta', `${rest(24)}
      -:3                -:1 C6:1 E6:1      -:3               -:1 C6:1 F6:1
      -:3                -:1 E6:1 G6:1      F5:1 G5:1 C6:1    Bb5:1 C6:1 E6:1
      A5:.5 C6:.5 F6:4`, { count, vel: 0.55 }),
    ...line('horn', `${rest(24)} F3:3 E3:3 F3:3 A3:3 G3:3 Bb3:3 A3:3 G3:3 A3:5`, { count, vel: 0.6 }),
    ...line('pit', `${rest(36)} D4:3 E4:3 C4:3 E4:3 C4+F4:5`, { count, vel: 0.5 }),
  ].sort((a, b) => a.at - b.at);
}

/** When the company bows (model.js: FINALE.bowAt and FINALE.bow), which the music lands on. */
const BOW_AT = 3.1;
const BOW = 0.9;

/**
 * The curtain call, "Everybody": the title's four notes again, as a march for the whole band.
 * Six counts for the walk, a chord for each of the two bows, then the tune in full.
 */
export function curtainNotes() {
  const count = BOW / 2;
  const from = BOW_AT - 6 * count;
  const with$ = (vel) => ({ count, from, vel });
  return [
    // Walk (6 counts), bow (2), bow (2), then eight bars of four.
    ...line('clarinet', `
      C5:1 D5:1 E5:1 G5:.5 F5:.5 E5:1 G5:1    A5:2    Bb5:2
      F4:.5 G4:.5 C5:2 A4:1        G4:.5 A4:.5 D5:2 Bb4:1
      A4:.5 C5:.5 F5:2 D5:1        C5:1 Bb4:1 G4:1 C5:1
      D5:.5 E5:.5 A5:2 F5:1        D5:.5 F5:.5 Bb5:2 G5:1
      A5:1 F5:1 G5:1 E5:1          F5:4`, with$(0.92)),
    ...line('pluck', `
      C3:1 -:1 C3:1 G2:1 C3:1 C3:1    F2:2    Bb2:2
      F2:2 A2:2    G2:2 Bb2:2    A2:2 Bb2:2    C3:2 E2:2
      D3:2 A2:2    Bb2:2 G2:2    C3:2 C3:2     F2:4`, with$(0.85)),
    ...line('celesta', `
      -:3 G5:1 C6:.5 D6:.5 E6:1    F6:.5 C6:.5 A5:1    F6:.5 D6:.5 Bb5:1
      -:2 C6:.5 F6:.5 A6:1    -:2 D6:.5 G6:.5 Bb6:1    -:2 F6:.5 D6:.5 Bb5:1    E6:1 G6:1 E6:1 C6:1
      -:2 F6:.5 D6:.5 A5:1    -:2 Bb5:.5 D6:.5 G6:1    C6:1 F6:1 Bb5:1 E6:1    A5:.5 C6:.5 F6:3`, with$(0.55)),
    ...line('horn', `
      -:4 Bb3:2    C4:2    D4:2
      A3:4   Bb3:4   C4:2 D4:2   E4:2 Bb3:2   A3:2 C4:2   D4:2 Bb3:2   C4:2 Bb3:2   A3:4`, with$(0.75)),
    ...line('harp', `
      -:6   F4+A4:2   F4+Bb4:2
      -:1 C4+F4:1 -:1 C4+F4:1   -:1 D4+G4:1 -:1 D4+G4:1   -:1 C4+F4:1 -:1 D4+F4:1   -:1 E4+G4:1 -:1 E4+G4:1
      -:1 D4+F4:1 -:1 C4+F4:1   -:1 D4+F4:1 -:1 D4+G4:1   -:1 F4+A4:1 -:1 E4+G4:1   C4+F4+A4:4`, with$(0.5)),
    ...line('pit', `
      -:3 E4+G4:3   C4+F4:2   D4+F4:2
      C4+F4:4   D4+G4:4   C4+F4:2 D4+F4:2   E4+G4:4   D4+F4:2 C4+F4:2   D4+F4:2 D4+G4:2   F4+A4:2 E4+G4:2   C4+F4+A4:4`, with$(0.6)),
    ...line('brush', Array(42).fill('C4:1').join(' '), with$(0.4)),
  ].sort((a, b) => a.at - b.at);
}

/** The band's call before a curtain rises, in the key of the act: do, sol, do. */
export function overtureNotes(act) {
  const root = 60 + ((tonicOf(act) + 5) % 12) - 5;
  const third = scoreOf(act).from.includes('m') && act === 2 ? 3 : 4;
  return [
    { midi: root, at: 0, len: 0.15 }, { midi: root + 7, at: 0.16, len: 0.15 },
    { midi: root + 12, at: 0.32, len: 0.42 }, { midi: root + 7, at: 0.32, len: 0.42 }, { midi: root + third, at: 0.32, len: 0.42 },
  ].map((note, i) => ({ part: 'brass', voice: `brass${i}`, vel: i > 2 ? 0.45 : 0.7, ...note }));
}

/** The fanfare of a solved scene: the tune's four notes (do, re, sol, mi) and the full chord. */
export function fanfareNotes(act) {
  const root = 60 + ((tonicOf(act) + 5) % 12) - 5;
  return [
    { midi: root, at: 0, len: 0.13 }, { midi: root + 2, at: 0.14, len: 0.13 }, { midi: root + 7, at: 0.28, len: 0.13 },
    { midi: root + 16, at: 0.42, len: 0.8 }, { midi: root + 12, at: 0.42, len: 0.8 }, { midi: root + 7, at: 0.42, len: 0.8 }, { midi: root, at: 0.42, len: 0.8 },
  ].map((note, i) => ({ part: 'brass', voice: `brass${i}`, vel: i > 3 ? 0.55 : 0.8, ...note }));
}
