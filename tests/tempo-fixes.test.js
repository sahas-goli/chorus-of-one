// The cold play-test (docs/PLAYTEST_COLD.md), fixes 1 and 3 and the shifting pulse: the pulse
// is heard until the curtain, it is a grid that no press moves, and every press is judged
// against it, the first of a take and the first after a pause included.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow } from '../src/ui/flow.js';
import { missesOf } from '../src/ui/handoff.js';
import { PlayScreen } from '../src/ui/play.js';
import { defaultSave, parseSave, serialiseSave, setProgress } from '../src/ui/storage.js';
import { createPulse, offNote, streakOf, verdict, windowFor } from '../src/ui/tempo.js';
import { fakeTime } from './fixtures/sounding.js';

const started = (at = 1000, period = 600) => {
  const pulse = createPulse();
  pulse.start(at, period);
  return pulse;
};

/** A scene on a fake clock, played to a real pulse that starts as its first card is lifted. */
function scene(id, { touch = false } = {}) {
  const level = parseLevel(LEVELS.find((def) => def.id === id));
  const clock = fakeTime();
  const pulse = createPulse();
  const host = { toasts: [], cards: [] };
  for (const name of ['sync', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'solved', 'progress', 'help', 'exit', 'music', 'hush']) host[name] = () => {};
  host.toast = (text) => host.toasts.push(text);
  host.card = (kind, info) => { if (kind) host.cards.push({ kind, info }); };
  host.judge = () => pulse.press(clock.now());
  const flow = new PlayFlow({ level, host, clock, pulse: () => 600, isTouch: () => touch });
  flow.start();
  /** Lifts the card of a take; its pulse begins there. */
  const lift = () => {
    clock.advance(720);
    flow.command('continue');
    pulse.start(clock.now(), 600);
  };
  /** Plays actions, each `ms` after the one before; a list gives every action its own wait. */
  const keys = (script, ms = 600) => [...script].forEach((action, i) => {
    clock.advance(Array.isArray(ms) ? ms[i] : ms);
    flow.command(action);
  });
  const result = () => { clock.advance(12000); return host.cards.at(-1).info; };
  lift();
  return { level, clock, host, flow, pulse, lift, keys, result };
}

