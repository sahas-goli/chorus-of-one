// The findings of the eighth review (docs/QA_RETEST_8.md, Y01 to Y08), each with the key
// line its report gives.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow } from '../src/ui/flow.js';
import { actReturnIndex, actStarts, creditsLine, nextSceneIndex, unlockedFlags } from '../src/ui/model.js';

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    set(fn, ms) {
      timers.set(nextId, { fn, at: now + ms });
      nextId += 1;
      return nextId - 1;
    },
    clear(id) {
      timers.delete(id);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let first = null;
        for (const [id, timer] of timers) {
          if (timer.at <= end && (!first || timer.at < first.timer.at)) first = { id, timer };
        }
        if (!first) break;
        timers.delete(first.id);
        now = first.timer.at;
        first.timer.fn();
      }
      now = end;
    },
  };
}

function setup(level) {
  const clock = fakeClock();
  const host = { toasts: [], announced: [], sounds: [], moved: [], untoasts: 0, cardKind: null, up: null };
  host.sync = () => {};
  host.card = (kind) => { host.cardKind = kind; };
  host.toast = (text) => { host.toasts.push(text); host.up = text; };
  host.untoast = () => { host.untoasts += 1; host.up = null; };
  host.announce = (text) => host.announced.push(text);
  host.sound = (name) => host.sounds.push(name);
  host.snap = () => {};
  host.move = (state, events) => host.moved.push(events);
  for (const name of ['curtain', 'celebrate', 'solved', 'progress', 'help', 'exit']) host[name] = () => {};
  const flow = new PlayFlow({ level, host, clock, label: 'Act I · Scene 1' });
  flow.start();
  return { flow, host, clock };
}

const KEYS = { U: 'U', D: 'D', L: 'L', R: 'R', W: 'W' };

/** Lifts the card that is up, then plays a line of U, D, L, R and W, a beat at a time. */
function take(flow, clock, line) {
  clock.advance(700);
  flow.command('continue');
  clock.advance(500);
  for (const key of line) {
    flow.command(KEYS[key]);
    clock.advance(200);
  }
  clock.advance(1500);
}

const scene = (id) => parseLevel(LEVELS.find((def) => def.id === id));
const DOOR = parseLevel({ id: 'door', act: 1, title: 'Door', direction: 'Hold it.', beats: 5, par: 5, map: ['#######', '#1.A.x#', '#2a####', '#######'] });
const TAPE = parseLevel({
  id: 'tape', act: 3, title: 'Tape', direction: 'Get in its way.', beats: 4, par: 4, improv: true,
  given: ['RRRW'], map: ['######', '#1.x.#', '###.2#', '######'],
});
const wall = /Blocked by a wall/;

describe('Y01: no wall warning once the live role may be off its opening-night tile', () => {
  test('a wall met from the tile the role will really stand on is still warned about', () => {
    const { flow, host, clock } = setup(DOOR);
    take(flow, clock, 'U');
    assert.match(host.toasts.at(-1), wall);
  });

  test('I-6: Left, Left, Right, Down, Right, Right, Right, Down shows no false warning, and the scene has no flubs', () => {
    const { flow, host, clock } = setup(scene('a1s6'));
    take(flow, clock, 'LLRDRRRD');
    assert.equal(host.toasts.some((text) => wall.test(text)), false, 'the last Down is tested against the wrong tile and says nothing');
    assert.equal(host.toasts.some((text) => /flub/.test(text)), false);
    take(flow, clock, 'WWRRWRWW');
    assert.equal(flow.session.status, 'solved');
    assert.equal(flow.session.flubs, 0, 'on opening night none of them is a flub');
    assert.equal(host.toasts.some((text) => wall.test(text)), false);
  });

  test('II-8: Up, Space x3, Down x3, Left x7 shows no warning on any Left', () => {
    const { flow, host, clock } = setup(scene('a2s8'));
    take(flow, clock, 'UWWWDDDLLLLLLL');
    assert.equal(flow.session.liveRole, 1, 'the take was recorded');
    assert.deepEqual(host.toasts.filter((text) => wall.test(text) || /flub/.test(text)), []);
  });

  test('a bump on a wall does not switch the warning off: only a door, an actor or a crate does', () => {
    const { flow, host, clock } = setup(DOOR);
    take(flow, clock, 'UU');
    assert.equal(host.toasts.filter((text) => wall.test(text)).length, 2);
    flow.command('R');
    flow.command('R');
    assert.equal(flow.offPlan(flow.session.beat + 1), true, 'the shut door held Role A back');
    flow.command('U');
    assert.equal(host.toasts.filter((text) => wall.test(text)).length, 2, 'so the wall above says nothing for certain');
  });
});

