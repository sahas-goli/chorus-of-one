// The findings of the ninth review (docs/QA_RETEST_9.md, Z01 to Z04), each with the key
// line its report gives.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow, SO_FAR_LINGER_BEATS, SO_FAR_TOAST_MS } from '../src/ui/flow.js';
import { BLOCKED_RULE, countPart, statusLine } from '../src/ui/model.js';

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
  host.toast = (text, ms) => { host.toasts.push(text); host.up = text; host.ms = ms; };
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
const soFar = /blocked so far/;

/** II-8 with Role A recorded and take 2 played up to the beat before Role A is first blocked. */
function middleTake() {
  const made = setup(scene('a2s8'));
  take(made.flow, made.clock, 'UWWWDDDLLLLLLL');
  made.clock.advance(700);
  made.flow.command('continue');
  made.clock.advance(500);
  for (const key of 'DDWWW') {
    made.flow.command(key);
    made.clock.advance(200);
  }
  made.host.toasts.length = 0;
  made.host.announced.length = 0;
  return made;
}

describe('Z01: the one "blocked so far" line of a take', () => {
  test('it is shorter, stays up longer, and lasts through the next two beats', () => {
    const { flow, host, clock } = middleTake();
    flow.command('W');
    const line = host.toasts.at(-1);
    assert.match(line, /^Role A blocked so far: \S+ \S+ door shut\. A later role may clear the way$/);
    assert.ok(line.split(" ").length <= 16, `${line.split(" ").length} words, where it was 21`);
    assert.equal(host.ms, SO_FAR_TOAST_MS, 'the play screen is asked to keep it up longer than other lines');
    assert.ok(SO_FAR_TOAST_MS >= 4000 && SO_FAR_TOAST_MS <= 5000);
    assert.equal(SO_FAR_LINGER_BEATS, 2);
    for (let i = 0; i < SO_FAR_LINGER_BEATS; i += 1) {
      clock.advance(200);
      flow.command('W');
      assert.equal(host.up, line, `still up after ${i + 1} more beat${i ? 's' : ''}`);
    }
    clock.advance(200);
    flow.command('W');
    assert.equal(host.up, null, 'the third beat takes it down');
    assert.equal(host.toasts.filter((text) => soFar.test(text)).length, 1, 'and it is not said again while the take goes on');
  });

  test('other lines about a beat still go with the next beat', () => {
    const DOOR = parseLevel({ id: 'door', act: 1, title: 'Door', direction: 'Hold it.', beats: 5, par: 5, map: ['#######', '#1.A.x#', '#2a####', '#######'] });
    const { flow, host, clock } = setup(DOOR);
    clock.advance(700);
    flow.command('continue');
    clock.advance(500);
    flow.command('U');
    assert.match(host.up, /Blocked by a wall/);
    assert.equal(host.ms, undefined, 'the usual time');
    clock.advance(200);
    flow.command('W');
    assert.equal(host.up, null);
  });

  test('Retake: the line is shown again at the first blocked beat of the new take', () => {
    const { flow, host, clock } = middleTake();
    flow.command('W');
    flow.command('retake');
    assert.match(host.up, /^Take cleared/, 'Retake takes the line down and says its own');
    clock.advance(3000);
    for (const key of 'DDWWWW') {
      flow.command(key);
      clock.advance(200);
    }
    assert.equal(host.toasts.filter((text) => soFar.test(text)).length, 2);
    assert.match(host.up, soFar);
  });

  test('Retake, then straight on: the line replaces "Take cleared" and is not swallowed', () => {
    const { flow, host } = middleTake();
    flow.command('W');
    flow.command('retake');
    for (const key of 'DDWWWW') flow.command(key);
    assert.match(host.up, soFar);
  });

  test('Undo back past the blocked beat: the line comes down, and is shown again when the beat is replayed', () => {
    const { flow, host, clock } = middleTake();
    flow.command('W');
    clock.advance(200);
    flow.command('undo');
    assert.equal(host.up, null, 'a line about a beat that was taken back does not stay');
    clock.advance(200);
    flow.command('W');
    assert.match(host.up, soFar);
    assert.equal(host.toasts.filter((text) => soFar.test(text)).length, 2);
    // An undo that does not reach the beat of the line leaves it said.
    clock.advance(200);
    flow.command('W');
    clock.advance(200);
    flow.command('undo');
    clock.advance(200);
    flow.command('W');
    assert.equal(host.toasts.filter((text) => soFar.test(text)).length, 2);
  });

  test('the curtain still takes the line down before the next card (Y05)', () => {
    const { flow, host, clock } = middleTake();
    for (const key of 'WWWWDLLLL') {
      flow.command(key);
      clock.advance(200);
    }
    clock.advance(1500);
    assert.equal(host.cardKind, 'take');
    assert.equal(host.up, null);
  });

  test('the short reason is worded for a door, a wall, an actor and a crate', () => {
    const { flow } = middleTake();
    const level = flow.level;
    const state = flow.session.state;
    const wallAt = (() => {
      for (let y = 0; y < level.height; y += 1) for (let x = 0; x < level.width; x += 1) if (level.tiles[y][x] === '#') return [x, y];
      return null;
    })();
    assert.ok(wallAt);
    assert.equal(flow.blockerShort({ type: 'flub', role: 0, to: wallAt }, state), 'a wall in the way');
    const other = state.actors[1];
    assert.equal(flow.blockerShort({ type: 'flub', role: 0, to: [other.x, other.y] }, state), 'Role B in the way');
    assert.equal(flow.blockerShort({ type: 'flub', role: 0 }, state), 'the way is shut');
  });
});

