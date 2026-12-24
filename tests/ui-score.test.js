/**
 * The score: which note, by whom and when (src/ui/score.js), and what the phase machine asks
 * the band to play. Nothing here makes a sound; tools/sound.mjs renders it for measuring.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { replayFrames } from '../src/core/session.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow } from '../src/ui/flow.js';
import { PARTS, beatNotes, chord, chordAt, curtainNotes, fanfareNotes, noteFor, openingNotes, overtureNotes, pulseOf, titleNotes, tonicOf } from '../src/ui/score.js';

const ACTIONS = ['U', 'D', 'L', 'R', 'W'];
const PITCHED = (note) => !['brush', 'tick'].includes(note.part);
const pc = (midi) => ((midi % 12) + 12) % 12;
const voice = (role, more = {}) => ({ role, kind: 'move', action: 'R', live: role === 0, taped: false, timing: null, ...more });

describe('chords', () => {
  test('names become pitch classes', () => {
    assert.deepEqual(chord('F'), { name: 'F', triad: [5, 9, 0], seventh: null, bass: 5 });
    assert.deepEqual(chord('Bb/D'), { name: 'Bb/D', triad: [10, 2, 5], seventh: null, bass: 2 });
    assert.deepEqual(chord('A7'), { name: 'A7', triad: [9, 1, 4], seventh: 7, bass: 9 });
    assert.deepEqual(chord('Dm').triad, [2, 5, 9]);
  });

  test('every act, at every length a scene may have, opens on its own chord and ends in a cadence', () => {
    const cadence = { 1: ['F', 'Gm', 'C7', 'F'], 2: ['Dm', 'Gm', 'A7', 'D'], 3: ['Gm', 'Cm', 'F7', 'Bb'] };
    for (const act of [1, 2, 3]) {
      for (let beats = 4; beats <= 16; beats += 1) {
        const names = Array.from({ length: beats }, (_, beat) => chordAt(act, beat, beats).name);
        const [from, pre, dom, home] = cadence[act];
        assert.equal(names[0], from, `${act}/${beats}`);
        assert.deepEqual(names.slice(-3), [dom, dom, home], `${act}/${beats}`);
        if (beats > 4) assert.equal(names.at(-4), pre, `${act}/${beats}`);
        assert.equal(names.filter((name, i) => name === names[i - 1] && name === names[i - 2]).length, 0, 'no chord stands still for three beats');
      }
    }
  });

  test('the last beat says how the take ends', () => {
    assert.equal(chordAt(1, 6, 7, 'home').name, 'F');
    assert.equal(chordAt(1, 6, 7, 'open').name, 'C7', 'a role is still to come: the dominant asks for it');
    assert.equal(chordAt(1, 6, 7, 'hang').name, 'Dm', 'the scene does not work');
    assert.equal(chordAt(1, 5, 7, 'hang').name, 'C7', 'only the last beat differs');
  });

  test('an act the score does not know is played like the first', () => {
    assert.equal(chordAt(undefined, 0, 5).name, 'F');
    assert.equal(pulseOf(9), pulseOf(1));
    assert.equal(tonicOf(3), 10);
  });
});

describe('the notes of a role', () => {
  test('any role, move, beat and length: a note of the chord, in the role\'s own range', () => {
    const ranges = [[64, 82], [40, 57], [79, 94], [52, 66]];
    for (const act of [1, 2, 3]) {
      for (let beats = 4; beats <= 16; beats += 1) {
        for (let beat = 0; beat < beats; beat += 1) {
          for (const ending of ['home', 'open', 'hang']) {
            const { triad, bass } = chordAt(act, beat, beats, ending);
            for (let role = 0; role < 4; role += 1) {
              for (const action of ACTIONS) {
                const midi = noteFor(act, role, beat, beats, action, ending);
                assert.ok([...triad, bass].includes(pc(midi)), `${act} ${beat}/${beats} role ${role} ${action}: ${midi}`);
                assert.ok(midi >= ranges[role][0] && midi <= ranges[role][1], `${midi} is in range`);
              }
            }
          }
        }
      }
    }
  });

  test('the move leans on the tune: up is never lower than right, right never lower than left or down', () => {
    let differ = 0;
    for (const role of [0, 2, 3]) {
      for (let beat = 0; beat < 11; beat += 1) {
        const [up, right, left, down] = ['U', 'R', 'L', 'D'].map((action) => noteFor(1, role, beat, 13, action));
        assert.ok(up >= right && right >= left && left >= down);
        if (up > down) differ += 1;
      }
    }
    assert.equal(differ, 33, 'on every beat up and down are two notes');
  });

  test('the last chord is whole, with the root in the bass and on top of the tune', () => {
    for (const act of [1, 2, 3]) {
      const { triad } = chordAt(act, 12, 13);
      const last = [0, 1, 2, 3].map((role) => pc(noteFor(act, role, 12, 13)));
      assert.deepEqual(last, [triad[0], triad[0], triad[1], triad[2]]);
      const before = noteFor(act, 0, 11, 13, 'R');
      const goal = noteFor(act, 0, 12, 13);
      assert.ok(goal > before && goal - before <= 4, 'the tune steps into it');
    }
  });
});

describe('a beat of rehearsal', () => {
  const base = { act: 1, beat: 2, beats: 8 };

  test('a lone role is a lone line, and every take adds its instrument, softer than the live one', () => {
    const alone = beatNotes({ ...base, voices: [voice(0)] });
    assert.deepEqual(alone.map((n) => n.part), ['clarinet']);
    const three = beatNotes({ ...base, voices: [voice(0, { live: false }), voice(1, { live: false }), voice(3, { live: true })] });
    assert.deepEqual(three.map((n) => n.part), [PARTS[0], PARTS[1], PARTS[3]]);
    assert.ok(three[2].vel > three[0].vel);
  });

  test('a wait is a breath, a blocked move is cut short, a flub falls', () => {
    const [move] = beatNotes({ ...base, voices: [voice(0)] });
    const [wait] = beatNotes({ ...base, voices: [voice(0, { kind: 'wait', action: 'W' })] });
    const [bump] = beatNotes({ ...base, voices: [voice(0, { kind: 'bump' })] });
    const [flub] = beatNotes({ ...base, voices: [voice(0, { kind: 'flub' })] });
    assert.ok(wait.vel < move.vel / 2 && wait.len < move.len);
    assert.ok(bump.len < 0.15);
    assert.ok(flub.bend < 0);
    assert.deepEqual(beatNotes({ ...base, voices: [voice(1, { kind: 'wait', live: false })] }), [], 'a waiting earlier take is silent');
    assert.deepEqual(beatNotes({ ...base, fast: true, voices: [voice(0, { kind: 'wait' })] }), [], 'so is a wait that Hold runs through');
  });

  test('everybody on stage plays the last chord, waiting or not', () => {
    const notes = beatNotes({ ...base, beat: 7, fast: true, voices: [voice(0, { kind: 'wait' }), voice(1, { kind: 'wait', live: false })] });
    assert.deepEqual(notes.filter((n) => n.part !== 'pit').map((n) => pc(n.midi)), [5, 5]);
    assert.deepEqual(notes.filter((n) => n.part === 'pit').map((n) => pc(n.midi)).sort((a, b) => a - b), [0, 5, 9], 'the pit fills the chord, so one player hears it too');
    assert.ok(notes.every((n) => n.len > 1));
  });

  test('a taped role is heard from its tape', () => {
    const notes = beatNotes({ ...base, voices: [voice(0, { taped: true, live: false }), voice(1, { live: true })] });
    assert.deepEqual(notes.map((n) => Boolean(n.tape)), [true, false]);
  });

  test('in time the note is doubled within the chord; off the beat it is plainer', () => {
    const [plain] = beatNotes({ ...base, voices: [voice(0)] });
    const inTime = beatNotes({ ...base, voices: [voice(0, { timing: 'in' })] });
    const [off] = beatNotes({ ...base, voices: [voice(0, { timing: 'off' })] });
    assert.equal(inTime.length, 2);
    assert.notEqual(inTime[1].midi, inTime[0].midi);
    assert.ok(chordAt(1, 2, 8).triad.includes(pc(inTime[1].midi)));
    assert.ok(off.vel < plain.vel && off.len < plain.len);
    assert.deepEqual(beatNotes({ ...base, voices: [voice(0, { timing: null })] }), [plain], 'without a mark it is simply a note');
  });
});

describe('opening night', () => {
  const scenes = LEVELS.map((def) => {
    const level = parseLevel(def);
    const replay = replayFrames(level, def.solution);
    return { level, replay, score: openingNotes({ act: level.act, events: replay.events, roles: level.roles, taped: level.given.length, pace: 380 }) };
  });

  test('every scene: a list of notes for each beat, nothing out of order, no beat without sound', () => {
    for (const { level, score } of scenes) {
      assert.equal(score.length, level.beats, level.id);
      for (const notes of score) {
        assert.ok(notes.length > 0 && notes.length <= 16, `${level.id}: ${notes.length} notes`);
        for (const note of notes) {
          assert.ok(note.vel > 0 && note.vel <= 1 && note.len > 0 && note.at > -0.045 && note.at < 0.38, JSON.stringify(note));
        }
      }
    }
  });

  test('every scene: what sounds on a beat belongs to one chord, so nothing grinds', () => {
    for (const { level, score } of scenes) {
      score.forEach((notes, beat) => {
        const { triad, seventh, bass } = chordAt(level.act, beat, level.beats);
        const now = notes.filter((n) => PITCHED(n) && n.at < 0.08);
        for (const note of now) assert.ok([...triad, seventh, bass].includes(pc(note.midi)), `${level.id} beat ${beat}: ${note.part} ${note.midi}`);
      });
    }
  });

  test('every scene ends at home, with a longer and louder chord than it began with', () => {
    for (const { level, score } of scenes) {
      const last = score.at(-1).filter(PITCHED);
      const { triad } = chordAt(level.act, level.beats - 1, level.beats);
      assert.deepEqual([...new Set(last.map((n) => pc(n.midi)))].sort((a, b) => a - b), [...triad].sort((a, b) => a - b), level.id);
      assert.ok(last.every((n) => n.len >= 1.2));
      const loud = (notes) => notes.reduce((sum, n) => sum + n.vel, 0);
      assert.ok(loud(last) > loud(score[0]), level.id);
    }
  });

  test('a role plays when it moves, and enters with its first move', () => {
    for (const { level, replay, score } of scenes) {
      for (let role = 0; role < level.roles; role += 1) {
        const first = replay.events.findIndex((events) => events.some((e) => e.role === role && e.type !== 'door' && e.type !== 'push'));
        for (let beat = 0; beat < level.beats - 1; beat += 1) {
          const moves = replay.events[beat].some((e) => e.role === role && ['move', 'flub', 'bump'].includes(e.type));
          const plays = score[beat].some((n) => n.voice === PARTS[role]);
          if (moves) assert.ok(plays, `${level.id} role ${role} beat ${beat}`);
          if (beat < first) assert.ok(!plays, `${level.id} role ${role} is not heard before it moves`);
        }
      }
    }
  });

  test('a taped role is on tape until its flub sets it free', () => {
    const { level, replay, score } = scenes.find(({ level: l }) => l.id === 'a3s4');
    const flubs = Array.from({ length: level.given.length }, (_, role) => replay.events.findIndex((events) => events.some((e) => e.type === 'flub' && e.role === role)));
    assert.ok(flubs.some((beat) => beat > 0));
    score.forEach((notes, beat) => {
      for (const note of notes) {
        const role = PARTS.indexOf(note.voice);
        if (role < 0) continue;
        const taped = role < level.given.length && (flubs[role] < 0 || beat < flubs[role]);
        assert.equal(Boolean(note.tape), taped, `role ${role} beat ${beat}`);
      }
    });
  });

  test('a performance in tempo keeps the hand of the player: early, late, fuller, plainer', () => {
    const { level, replay } = scenes[0];
    const timing = [replay.events.map((_, beat) => (beat === 1 ? { mark: 'in', off: 60 } : beat === 2 ? { mark: 'off', off: -300 } : null))];
    const given = { act: level.act, events: replay.events, roles: 1, pace: 600 };
    const plain = openingNotes(given);
    const played = openingNotes({ ...given, timing });
    const tune = (score, beat) => score[beat].find((n) => n.voice === 'clarinet');
    assert.ok(Math.abs(tune(played, 1).at - 0.021) < 1e-9);
    assert.equal(tune(played, 2).at, -0.11, 'a beat that was off is heard off: half of it, at most 110 ms');
    assert.ok(tune(played, 2).vel <= tune(plain, 2).vel * 0.5 + 1e-9 && tune(played, 2).len <= 0.6 * 0.35 + 1e-9, 'and thin');
    assert.ok(played[1].some((n) => n.voice === 'clarinet*'));
    assert.ok(tune(played, 2).vel < tune(plain, 2).vel);
  });
});

describe('set pieces', () => {
  test('the title begins with one instrument and ends with all, on an F chord', () => {
    const notes = titleNotes();
    const first = (part) => notes.find((n) => n.part === part).at;
    assert.equal(first('clarinet'), 0);
    assert.ok(first('pluck') > 4 && first('celesta') > first('pluck') && first('horn') > first('pluck'));
    const end = Math.max(...notes.map((n) => n.at + n.len));
    assert.ok(end > 20 && end < 25, `${end} s`);
    const lastAt = Math.max(...notes.filter((n) => n.part === 'clarinet').map((n) => n.at));
    const last = notes.filter((n) => n.at >= lastAt - 0.001);
    assert.deepEqual([...new Set(last.map((n) => pc(n.midi)))].sort((a, b) => a - b), [0, 5, 9]);
  });

  test('the curtain call lands on both bows', () => {
    const onsets = new Set(curtainNotes().filter((n) => n.part === 'pluck').map((n) => n.at.toFixed(2)));
    assert.ok(onsets.has('3.10') && onsets.has('4.00'));
  });

  test('all parts are written to the same length and in order', () => {
    for (const [notes, tail] of [[titleNotes(), 0.6], [curtainNotes(), 0.6]]) {
      assert.deepEqual(notes.map((n) => n.at), notes.map((n) => n.at).sort((a, b) => a - b));
      const ends = {};
      for (const n of notes) if (!['brush', 'celesta', 'pluck', 'harp'].includes(n.part)) ends[n.part] = Math.max(ends[n.part] ?? 0, n.at + n.len);
      const all = Object.values(ends);
      assert.ok(Math.max(...all) - Math.min(...all) < tail, JSON.stringify(ends));
    }
  });

  test('the fanfare and the call before a curtain are in the key of the act', () => {
    for (const act of [1, 2, 3]) {
      assert.equal(pc(fanfareNotes(act)[0].midi), tonicOf(act));
      assert.equal(pc(overtureNotes(act)[0].midi), tonicOf(act));
    }
  });
});

describe('the phase machine and the band', () => {
  const DUET = parseLevel({ id: 'duet', act: 1, title: 'Duet', direction: '', beats: 5, par: 5, map: ['#######', '#1.A.x#', '#2a####', '#######'] });
  const TAPE = parseLevel({
    id: 'tape', act: 3, title: 'Tape', direction: '', beats: 4, par: 4, improv: true,
    given: ['RRRW'], map: ['######', '#1.x.#', '###.2#', '######'],
  });

  function setup(level, options = {}) {
    let now = 0;
    let timers = [];
    const clock = {
      now: () => now,
      set: (fn, ms) => { const timer = { at: now + ms, fn }; timers.push(timer); return timer; },
      clear: (timer) => { timers = timers.filter((t) => t !== timer); },
      advance(ms, late = 0) {
        const end = now + ms;
        for (let next; (next = timers.filter((t) => t.at + late <= end).sort((a, b) => a.at - b.at)[0]);) {
          timers = timers.filter((t) => t !== next);
          now = Math.max(now, next.at + late);
          next.fn();
        }
        now = end;
      },
    };
    const host = { played: [], hushed: 0, press: null, card$: null };
    for (const name of ['sync', 'toast', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'progress', 'help', 'exit']) host[name] = () => {};
    host.card = (kind, info) => { host.card$ = { kind, info }; };
    host.solved = (ribbons) => { host.ribbons = ribbons; };
    host.music = (notes, replay) => host.played.push({ notes, replay, at: now });
    host.hush = () => { host.hushed += 1; };
    host.judge = () => host.press;
    const flow = new PlayFlow({ level, host, clock, ...options });
    flow.start();
    flow.command('continue');
    const next = () => { clock.advance(700); flow.command('continue'); clock.advance(500); };
    return { flow, host, clock, next };
  }
  const parts = (beat) => beat.notes.map((n) => n.part);

  test('one role, then two, then the band in the pit as well', () => {
    const { flow, host, clock, next } = setup(DUET);
    for (const action of 'RRRRW') flow.command(action);
    assert.deepEqual(host.played.map(parts), Array(5).fill(['clarinet']));
    assert.equal(pc(host.played[4].notes[0].midi), 0, 'a role is still to come: the take ends on the dominant');
    next();
    host.played.length = 0;
    for (const action of 'RWWWW') flow.command(action);
    assert.ok(parts(host.played[0]).includes('pluck') && parts(host.played[0]).includes('clarinet'));
    assert.deepEqual(host.played[4].notes.filter((n) => n.part !== 'pit').map((n) => pc(n.midi)), [5, 5], 'the scene works: home');
    clock.advance(5000);
    const night = host.played.filter((p) => p.replay);
    assert.equal(night.length, 5);
    assert.ok(parts(night[0]).includes('pit'));
    assert.deepEqual(night.map((p) => p.replay.beat), [0, 1, 2, 3, 4]);
  });

  test('a take that does not work is left hanging, and undo lets the band fall silent', () => {
    const { flow, host, next } = setup(DUET);
    for (const action of 'RRRRW') flow.command(action);
    next();
    for (const action of 'WWWWW') flow.command(action);
    assert.deepEqual([...new Set(host.played.at(-1).notes.filter((n) => n.part !== 'pit').map((n) => pc(n.midi)))], [2], 'the deceptive chord');
    const before = host.hushed;
    flow.command('undo');
    assert.ok(host.hushed > before);
  });

  test('late timers do not drag the replay, and skipping it silences the band', () => {
    const { flow, host, clock, next } = setup(DUET);
    for (const action of 'RRRRW') flow.command(action);
    next();
    for (const action of 'RWWWW') flow.command(action);
    clock.advance(3400, 30);
    const night = host.played.filter((p) => p.replay);
    assert.ok(night.length >= 4);
    for (let i = 2; i < night.length; i += 1) assert.equal(night[i].at - night[i - 1].at, 380);
    const before = host.hushed;
    flow.command('continue');
    assert.equal(flow.phase, 'result');
    assert.ok(host.hushed > before);
  });

  test('tapes are heard as tapes, alone and beside a live role', () => {
    const { flow, host, clock } = setup(TAPE);
    flow.command('tapes');
    clock.advance(4000);
    assert.equal(host.played.length, 4);
    assert.ok(host.played.every((p) => p.replay && p.notes.every((n) => n.tape)));
    host.played.length = 0;
    flow.command('L');
    assert.deepEqual(host.played[0].notes.filter((n) => n.at === 0).map((n) => [n.part, Boolean(n.tape)]), [['clarinet', true], ['pluck', false]]);
  });

  test('in tempo: the marks follow the script through undo and retake, and the result card has its line', () => {
    const { flow, host, clock, next } = setup(DUET, { pulse: () => 600 });
    const press = (mark, actions) => { host.press = mark && { mark, off: 0 }; for (const a of actions) flow.command(a); };
    press('in', 'RR');
    assert.equal(flow.hud().streak, 2);
    press('off', 'R');
    assert.equal(flow.hud().streak, 0);
    flow.command('undo');
    assert.equal(flow.hud().streak, 2, 'the beat that was taken back is forgotten with it');
    press('in', 'RRW');
    next();
    press('in', 'R');
    flow.command('retake');
    flow.command('undo');
    assert.equal(flow.hud().streak, 1, 'a take that comes back brings its marks');
    press('in', 'WWWW');
    assert.equal(host.ribbons.inTime, true);
    clock.advance(6000);
    assert.equal(host.card$.kind, 'result');
    assert.deepEqual(host.card$.info.tempo, { inTime: 10, judged: 10, short: 0, unjudged: 0, earned: true });
    assert.equal(host.card$.info.ribbons.length, 2, 'it is not one of the ribbons');
    const night = host.played.filter((p) => p.replay);
    assert.equal(night[1].at - night[0].at, 600, 'opening night runs at the tempo of the takes');
    assert.ok(night[0].notes.some((n) => n.voice === 'clarinet*'), 'and keeps the fuller notes');
  });

  test('without a pulse there is no mark and nothing on the card', () => {
    const { flow, host, clock, next } = setup(DUET);
    for (const action of 'RRRRW') flow.command(action);
    next();
    for (const action of 'RWWWW') flow.command(action);
    clock.advance(6000);
    assert.equal(host.card$.info.tempo, null);
    assert.equal('inTime' in host.ribbons, false);
  });
});
