// The outside review of the music (docs/QA_REPORT.md, section 15), findings 2 to 12, each with
// the key line it gives. Finding 1 is in sounding.test.js and the tempo goal in handoff.test.js.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { createAudio } from '../src/ui/audio.js';
import { applauseWave, createBand } from '../src/ui/band.js';
import { PlayFlow } from '../src/ui/flow.js';
import { PlayScreen } from '../src/ui/play.js';
import { titleNotes } from '../src/ui/score.js';
import { defaultSave, parseSave, serialiseSave, setProgress } from '../src/ui/storage.js';
import { createPulse } from '../src/ui/tempo.js';
import { fakeContext, fakeTime } from './fixtures/sounding.js';

const IDS = LEVELS.map(({ id }) => id);

/** A scene on a fake clock, its first card lifted. */
function setup(id, options = {}) {
  const def = LEVELS.find((level) => level.id === id);
  const level = parseLevel(def);
  const clock = fakeTime();
  const host = { music$: [], hushed: 0 };
  for (const name of ['sync', 'toast', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'solved', 'progress', 'help', 'exit']) host[name] = () => {};
  host.card = (kind, info) => { host.card$ = info; };
  host.music = (notes, replay) => host.music$.push({ at: clock.now(), notes, replay });
  host.hush = () => { host.hushed += 1; };
  const flow = new PlayFlow({ level, host, clock, ...options });
  flow.start();
  flow.command('continue');
  const keys = (script, ms = 0) => {
    for (const action of script) {
      clock.advance(ms);
      flow.command(action);
    }
  };
  const next = () => { clock.advance(720); flow.command('continue'); clock.advance(300); };
  const night = () => host.music$.filter(({ replay }) => replay);
  return { def, level, clock, host, flow, keys, next, night };
}

/** The same, played to a real pulse. */
function inTempo(id, options = {}, period = 600) {
  const pulse = createPulse();
  const run = setup(id, { pulse: () => period, ...options });
  pulse.start(0, period);
  run.host.judge = () => pulse.press(run.clock.now());
  return { ...run, pulse };
}

/** Real sound on a fake context, with the page's timers and clock on the same fake time. */
function withAudio(t, clock, change = () => {}) {
  const made = [];
  t.mock.method(globalThis, 'setTimeout', clock.set);
  t.mock.method(globalThis, 'clearTimeout', clock.clear);
  t.mock.method(performance, 'now', clock.now);
  globalThis.AudioContext = class {
    constructor() {
      const ctx = fakeContext(clock);
      made.push(ctx);
      change(ctx, made.length);
      return ctx;
    }
  };
  t.after(() => { delete globalThis.AudioContext; });
  return { audio: createAudio({ allowed: () => true }), made };
}

const gaps = (calls) => calls.slice(1).map((call, i) => call.at - calls[i].at);

describe('finding 2: a take keeps its own timing', () => {
  test('giving up a new take brings back the old one with the marks it had', () => {
    const { flow, keys, next, pulse, clock } = inTempo('a1s2');
    keys('WRWLL', 600);
    next();
    pulse.start(clock.now(), 600);
    keys('W', 600);
    flow.command('amend0');
    keys('W', 300);
    flow.command('undo');
    flow.command('undo');
    assert.deepEqual(flow.session.scripts, ['WRWLL', 'W']);
    for (const ms of [300, 300, 600, 300]) keys('R', ms);
    const { inTime, judged, earned } = flow.performance();
    assert.deepEqual({ inTime, judged, earned }, { inTime: 8, judged: 10, earned: true });
  });

  test('a wait that Hold fills in is not judged, whatever was undone there before', () => {
    const { flow, keys } = inTempo('a1s1');
    keys('RR', 600);
    // Every press is judged against the running pulse, after a pause too: one of these four lands on it.
    keys('DDLL', 1600);
    keys('W', 600);
    flow.command('undo');
    flow.command('hold');
    const { inTime, judged, earned } = flow.performance();
    assert.deepEqual({ inTime, judged, earned }, { inTime: 3, judged: 6, earned: false });
  });

  test('undo across the curtain keeps the marks of the take it goes back to', () => {
    const { flow, keys, next } = inTempo('a1s2');
    keys('WRWLL', 600);
    next();
    flow.command('undo');
    assert.deepEqual(flow.hud().timing[0].map((m) => m.mark), ['in', 'in', 'in', 'in']);
  });
});