describe('fix 1: the pulse is heard until the curtain', () => {
  test('a long idle stretch keeps a level that is not zero, and a press brings it back in full', () => {
    const pulse = started();
    for (let beat = 0; beat <= 400; beat += 1) {
      const level = pulse.level(1000 + beat * 600);
      assert.ok(level >= 0.8 && level <= 1, `beat ${beat}: ${level}`);
    }
    assert.equal(pulse.level(1000 + 600 * 8), 1, 'full through the count-in and four beats after it');
    assert.equal(pulse.level(1000 + 600 * 34), 0.8, 'four fifths, 2 dB down, after 20 seconds');
    pulse.press(1000 + 600 * 34);
    assert.equal(pulse.level(1000 + 600 * 34), 1);
    assert.equal(pulse.level(1000 + 600 * 37), 1);
  });

  test('with no pulse running there is no level', () => {
    const pulse = createPulse();
    assert.equal(pulse.level(5000), 0);
    pulse.start(0, 600);
    pulse.stop();
    assert.equal(pulse.level(5000), 0);
    assert.equal(pulse.strong(600), false);
  });

  test('the ticks are a figure of two beats that no press changes: heavy, light, from the first', () => {
    const pulse = started();
    const figure = () => [1, 2, 3, 4, 5, 6].map((tick) => pulse.strong(1000 + tick * 600));
    assert.deepEqual(figure(), [true, false, true, false, true, false]);
    pulse.press(1600);
    pulse.press(2500);
    assert.deepEqual(figure(), [true, false, true, false, true, false]);
  });

  /** The play screen on stand-ins, as in music-review.test.js: what it hands to the sound. */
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
        tick: (ms, level, strong) => heard.push({ ms, level, strong }),
        cancelTicks: (ms) => { heard.splice(0, heard.length, ...heard.filter((tick) => tick.ms <= Math.max(ms, clock.now()))); },
      },
    });
    return { play, heard, parts };
  }
  const frames = (play, clock, ms) => { for (let t = 0; t < ms; t += 17) { clock.advance(17); play.framePulse(); } };

  test('20 seconds without a press: a tick on every beat, none silent, and the lights go on', (t) => {
    const clock = fakeTime();
    t.mock.method(performance, 'now', clock.now);
    t.after(() => { delete globalThis.document; });
    const { play, heard, parts } = screen(clock);
    play.framePulse();
    frames(play, clock, 20000);
    const due = heard.filter(({ ms }) => ms <= 20000);
    assert.deepEqual(due.map(({ ms }) => ms), Array.from({ length: 33 }, (_, i) => (i + 1) * 600), 'one for each beat, on the grid');
    assert.ok(due.every(({ level }) => level >= 0.8), 'none is silent');
    assert.deepEqual(due.slice(0, 8).map(({ level }) => level), Array(8).fill(1), 'in full 4.8 s after the card, before a new player has pressed anything');
    assert.equal(due.at(-1).level, 0.8);
    assert.deepEqual(due.slice(0, 4).map(({ strong }) => strong), [true, false, true, false]);
    assert.ok(Number(parts.pulse.style.opacity) >= 0, 'the footlights are still drawn');
  });

  test('the press after the pause is judged against the ticks that were heard, and they come back in full', (t) => {
    const clock = fakeTime();
    t.mock.method(performance, 'now', clock.now);
    t.after(() => { delete globalThis.document; });
    const { play, heard } = screen(clock);
    play.framePulse();
    frames(play, clock, 12000 + 40 - (Math.ceil(12000 / 17) * 17 - 12000));
    play.pressAt = 12040;
    assert.deepEqual(play.judge(), { mark: 'in', off: 40 });
    frames(play, clock, 3000);
    assert.ok(heard.every(({ ms }) => ms % 600 === 0), 'the grid has not moved for the press');
    const times = heard.map(({ ms }) => ms);
    assert.equal(new Set(times).size, times.length, 'no tick is handed over twice');
    assert.deepEqual(times.filter((ms) => ms > 11000 && ms <= 14400), [11400, 12000, 12600, 13200, 13800, 14400], 'and none is lost');
    assert.ok(heard.filter(({ ms }) => ms >= 12600 && ms <= 14400).every(({ level }) => level === 1));
  });
});