describe('Y02: a replaying role that is blocked before the cast is complete', () => {
  test('II-8 take 2: "blocked so far", one line for the take, nothing red, no word flub', () => {
    const { flow, host, clock } = setup(scene('a2s8'));
    take(flow, clock, 'UWWWDDDLLLLLLL');
    const before = host.toasts.length;
    host.sounds.length = 0;
    host.moved.length = 0;
    take(flow, clock, 'DDWWWWWWWDLLL');
    const hud = flow.hud();
    // One beat short of the curtain, so that the take is still in hand (the last Left of
    // the report's line makes it nine).
    assert.equal(flow.session.flubs, 8, 'the session still counts every blocked move of the run so far');
    assert.equal(hud.flubs, 8);
    assert.equal(hud.soFar, true, 'the status line shows them as blocked so far');
    const lines = host.toasts.slice(before);
    assert.equal(lines.filter((text) => /blocked so far/.test(text)).length, 1, 'one line for the take');
    assert.match(lines.find((text) => /blocked so far/.test(text)), /^Role A is blocked so far: the .* door was shut\. A role still to come may clear the way$/);
    assert.deepEqual(lines.filter((text) => /flub/i.test(text)), []);
    assert.equal(host.announced.some((text) => /flubbed/.test(text)), false, 'nor is it announced as a flub');
    assert.equal(host.sounds.includes('flub'), false);
    assert.equal(host.moved.flat().some((event) => event.type === 'flub'), false, 'the stage shows a plain bump');
    assert.equal(hud.track.events.flat().some((event) => event.type === 'flub'), false, 'and so does the beat track');
  });

  test('with the whole cast on stage a blocked move is a flub, as before', () => {
    const level = scene('a2s8');
    const { flow, host, clock } = setup(level);
    take(flow, clock, 'UWWWDDDLLLLLLL');
    take(flow, clock, 'DDWWWWWWWDLLLL');
    assert.equal(flow.session.wholeCast, true);
    assert.equal(flow.hud().soFar, false);
    host.toasts.length = 0;
    take(flow, clock, 'WWWWWWWWWWWWWW');
    assert.ok(flow.session.flubs > 0);
    assert.ok(host.toasts.some((text) => /^Role [AB] flubbed: /.test(text)), 'named as a flub at the beat it happens');
    assert.ok(host.sounds.includes('flub'));
  });

  test('the solutions still earn what they earned: opening night is not touched', () => {
    const level = scene('a2s8');
    const { flow, clock } = setup(level);
    for (const script of level.solution) take(flow, clock, script);
    assert.equal(flow.session.status, 'solved');
    assert.equal(flow.session.flubs, 0);
    assert.equal(flow.session.ribbons.clean, true);
  });
});

describe('Y04 and Y05: toasts', () => {
  test('Y05: a warning from the last beat is taken down before the card for the next take', () => {
    const { flow, host, clock } = setup(DOOR);
    take(flow, clock, 'WWWWU');
    assert.match(host.toasts.at(-1), wall);
    assert.equal(host.cardKind, 'take');
    assert.equal(host.up, null, 'nothing hangs over the card');
  });

  test('Y04: the key that stops Watch tapes is not played, and the player is told', () => {
    const { flow, host, clock } = setup(TAPE);
    clock.advance(700);
    flow.command('continue');
    clock.advance(500);
    flow.command('tapes');
    assert.equal(flow.phase, 'preview');
    flow.command('W');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.live, '', 'the key was not played');
    assert.equal(host.toasts.at(-1), 'Back to your take');
    flow.command('W');
    assert.equal(flow.session.live, 'W');
    assert.equal(host.up, null, 'the line goes with the next beat');
  });

  test('Y04: T itself stops the tapes without the line', () => {
    const { flow, host, clock } = setup(TAPE);
    clock.advance(700);
    flow.command('continue');
    clock.advance(500);
    flow.command('tapes');
    flow.command('tapes');
    assert.equal(host.toasts.includes('Back to your take'), false);
  });
});

describe('Y03 and Y08: the title after the jump, and the credits line', () => {
  const levels = LEVELS.map((def) => ({ id: def.id, act: def.act }));
  const ids = levels.map((level) => level.id);
  const starts = actStarts(levels);
  const third = levels.findIndex((level) => level.act === 3);
  const back = (solved, skipped = {}) => actReturnIndex(levels, 3, solved, unlockedFlags(ids, solved, false, skipped, starts), skipped);

  test('before III-1 is solved there is no way back to offer (the link is still the jump)', () => {
    assert.equal(back({}), -1);
    assert.equal(back({ [ids[0]]: {} }), -1);
  });

  test('after the jump and III-1, the link leads to III-2 while Continue leads to I-1', () => {
    const solved = { [ids[third]]: {} };
    assert.equal(nextSceneIndex(ids, solved, false, {}, starts), 0);
    assert.equal(back(solved), third + 1);
  });

  test('a skipped scene of the act is offered only when nothing fresh is open, and a finished act offers nothing', () => {
    const solved = { [ids[third]]: {} };
    assert.equal(back(solved, { [ids[third + 1]]: true }), third + 2);
    const all = Object.fromEntries(ids.slice(third).map((id) => [id, {}]));
    assert.equal(back(all), -1);
    delete all[ids[third + 3]];
    assert.equal(back(all), third + 3);
    assert.equal(actReturnIndex(levels, 9, all, ids.map(() => true)), -1);
  });

  test('Y08: the credits line says "every part" only when every scene is solved', () => {
    assert.match(creditsLine({ solved: 24, total: 24 }), /^You played every part/);
    assert.doesNotMatch(creditsLine({ solved: 12, total: 24 }), /every part/);
    assert.match(creditsLine({ solved: 12, total: 24 }), /12 scenes are still waiting/);
    assert.match(creditsLine({ solved: 23, total: 24 }), /One scene is still waiting/);
  });
});