describe('finding 3: late frames and timers', () => {
  function screen(clock) {
    const heard = [];
    const play = Object.create(PlayScreen.prototype);
    const parts = { pulse: { style: {} }, 'tempo-count': { hidden: true, dataset: {} } };
    globalThis.document = { getElementById: (id) => parts[id] };
    Object.assign(play, {
      flow: { phase: 'play', session: { beat: 0, status: 'playing' }, pause() {}, resume() {} },
      level: { act: 1, beats: 7 }, pausedAt: null, pausedTotal: 0, tickedAt: -Infinity, flareAt: -Infinity, pressAt: 0, tempoText: '',
      getSettings: () => ({ tempo: true, reduced: false }), pulse: createPulse(),
      audio: {
        tick: (ms) => heard.push(ms),
        cancelTicks: (ms) => { heard.splice(0, heard.length, ...heard.filter((at) => at <= Math.max(ms, clock.now()))); },
      },
    });
    return { play, heard };
  }

  test('a frame that comes late loses no tick of the pulse', (t) => {
    const clock = fakeTime();
    t.mock.method(performance, 'now', clock.now);
    t.after(() => { delete globalThis.document; });
    const { play, heard } = screen(clock);
    play.framePulse();
    clock.advance(450);
    play.framePulse();
    clock.advance(165);
    play.pressAt = clock.now();
    assert.equal(play.judge().mark, 'in');
    assert.ok(heard.includes(600), 'the tick that the press was in time with');
    // The pulse does not move for a press: the ticks to come stay on the grid they began on.
    for (let i = 0; i < 100; i += 1) { clock.advance(17); play.framePulse(); }
    const steps = heard.slice(2).map((ms, i) => ms - heard[i + 1]);
    assert.ok(steps.length > 2 && steps.every((ms) => Math.abs(ms - 600) < 1), String(heard));
    assert.ok(heard.every((ms) => ms % 600 === 0), 'every tick is on the grid that the press was judged against');
  });

  test('finding 7: a hidden page stops the pulse and takes back its ticks, with no frame drawn', (t) => {
    const clock = fakeTime();
    t.mock.method(performance, 'now', clock.now);
    t.after(() => { delete globalThis.document; });
    const { play, heard } = screen(clock);
    play.framePulse();
    clock.advance(500);
    play.setPaused(true);
    assert.equal(play.pulse.running, false);
    assert.deepEqual(heard, [], 'the ticks that were waiting');
    clock.advance(10000);
    play.setPaused(false);
    play.framePulse();
    assert.equal(play.pulse.next(clock.now()), clock.now() + 600);
    assert.equal(play.pulse.level(clock.now()), 1);
    assert.equal(heard[0], clock.now() + 600, 'and the sound begins again with the lights');
  });

  test('when the page stands still, the replay goes on from there and does not rush', () => {
    const { keys, clock, night } = setup('a1s1');
    keys('RRDDLLW', 600);
    clock.advance(1350);
    clock.stall(1500);
    clock.advance(9000);
    assert.equal(night().length, 7);
    assert.ok(gaps(night()).every((ms) => ms >= 379), String(gaps(night())));
  });

  test('the same for watching the tapes', () => {
    const { flow, clock, night, level } = setup('a3s3');
    flow.command('tapes');
    clock.advance(600);
    clock.stall(1500);
    clock.advance(9000);
    assert.equal(night().length, level.beats);
    assert.ok(gaps(night()).every((ms) => ms >= 319), String(gaps(night())));
  });

  test('notes of a piece that fell due while the page stood still are left out', (t) => {
    const clock = fakeTime();
    const { audio, made } = withAudio(t, clock);
    audio.unlock();
    audio.piece('title');
    clock.stall(6000);
    clock.advance(0);
    const atOnce = made[0].starts.filter(({ startAt }) => startAt === 6).length;
    assert.ok(atOnce <= 2, `${atOnce} notes at the same moment`);
    clock.advance(60000);
    assert.equal(clock.pending(), 0);
    assert.ok(made[0].starts.length > titleNotes().length / 3, 'and the piece goes on');
  });
});

