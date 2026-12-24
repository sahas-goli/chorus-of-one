// The cold review of the tempo fixes (docs/REVIEW_TEMPO_FIXES.md) and the cold Chroma judge of
// Dec 23 (LANE_A.md): the idle level, a count beside moves that were not judged, the goal line
// of a take that cannot land the handoff, a late press called late, the judge's off-beat
// presses, and the card of a rehearsal restored at its second take.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow } from '../src/ui/flow.js';
import { PlayScreen } from '../src/ui/play.js';
import { createPulse, offNote, verdict } from '../src/ui/tempo.js';
import { fakeTime } from './fixtures/sounding.js';

/** A scene on a fake clock; "Play in tempo" can be switched while it runs. */
function scene(id, { tempo = true, saved = null } = {}) {
  const level = parseLevel(LEVELS.find((def) => def.id === id));
  const clock = fakeTime();
  const pulse = createPulse();
  const state = { tempo };
  const host = { toasts: [], cards: [] };
  for (const name of ['sync', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'solved', 'progress', 'help', 'exit', 'music', 'hush']) host[name] = () => {};
  host.toast = (text) => host.toasts.push(text);
  host.card = (kind, info) => { if (kind) host.cards.push({ kind, info }); };
  host.judge = () => (state.tempo ? pulse.press(clock.now()) : null);
  const flow = new PlayFlow({ level, host, clock, saved, pulse: () => (state.tempo ? 600 : null) });
  flow.start();
  const lift = () => {
    clock.advance(720);
    flow.command('continue');
    pulse.start(clock.now(), 600);
  };
  const keys = (script, ms = 600) => [...script].forEach((action, i) => {
    clock.advance(Array.isArray(ms) ? ms[i] : ms);
    flow.command(action);
  });
  const result = () => { clock.advance(12000); return host.cards.at(-1).info; };
  return { level, clock, host, flow, pulse, state, lift, keys, result };
}

describe('review finding 1: the pulse while the player thinks', () => {
  test('it is in full through the count-in and four beats after, then 2 dB down, not 6', () => {
    const pulse = createPulse();
    pulse.start(0, 600);
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((beat) => pulse.level(beat * 600)), Array(8).fill(1));
    const idle = pulse.level(600 * 40);
    assert.equal(idle, 0.8);
    assert.ok(20 * Math.log10(idle) > -2, `${20 * Math.log10(idle)} dB`);
  });

  test('a press in the count-in does not start the idle clock early', () => {
    const pulse = createPulse();
    pulse.start(0, 600);
    pulse.press(600);
    assert.equal(pulse.level(600 * 8), 1);
  });
});

describe('review finding 2: tempo switched on in the middle of a take', () => {
  const midTake = () => {
    const run = scene('a1s2', { tempo: false });
    run.lift();
    run.keys('WR');
    run.state.tempo = true;
    run.pulse.start(run.clock.now(), 600);
    run.keys('WLL');
    run.clock.advance(720);
    return run;
  };

  test('the count says how many moves were not judged, and the card prints it', () => {
    const run = midTake();
    run.lift();
    run.keys('WRRRR');
    const { tempo, handoff } = run.result();
    assert.equal(handoff.together, false);
    assert.match(handoff.line, /Role A was played without the pulse onto the plate/);
    assert.equal(tempo.unjudged, 1);
    const html = PlayScreen.prototype.resultCardHtml.call({}, run.host.cards.at(-1).info);
    assert.match(html, /beats on the pulse<\/span> · 1 move not judged\./);
  });

  test('a take played wholly in tempo prints no such note', () => {
    const run = scene('a1s2');
    run.lift();
    run.keys('WRWLL');
    run.lift();
    run.keys('WRRRR');
    const info = run.result();
    assert.equal(info.tempo.unjudged, 0);
    assert.doesNotMatch(PlayScreen.prototype.resultCardHtml.call({}, info), /not judged/);
  });

  test('take 2 is not asked for a handoff it cannot land: it names the role to record again', () => {
    const run = midTake();
    const card = run.host.cards.at(-1).info;
    assert.equal(card.goal, "Role A's plate step was played without the pulse: press 1 to record A again and the handoff can be landed.");
  });

  test('the same when the plate step was judged and off; and the usual line when it was on the pulse', () => {
    const late = scene('a1s2');
    late.lift();
    late.keys('WRWLL', [600, 800, 400, 600, 600]);
    late.clock.advance(720);
    assert.equal(late.host.cards.at(-1).info.goal, "Role A's plate step was off the pulse: press 1 to record A again and the handoff can be landed.");
    const good = scene('a1s2');
    good.lift();
    good.keys('WRWLL');
    good.clock.advance(720);
    assert.equal(good.host.cards.at(-1).info.goal, 'A ringed beat puts a plate down: go through its door on the pulse.');
  });

  test('verdict: moves without a mark are counted, waits are not', () => {
    const marks = [null, null, { mark: 'in', off: 0 }, { mark: 'in', off: 0 }, { mark: 'in', off: 0 }];
    assert.equal(verdict(marks, 'WRWLL').unjudged, 1);
  });
});