describe('Z02: the beat line in a scene with tapes keeps its shape', () => {
  test('statusLine: a ghost part and the dot before it hold their place unseen', () => {
    const html = statusLine(['Beat 4/8', 'Your moves 2', { html: '<span class="blocked-count">0 blocked</span>', ghost: true }]);
    assert.equal(
      html,
      '<span class="seg">Beat 4/8 ·</span> <span class="seg">Your moves 2<span class="ghost" aria-hidden="true"> ·</span></span> <span class="seg ghost" aria-hidden="true"><span class="blocked-count">0 blocked</span></span>',
    );
    // Shown, the same part is an ordinary one, and an empty one is left out.
    assert.equal(statusLine(['Beat 4/8', { html: '1 blocked', ghost: false }]), statusLine(['Beat 4/8', '1 blocked']));
    assert.equal(statusLine(['Beat 4/8', { html: '', ghost: true }]), statusLine(['Beat 4/8']));
    assert.equal(statusLine(['Beat 4/8', '']), '<span class="seg">Beat 4/8</span>');
  });

  test('countPart: with tapes the count is "N blocked", there from the first beat', () => {
    const none = countPart({ flubs: 0, soFar: true, taped: 1 });
    const one = countPart({ flubs: 1, soFar: true, taped: 1 });
    assert.equal(none.ghost, true);
    assert.equal(one.ghost, false);
    assert.match(none.html, />0 blocked</);
    assert.match(one.html, />1 blocked</);
    assert.equal(/so far/.test(one.html), false, 'the short text: the line is narrow beside the tape buttons');
    assert.equal(none.html.replace('0 blocked', '1 blocked'), one.html, 'the unseen part is the seen one with another digit');
  });

  test('countPart: with tapes and the whole cast, "1 flub" is as wide as "0 flubs" and "2 flubs"', () => {
    const strip = (html) => html.replace(/<[^>]+>/g, '');
    assert.equal(countPart({ flubs: 0, soFar: false, taped: 2 }).ghost, true);
    assert.equal(strip(countPart({ flubs: 0, soFar: false, taped: 2 }).html), '0 flubs');
    const one = countPart({ flubs: 1, soFar: false, taped: 2 });
    assert.equal(one.ghost, false);
    assert.match(one.html, /1 flub<span class="ghost" aria-hidden="true">s<\/span>/);
    assert.equal(strip(countPart({ flubs: 2, soFar: false, taped: 2 }).html), '2 flubs');
  });

  test('countPart: without tapes nothing changes: no count at 0, the long text after', () => {
    assert.equal(countPart({ flubs: 0, soFar: true, taped: 0 }), '');
    assert.equal(countPart({ flubs: 0, soFar: false, taped: 0 }), '');
    assert.match(countPart({ flubs: 3, soFar: true, taped: 0 }).html, />3 blocked so far</);
    assert.equal(countPart({ flubs: 1, soFar: false, taped: 0 }).html, '<span class="flub-count">1 flub</span>');
    assert.equal(countPart({ flubs: 2, soFar: false, taped: 0 }).html, '<span class="flub-count">2 flubs</span>');
  });

  test('III-2, the line of the report: the hud gives the count part what it needs', () => {
    const { flow, clock } = setup(scene('a3s2'));
    clock.advance(700);
    flow.command('continue');
    clock.advance(500);
    for (const key of 'UUW') {
      flow.command(key);
      clock.advance(200);
    }
    const before = countPart(flow.hud());
    flow.command('R');
    const after = countPart(flow.hud());
    assert.equal(before.ghost, true);
    assert.equal(after.ghost, false);
    assert.equal(before.html.replace('0 blocked', '1 blocked'), after.html);
  });
});