describe('finding 4: a solved scene keeps its last chord', () => {
  test('a bump into the wall on the last beat does not bend the ending', () => {
    const { keys, next, flow, host, night, clock } = setup('a1s5');
    keys('RRRRRRRR', 340);
    next();
    keys('RRRRRRRR', 340);
    assert.equal(flow.session.status, 'solved');
    const live = host.music$.at(-1).notes;
    clock.advance(9000);
    for (const notes of [live, night().at(-1).notes]) {
      assert.ok(notes.every((note) => !note.bend), 'no note slides away');
      assert.ok(notes.filter(({ part }) => part === 'clarinet' || part === 'pluck').every(({ len }) => len > 1), 'and the roles hold it');
    }
  });
});

describe('finding 5: the mark says what it needs', () => {
  test('two of two is not enough of a take, and the card can say how much is missing', () => {
    let tempo = true;
    const run = inTempo('a1s1', { pulse: () => (tempo ? 600 : null) });
    run.keys('RR', 600);
    tempo = false;
    run.host.judge = () => null;
    run.keys('DDLLW', 70);
    run.clock.advance(12000);
    assert.deepEqual(run.host.card$.tempo, { inTime: 2, judged: 2, short: 1, unjudged: 4, earned: false });
  });

  test('waits alone do not earn it', () => {
    const { keys, flow } = inTempo('a3s1', {}, 640);
    // 2.7 beats apart: the moves are judged like any press, and two of the four are off the pulse.
    keys('URRU', 1728);
    keys('WWW', 640);
    assert.equal(flow.session.status, 'solved');
    const { inTime, judged, earned } = flow.performance();
    assert.deepEqual({ inTime, judged, earned }, { inTime: 5, judged: 7, earned: false });
  });
});

describe('finding 6: Continue keeps the performance', () => {
  test('the marks go through the save and back', () => {
    const first = inTempo('a1s1');
    first.keys('RRDD', 600);
    const saved = parseSave(serialiseSave(setProgress(defaultSave(), 'a1s1', first.flow.progress())), IDS).progress;
    const again = inTempo('a1s1', { saved });
    again.keys('LL', 600);
    again.flow.command('hold');
    const { inTime, judged, earned } = again.flow.performance();
    assert.deepEqual({ inTime, judged, earned }, { inTime: 6, judged: 6, earned: true });
  });

  test('with tempo off the save is what it always was', () => {
    const { flow, keys } = setup('a1s1');
    keys('RRDD');
    assert.equal('marks' in setProgress(defaultSave(), 'a1s1', flow.progress()).progress, false);
  });

  test('marks that do not fit their take are dropped, and the take is kept', () => {
    const read = (marks) => parseSave(JSON.stringify({ version: 2, progress: { id: 'a1s1', recorded: [], live: 'RR', marks } }), IDS).progress;
    const good = { mark: 'in', off: 12 };
    assert.deepEqual(read({ live: [good, null] }).marks.live, [good, null]);
    for (const live of [[good], 'in', [good, good, good]]) assert.deepEqual(read({ live }).marks.live, [null, null]);
    assert.deepEqual(read({ live: [{ mark: 'perfect', off: 0 }, { mark: 'in', off: 'x' }] }).marks.live, [null, null]);
    assert.equal(read({ live: [good] }).live, 'RR');
  });
});

describe('finding 8: what was stopped does not start', () => {
  test('ticks that were handed over early can be taken back, and the one that is due first stays', (t) => {
    const clock = fakeTime();
    const { audio, made } = withAudio(t, clock);
    audio.unlock();
    for (const ms of [600, 1200, 1800]) audio.tick(ms, 1, true);
    clock.advance(500);
    audio.cancelTicks(900);
    const ticks = made[0].starts.filter(({ startAt }) => startAt > 0.5);
    assert.deepEqual(ticks.map(({ startAt, stopAt }) => stopAt > startAt), [true, false, false]);
  });

  test('leaving the tapes takes back the notes that had not begun', (t) => {
    const { flow, clock, host } = setup('a3s1');
    const { audio, made } = withAudio(t, clock);
    audio.unlock();
    host.music = (notes, replay, chord) => audio.notes(notes, replay, chord);
    host.hush = () => audio.hush();
    flow.command('tapes');
    clock.advance(360);
    const due = made[0].starts.filter(({ startAt }) => startAt > 0.36);
    assert.ok(due.length, 'the first note was waiting');
    flow.command('R');
    assert.equal(flow.phase, 'play');
    assert.ok(due.every(({ stopAt }) => stopAt <= 0.36), due.map(({ stopAt }) => stopAt).join());
  });
});