describe('fix 3: the first press is judged like any other', () => {
  test('after a pause of ten beats: on the pulse is in, 250 ms off is off by 250 ms', () => {
    const on = started();
    on.press(1600);
    assert.deepEqual(on.press(1600 + 600 * 10), { mark: 'in', off: 0 });
    const near = started();
    near.press(1600);
    assert.deepEqual(near.press(1600 + 600 * 10 + 100), { mark: 'in', off: 100 });
    const late = started();
    late.press(1600);
    assert.deepEqual(late.press(1600 + 600 * 10 + 250), { mark: 'off', off: 250 });
    const early = started();
    early.press(1600);
    assert.deepEqual(early.press(1600 + 600 * 10 - 250), { mark: 'off', off: -250 });
  });

  test('the first press of a take is judged against the count-in, during it or after it', () => {
    assert.deepEqual(started().press(1000 + 600 * 2 + 30), { mark: 'in', off: 30 }, 'on the second tick of the count-in');
    assert.deepEqual(started().press(1000 + 600 * 4 - 60), { mark: 'in', off: -60 }, 'on the fourth');
    assert.deepEqual(started().press(1000 + 600 * 9), { mark: 'in', off: 0 }, 'long after it, on the grid it set');
    assert.deepEqual(started().press(1000 + 600 * 9 + 280), { mark: 'off', off: 280 }, 'or off it');
    assert.deepEqual(started().press(1000 + 600 * 2 + 300), { mark: 'off', off: -300 }, 'between two ticks of the count-in');
  });

  test('a press before the first tick is early for that tick, not on a tick nobody heard', () => {
    assert.deepEqual(started().press(1050), { mark: 'off', off: -550 });
    assert.deepEqual(started().press(1000), { mark: 'off', off: -600 });
    assert.deepEqual(started().press(1500), { mark: 'in', off: -100 });
  });

  test('no press is left unjudged: there is no mark but in and off', () => {
    const pulse = started();
    let at = 1000;
    let seed = 11;
    for (let i = 0; i < 500; i += 1) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      at += 40 + (seed % 9000);
      const { mark, off } = pulse.press(at);
      assert.ok(mark === 'in' || mark === 'off', mark);
      assert.ok(Math.abs(off) <= 300, `${off} ms: never further than half a beat from a tick`);
      if (mark === 'in') assert.ok(Math.abs(off) <= windowFor(600));
    }
  });

  test('the plate step as the first press, after thinking, off the pulse: told at once, with what to do', () => {
    const { host, keys } = scene('a1s2');
    keys('W', 600 * 9);
    assert.equal(host.toasts.length, 0, 'a wait on the pulse needs no word');
    keys('R', 600 * 12 + 180);
    assert.equal(host.toasts.at(-1), 'Plate step was 180 ms late: Z takes it back, then step on the pulse');
  });

  test('on a touch screen the same is said with the button', () => {
    const { host, keys } = scene('a1s2', { touch: true });
    keys('WR', [600, 400]);
    assert.equal(host.toasts.at(-1), 'Plate step was 200 ms early: Undo takes it back, then step on the pulse');
  });

  test('undone and stepped on the pulse, the plate needs no word; a second move on its beat does', () => {
    const { host, flow, keys } = scene('a1s2');
    keys('WR', [600, 850]);
    const told = host.toasts.length;
    assert.match(host.toasts.at(-1), /^Plate step was 250 ms late/);
    flow.command('undo');
    keys('R', 350);
    assert.equal(host.toasts.filter((text) => /^Plate step/.test(text)).length, 1, 'in time: nothing more is said');
    assert.equal(flow.hud().timing[0][1].mark, 'in');
    flow.command('undo');
    flow.command('undo');
    keys('WR', [600, 80]);
    assert.equal(host.toasts.at(-1), 'Plate step was a second move on one beat: Z takes it back, then step on the pulse');
    assert.ok(host.toasts.length > told);
  });

  test('a crate push that is half of a handoff is told the same way, and not once a handoff is landed', () => {
    const { host, keys, lift, flow } = scene('a2s1');
    keys('R', 800);
    assert.equal(host.toasts.at(-1), 'Crate push was 200 ms late: Z takes it back, then push on the pulse');
    flow.command('undo');
    keys('RWWRWRR', [400, 600, 600, 600, 600, 600, 600]);
    assert.equal(host.toasts.filter((text) => /^Crate push/.test(text)).length, 1);
    lift();
    keys('WWDD', 600);
    assert.match(host.toasts.at(-1), /^Handoff landed: Role A, then Role B, both on the pulse$/);
    keys('D', 750);
    assert.match(host.toasts.at(-1), /^Handoff landed/, 'one handoff is enough: a later push off the pulse is not nagged about');
  });

  test('the take side says what to do as well', () => {
    const { host, keys, lift } = scene('a1s2');
    keys('WRWLL');
    lift();
    keys('WRR', [600, 600, 840]);
    assert.equal(host.toasts.at(-1), 'Handoff missed: Role B was 240 ms late through the door (beat 3) · Z takes it back, then go through on the pulse');
  });

  test('a miss of the other role, played a take ago, is still named with the role to record again', () => {
    const { host, keys, lift } = scene('a1s2');
    keys('WRWLL', [600, 800, 400, 600, 600]);
    assert.match(host.toasts.find((text) => /^Plate step/.test(text)), /200 ms late/, 'it was said on the beat');
    lift();
    keys('WRR');
    assert.equal(host.toasts.at(-1), 'Handoff missed: Role A was 200 ms late onto the plate (beat 2) · re-record Role A to fix it');
  });

  test('no handoff miss stands beside a full count: the count has seen the move that missed', () => {
    // The tester's case: think, then one press, which is the plate step; the rest on the pulse.
    const { keys, lift, result } = scene('a1s2');
    keys('WRWLL', [600 * 3, 600 * 20 + 200, 400, 600, 600]);
    lift();
    keys('WRRRR');
    const { tempo, handoff } = result();
    assert.equal(handoff.together, false);
    assert.equal(handoff.line, 'Role A was 200 ms late onto the plate (beat 2).');
    assert.deepEqual({ inTime: tempo.inTime, judged: tempo.judged }, { inTime: 9, judged: 10 });
  });

  test('the same for any timing of the duet: a miss on a judged move always costs the count a beat', () => {
    let seed = 3;
    const some = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return [600, 600, 600, 1200, 610, 760, 420, 600 * 14, 600 * 9 + 230, 330][seed % 10];
    };
    let missed = 0;
    for (let round = 0; round < 60; round += 1) {
      const { keys, lift, result, flow, level } = scene('a1s2');
      keys('WRWLL', Array.from({ length: 5 }, some));
      lift();
      keys('WRRRR', Array.from({ length: 5 }, some));
      const { tempo, handoff } = result();
      assert.equal(tempo.judged, 10, 'every press was judged');
      if (handoff.together) continue;
      missed += 1;
      assert.ok(tempo.inTime < tempo.judged, `${handoff.line} beside ${tempo.inTime} of ${tempo.judged}`);
      const pair = { kind: 'door', give: { role: 0, beat: 1 }, take: { role: 1, beat: 2 } };
      assert.ok(missesOf(level, pair, (role) => flow.session.marksOf(role)).every(({ line }) => !/pause/.test(line)));
    }
    assert.ok(missed > 10, `${missed} rounds missed the handoff`);
  });
});