describe('Z03: the rule behind the count', () => {
  test('it promises no rescue: it also holds for a tape the live role itself blocks', () => {
    assert.equal(/may clear|still to come|later role/.test(BLOCKED_RULE), false);
    assert.match(BLOCKED_RULE, /only if it is still blocked on opening night/);
    assert.ok(countPart({ flubs: 1, soFar: true, taped: 1 }).html.includes(`title="${BLOCKED_RULE}"`), 'the tooltip of the count');
    assert.equal(/["<>&]/.test(BLOCKED_RULE), false, 'safe inside an attribute');
  });

  test('III-10, take 1, Right, Right: the count is "1 blocked" and nothing says a later role will help', () => {
    const { flow, host, clock } = setup(scene('a3s10'));
    clock.advance(700);
    flow.command('continue');
    clock.advance(500);
    host.announced.length = 0;
    flow.command('R');
    clock.advance(200);
    flow.command('R');
    const hud = flow.hud();
    assert.equal(hud.flubs, 1);
    assert.equal(hud.soFar, true);
    assert.deepEqual(host.toasts.filter((text) => /later role|still to come/.test(text)), []);
    assert.deepEqual(host.announced.filter((text) => /later role|still to come/.test(text)), []);
    assert.match(host.announced.at(-1), /^Role A is blocked so far: Role C in the way\. Not a flub yet\. /, 'heard: who is in the way, and that it is not a flub yet');
  });
});

describe('Z04: what a screen reader hears in a middle take', () => {
  test('II-8 take 2: the sentence once, with its reason; after that three words a beat', () => {
    const { flow, host, clock } = middleTake();
    for (const key of 'WWWWDLLL') {
      flow.command(key);
      clock.advance(200);
    }
    const beats = host.announced.filter((text) => /Beat \d+ of 14\.$/.test(text));
    assert.equal(beats.length, 8);
    assert.match(beats[0], /^Role A is blocked so far: \S+ \S+ door shut\. Not a flub yet\. /);
    assert.equal(beats.filter((text) => soFar.test(text)).length, 1);
    for (const text of beats.slice(1)) assert.match(text, /^Role A blocked\. /);
    assert.equal(host.announced.some((text) => /flubbed/.test(text)), false);
  });

  test('after Retake the sentence is heard again', () => {
    const { flow, host, clock } = middleTake();
    flow.command('W');
    flow.command('retake');
    host.announced.length = 0;
    for (const key of 'DDWWWWW') {
      flow.command(key);
      clock.advance(200);
    }
    const said = host.announced.filter((text) => /^Role A/.test(text));
    assert.match(said[0], /is blocked so far: .* Not a flub yet\./);
    assert.match(said[1], /^Role A blocked\. /);
  });
});