describe('finding 9: a burst of keys', () => {
  test('every role keeps its own note, however fast the beats come', () => {
    const { def, level, keys, next, flow, host, clock } = setup('a3s9');
    for (const script of def.solution.slice(level.given.length)) {
      if (flow.phase === 'interlude') next();
      keys(script, 100);
    }
    const beats = host.music$.slice(-level.beats).map(({ notes }) => notes);
    for (const gap of [75, 15, 0]) {
      const ctx = fakeContext(clock);
      const band = createBand(ctx, { dry: {}, wet: {} });
      const lost = [];
      beats.forEach((notes, beat) => {
        clock.advance(gap);
        for (const note of notes) {
          const before = ctx.starts.length;
          band.play([note], ctx.currentTime);
          if (note.voice === note.part && note.part !== 'brush' && ctx.starts.length === before) lost.push(`beat ${beat + 1}: ${note.voice}`);
        }
      });
      assert.deepEqual(lost, [], `${gap} ms apart`);
    }
  });
});

describe('finding 10: a sound that fails', () => {
  test('a tick that cannot be made stops nothing', (t) => {
    const { audio, made } = withAudio(t, fakeTime());
    audio.unlock();
    made[0].createBufferSource = () => { throw new Error('no source'); };
    assert.doesNotThrow(() => audio.tick(600, 1, true));
    assert.doesNotThrow(() => audio.piece('title'));
  });

  test('a set-up that fails half-way is tried again on the next gesture', (t) => {
    const clock = fakeTime();
    const { audio, made } = withAudio(t, clock, (ctx, nth) => {
      if (nth === 1) ctx.createConvolver = () => { throw new Error('no room'); };
    });
    audio.unlock();
    audio.unlock();
    assert.equal(made.length, 2);
    const before = made[1].starts.length;
    audio.play('step');
    assert.ok(made[1].starts.length > before);
  });
});

describe('finding 11: damaged saves', () => {
  test('a record that says nothing about a solve is not a solve; an old one with false values is', () => {
    const solved = (entry) => 'a1s1' in parseSave(JSON.stringify({ version: 2, solved: { a1s1: entry } }), IDS).solved;
    for (const entry of [[], {}, { foreign: 1 }]) assert.equal(solved(entry), false, JSON.stringify(entry));
    assert.equal(solved({ clean: false }), true);
    assert.equal(solved({ steps: 7 }), true);
  });
});

describe('finding 12: sound that is not allowed', () => {
  test('a waiting piece does not poll, and starts when the sound does', (t) => {
    const clock = fakeTime();
    const { audio, made } = withAudio(t, clock, (ctx) => {
      ctx.state = 'suspended';
      ctx.resume = () => Promise.reject(new Error('denied'));
    });
    audio.piece('title');
    audio.unlock();
    clock.advance(60000);
    assert.equal(clock.pending(), 0, 'nothing left to wake up for');
    const [ctx] = made;
    const before = ctx.starts.length;
    ctx.state = 'running';
    ctx.onstatechange();
    clock.advance(1000);
    assert.ok(ctx.starts.length > before);
  });
});

test('the applause thins out to nothing and never clips', () => {
  const [left, right] = applauseWave(8000, 3.4);
  const energy = (from, to) => left.slice(from * 8000, to * 8000).reduce((sum, x) => sum + x * x, 0) / (to - from);
  assert.ok(energy(0.3, 1.3) > 4 * energy(2.4, 3.2), 'people stop one by one');
  assert.equal(left[left.length - 1], 0);
  for (const ear of [left, right]) assert.ok(ear.every((x) => Math.abs(x) < 0.95) && ear.some((x) => Math.abs(x) > 0.05));
});