describe('the pulse does not shift: more than one move on a beat', () => {
  test('a second press on a tick is said to be that, not "40 ms late"', () => {
    const pulse = started();
    assert.deepEqual(pulse.press(1600), { mark: 'in', off: 0 });
    const second = pulse.press(1640);
    assert.deepEqual(second, { mark: 'off', off: 40, twice: true });
    assert.equal(offNote(second), 'a second move on one beat');
    assert.equal(offNote({ mark: 'off', off: 184 }), '180 ms late');
    assert.equal(offNote({ mark: 'off', off: -236 }), '240 ms early');
    assert.deepEqual(pulse.press(1850), { mark: 'off', off: 250 }, 'a third, outside the window, is late and is called that');
    assert.equal(offNote(pulse.press(1890)), '290 ms late');
    assert.deepEqual(pulse.press(2200), { mark: 'in', off: 0 }, 'the next tick is free again');
  });

  test('a press that was off does not use its tick up', () => {
    const pulse = started();
    assert.equal(pulse.press(1420).mark, 'off');
    assert.deepEqual(pulse.press(1600), { mark: 'in', off: 0 });
  });

  test('a handoff move that was the second on its beat is named so on the card', () => {
    const level = parseLevel(LEVELS.find((def) => def.id === 'a1s2'));
    const pair = { kind: 'door', give: { role: 0, beat: 1 }, take: { role: 1, beat: 2 } };
    const marks = [[null, { mark: 'off', off: 40, twice: true }], [null, null, { mark: 'in', off: 0 }]];
    assert.deepEqual(missesOf(level, pair, (role) => marks[role]), [
      { role: 0, beat: 1, side: 'give', line: 'Role A made a second move on one beat onto the plate (beat 2)' },
    ]);
  });

  test('mashing, 60 to 90 ms apart: no press is reported as a little late; at most one a tick is in', () => {
    const pulse = started();
    const got = [];
    let at = 1600;
    for (let i = 0; at < 1600 + 600 * 8; i += 1) {
      got.push(pulse.press(at));
      at += 60 + ((i * 7) % 4) * 10;
    }
    const inTime = got.filter(({ mark }) => mark === 'in');
    assert.ok(inTime.length <= 9, `${inTime.length} in time on 9 ticks`);
    assert.ok(got.length > 60);
    for (const { mark, off, twice } of got) {
      if (mark === 'off' && !twice) assert.ok(Math.abs(off) > windowFor(600), `${off} ms was called off the pulse`);
      if (mark === 'in') assert.ok(Math.abs(off) <= windowFor(600));
    }
    assert.ok(got.filter(({ twice }) => twice).length > 10);
  });

  test('the same distance from a tick gets the same answer, at the start of a take and a minute in', () => {
    for (const off of [-160, -120, -40, 0, 40, 120, 160]) {
      const pulse = started();
      const first = pulse.press(1600 + off);
      for (let tick = 2; tick < 100; tick += 1) pulse.press(1000 + tick * 600 + ((tick * 37) % 200) - 100);
      const later = pulse.press(1000 + 100 * 600 + off);
      assert.deepEqual(later, first, `${off} ms`);
      assert.equal(first.mark, Math.abs(off) <= 120 ? 'in' : 'off');
    }
  });

  test('the next tick is where the grid says, whatever was pressed', () => {
    const pulse = started();
    for (const at of [1690, 2250, 2890, 3100, 3460]) pulse.press(at);
    assert.equal(pulse.next(3460), 4000);
    assert.equal(pulse.next(1000 + 600 * 50 + 1), 1000 + 600 * 51);
  });
});