describe('review finding 4: a late press is called late', () => {
  test('290 ms after a tick that has its move is "290 ms late", not "a second move"', () => {
    for (const period of [600, 640]) {
      const pulse = createPulse();
      pulse.start(0, period);
      assert.equal(pulse.press(period * 50 - 100).mark, 'in');
      const second = pulse.press(period * 50 + 290);
      assert.equal(second.twice, undefined, `period ${period}`);
      assert.equal(offNote(second), '290 ms late');
    }
  });
});

describe('the Chroma judge: playing off the beat on purpose is not in time', () => {
  test('I-3, Role A at +300, +700, +2700, +3900 and +4000 ms after the card', () => {
    const pulse = createPulse();
    pulse.start(0, 600);
    const got = [300, 700, 2700, 3900, 4000].map((at) => pulse.press(at));
    assert.deepEqual(got.map(({ mark }) => mark), ['off', 'in', 'off', 'off', 'off']);
    assert.deepEqual(got.map((mark) => offNote(mark)), ['300 ms early', '100 ms late', '300 ms early', '300 ms early', '200 ms early']);
  });

  test('in the scene itself those presses do not earn the mark', () => {
    const run = scene('a1s3');
    run.lift();
    const { level } = run;
    const [a, b] = level.solution;
    const times = [300, 400, 2000, 1200, 100];
    run.keys(a, [...a].map((_, i) => times[i] ?? 900));
    run.lift();
    run.keys(b);
    const { tempo } = run.result();
    assert.ok(tempo.inTime < tempo.judged);
    const own = run.flow.session.marksOf(0).filter((m) => m?.mark === 'in').length;
    assert.ok(own <= 2, `${own} of Role A's presses in time`);
    assert.equal(tempo.earned, tempo.inTime * 5 >= tempo.judged * 4);
  });
});

describe('the Chroma judge: a rehearsal restored at take 2', () => {
  test('the card says the earlier take replays, and gives the goal of the second take', () => {
    const run = scene('a1s2', { saved: { recorded: ['WRWLL'], live: '' } });
    const card = run.host.cards.at(-1).info;
    assert.equal(card.role, 1);
    assert.ok(card.notes.includes('Your earlier take replays beside you.'), card.notes.join(' | '));
    assert.doesNotMatch(card.notes.join(' '), /Your goal is the handoff: one role steps/);
  });

  test('a scene opened fresh keeps its first card', () => {
    const run = scene('a1s2');
    const card = run.host.cards.at(-1).info;
    assert.match(card.goal, /Your goal is the handoff/);
    assert.ok(!card.notes.includes('Your earlier take replays beside you.'));
  });
});

describe('the Chroma judge: tempo is the default for a first visit', () => {
  test('no save, an unreadable save: tempo on; a saved setting, on or off, is kept', async () => {
    const { defaultSave, parseSave, serialiseSave } = await import('../src/ui/storage.js');
    assert.equal(defaultSave().settings.tempo, true);
    assert.equal(parseSave(null).settings.tempo, true);
    assert.equal(parseSave('not json').settings.tempo, true);
    for (const tempo of [true, false]) {
      const save = defaultSave();
      save.settings.tempo = tempo;
      assert.equal(parseSave(serialiseSave(save)).settings.tempo, tempo);
    }
    assert.equal(parseSave('{"version":2,"settings":{"muted":true}}').settings.tempo, false, 'a save from before the mode stays as its player knew the game');
  });

  test('the title screen puts the music first and names no contest', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.match(html, /<p class="eyebrow">One player, four instruments, three acts<\/p>/);
    assert.doesNotMatch(html, /one-actor puzzle|A puzzle game|PWR|Build Challenge/);
    assert.match(html, /id="btn-tempo"[^>]*aria-checked="true"/);
  });
});

describe('tempo as the default: the first scene says that there is a pulse', () => {
  test('a scene without a handoff has one plain line about the pulse in tempo, and none with tempo off', () => {
    const on = scene('a1s1').host.cards.at(-1).info;
    assert.ok(on.notes.includes('Play as the lights pulse: a move on the tick is in time. Off the pulse is still a move.'), on.notes.join(' | '));
    assert.equal(on.goal, null);
    const off = scene('a1s1', { tempo: false }).host.cards.at(-1).info;
    assert.doesNotMatch(off.notes.join(' '), /pulse/);
  });
});