describe('the verdict counts every press', () => {
  const marks = (text) => [...text].map((c) => ({ i: { mark: 'in', off: 0 }, o: { mark: 'off', off: 200 }, t: { mark: 'off', off: 30, twice: true } })[c] ?? null);

  test('a second move on a beat is judged, and off', () => {
    assert.deepEqual(verdict(marks('iiiit'), 'RRRRR'), { inTime: 4, judged: 5, short: 0, unjudged: 0, earned: true });
    assert.deepEqual(verdict(marks('iitit'), 'RRRRR'), { inTime: 3, judged: 5, short: 0, unjudged: 0, earned: false });
    assert.equal(streakOf(marks('iiti')), 1, 'and it breaks the running count');
  });

  test('a take played to the pulse has a mark on every beat, so the count is of all of them', () => {
    const { keys, flow } = scene('a1s1');
    keys('RRDDLLW', [600 * 12, 600, 870, 330, 600, 50, 550]);
    const { inTime, judged, short } = flow.performance();
    assert.deepEqual({ inTime, judged, short }, { inTime: 5, judged: 7, short: 0 });
    assert.deepEqual(flow.hud().timing[0].map((m) => (m.twice ? 'twice' : m.mark)), ['in', 'in', 'off', 'in', 'in', 'twice', 'in']);
  });

  test('beats without a mark (tempo off, or Hold) are still left out, and half of the moves must be judged', () => {
    assert.deepEqual(verdict(marks('-iii--'), 'RRRRRR'), { inTime: 3, judged: 3, short: 0, unjudged: 3, earned: true });
    assert.deepEqual(verdict(marks('-----i'), 'RRRRRR'), { inTime: 1, judged: 1, short: 2, unjudged: 5, earned: false });
    assert.equal(verdict(marks('----'), 'RRRR'), null);
  });

  test('the mark of a second move goes through the save, and a mark "free" of an older save reads as none', () => {
    const ids = LEVELS.map(({ id }) => id);
    const { keys, flow } = scene('a1s1');
    keys('RRD', [600, 600, 60]);
    const text = serialiseSave(setProgress(defaultSave(), 'a1s1', flow.progress()));
    assert.deepEqual(parseSave(text, ids).progress.marks.live, [{ mark: 'in', off: 0 }, { mark: 'in', off: 0 }, { mark: 'off', off: 60, twice: true }]);
    const old = JSON.parse(text);
    const where = JSON.stringify(old).replace('"mark":"in"', '"mark":"free"');
    assert.deepEqual(parseSave(where, ids).progress.marks.live.map((m) => m?.mark ?? null), [null, 'in', 'off']);
  });
});
