/**
 * Tests for the fixes that answer the outside code review of 2026-12-22 (docs/QA_REPORT.md,
 * section 12). The item numbers (B2, B3, ...) are the ones used there.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { initialState, isDoorOpen, isSolved, runTake, step } from '../src/core/sim.js';
import { LEVELS } from '../src/levels.js';
import { DRAFT } from '../tools/design/draft.mjs';
import { LIFT_GUARD_MS, PlayFlow, blockingRole, doorChanges } from '../src/ui/flow.js';
import { actStarts, nextSceneIndex, unlockedFlags } from '../src/ui/model.js';

function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    set(fn, ms) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { fn, at: now + ms });
      return id;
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

function fakeHost() {
  const host = { cardKind: null, cardInfo: null, toasts: [], announced: [], sounds: [], exits: [], helped: [], solvedWith: null };
  host.sync = () => {};
  host.card = (kind, info) => { host.cardKind = kind; host.cardInfo = info ?? null; };
  host.toast = (text) => host.toasts.push(text);
  host.untoast = () => {};
  host.announce = (text) => host.announced.push(text);
  host.sound = (name) => host.sounds.push(name);
  host.snap = () => {};
  host.move = () => {};
  host.curtain = () => {};
  host.celebrate = () => {};
  host.solved = (ribbons, steps) => { host.solvedWith = { ribbons, steps }; };
  host.progress = () => {};
  host.help = (state) => host.helped.push(state);
  host.exit = (where) => host.exits.push(where);
  return host;
}

function setup(level, options = {}) {
  const clock = fakeClock();
  const host = fakeHost();
  const flow = new PlayFlow({ level, host, clock, label: 'Act I · Scene 1', ...options });
  flow.start();
  return { flow, host, clock };
}

/** Lifts the between-takes card as a player would and lets the guard after it run out. */
function nextTake({ flow, clock }) {
  clock.advance(700);
  flow.command('continue');
  clock.advance(500);
}

const DOOR = parseLevel({ id: 'door', act: 1, title: 'Door', direction: 'Hold it.', beats: 5, par: 5, map: ['#######', '#1.A.x#', '#2a####', '#######'] });
const TRIO = parseLevel({ id: 'trio', act: 2, title: 'Trio', direction: 'Three.', beats: 4, par: null, map: ['#####', '#1.x#', '#2.x#', '#3.x#', '#####'] });
const scene = (id) => {
  const def = LEVELS.find((entry) => entry.id === id);
  return { def, level: parseLevel(def) };
};

describe('B3: a door is heard and announced when it really opens or shuts', () => {
  test('doorChanges: a plate let go under an occupied doorway is "held", and the door shuts when the doorway is left', () => {
    // Role B stands on the plate while Role A walks into the doorway, then steps off.
    const { states } = runTake(DOOR, ['RRWRR', 'RLWWW'], 1, true);
    assert.deepEqual(doorChanges(DOOR, states[0], states[1]), [{ colour: 'a', open: true, held: false }], 'beat 1: the plate is pressed');
    assert.deepEqual(doorChanges(DOOR, states[1], states[2]), [{ colour: 'a', open: true, held: true }], 'beat 2: the plate is let go, the doorway is occupied');
    assert.deepEqual(doorChanges(DOOR, states[2], states[3]), [], 'beat 3: nothing changes');
    assert.deepEqual(doorChanges(DOOR, states[3], states[4]), [{ colour: 'a', open: false, held: false }], 'beat 4: the doorway is left and the door shuts');
    assert.deepEqual(doorChanges(DOOR, null, states[1]), []);
  });

  test('doorChanges: one colour with two doors, one held and one shutting, counts as shutting', () => {
    const level = parseLevel({ id: 'two', beats: 4, map: ['#######', '#1.A.x#', '#2a####', '#..A..#', '#######'] });
    const { states } = runTake(level, ['RRWW', 'RLWW'], 1, true);
    assert.deepEqual(doorChanges(level, states[1], states[2]), [{ colour: 'a', open: false, held: false }]);
  });

  test('I-5 by its stored solution: every sound and every announcement matches the doors on stage', () => {
    const { def, level } = scene('a1s5');
    const game = setup(level);
    const { flow, host } = game;
    flow.command('continue');
    for (const action of def.solution[0]) flow.command(action);
    nextTake(game);
    const { states, events } = runTake(level, def.solution, 1, true);
    let held = 0;
    let silentBefore = 0;
    [...def.solution[1]].forEach((action, beat) => {
      const sounds = host.sounds.length;
      const said = host.announced.length;
      flow.command(action);
      const heard = host.sounds.slice(sounds);
      const spoken = host.announced.slice(said).join(' ');
      let opened = 0;
      let shut = 0;
      for (const [x, y] of level.doors) {
        const was = isDoorOpen(level, states[beat], x, y);
        const is = isDoorOpen(level, states[beat + 1], x, y);
        if (!was && is) opened += 1;
        if (was && !is) shut += 1;
      }
      assert.equal(heard.filter((name) => name === 'doorOpen').length, opened, `beat ${beat + 1}: doors heard opening`);
      assert.equal(heard.filter((name) => name === 'doorClose').length, shut, `beat ${beat + 1}: doors heard closing`);
      assert.equal((spoken.match(/door opens\./g) ?? []).length, opened, `beat ${beat + 1}: doors announced opening`);
      assert.equal((spoken.match(/door closes\./g) ?? []).length, shut, `beat ${beat + 1}: doors announced closing`);
      // What the review found: the simulation's own door event says "closed" on a beat when
      // the door is held open, and says nothing on the beat it shuts.
      const plateLetGo = events[beat].filter((e) => e.type === 'door' && !e.open).length;
      if (plateLetGo > shut) {
        held += 1;
        assert.match(spoken, /plate is let go, and the door is held open from the doorway/, `beat ${beat + 1}`);
      }
      if (shut > plateLetGo) silentBefore += 1;
    });
    assert.equal(flow.session.status, 'solved');
    assert.equal(held, 1, 'beat 2: the first plate is let go while The Rival stands in the first doorway');
    assert.equal(silentBefore, 1, 'beat 5: that door shuts when The Rival leaves it, with no plate changing');
  });
});

describe('B2: N, X and the role numbers on opening night and on the result card', () => {
  const solved = (options) => {
    const game = setup(DOOR, { nudges: ['One.', 'Two.'], help: { fails: 3, shown: 1 }, ...options });
    game.flow.solveWith(['RRRRW', 'RWWWW']);
    return game;
  };

  for (const key of ['nudge', 'hide-nudge', 'amend0', 'amend1', 'amend3']) {
    // Since the cold playtest only Enter, the Skip button and a mouse click skip opening
    // night; these keys did so before and now do nothing there.
    test(`${key} does nothing during the opening-night sequence`, () => {
      const early = solved();
      assert.equal(early.flow.phase, 'solved-intro');
      early.flow.command(key);
      assert.equal(early.flow.phase, 'solved-intro', 'at the curtain before the replay');
      const late = solved();
      for (let i = 0; i < 5000 && late.flow.phase !== 'opening'; i += 1) late.clock.advance(1);
      assert.equal(late.flow.phase, 'opening');
      late.flow.command(key);
      assert.equal(late.flow.phase, 'opening', 'in the replay itself');
      assert.equal(late.host.cardKind, null);
      assert.deepEqual(late.host.helped, [], 'nothing about nudges is written back');
      assert.equal(late.flow.session.status, 'solved', 'no take was touched');
    });
  }

  test('N and X on the result card change nothing and write nothing to the save', () => {
    const game = solved();
    game.flow.skip();
    assert.equal(game.flow.phase, 'result');
    const before = { shown: game.flow.help.shown, sounds: game.host.sounds.length, said: game.host.announced.length };
    for (const key of ['nudge', 'hide-nudge', 'amend0']) game.flow.command(key);
    game.flow.cardAction('nudge');
    assert.deepEqual(game.host.helped, [], 'the nudge count does not go back into the save of a solved scene');
    assert.equal(game.flow.help.shown, before.shown);
    assert.equal(game.host.sounds.length, before.sounds);
    assert.equal(game.host.announced.length, before.said);
    assert.equal(game.flow.phase, 'result');
    assert.equal(game.host.cardKind, 'result');
  });

  test('N still asks for a nudge while the scene is being rehearsed', () => {
    const game = setup(DOOR, { nudges: ['One.', 'Two.'], help: { fails: 3, shown: 0 } });
    game.flow.command('continue');
    game.flow.command('nudge');
    assert.deepEqual(game.host.helped, [{ fails: 3, shown: 1 }]);
  });

  test('N, X and a role number on a scene\'s first card only lift it', () => {
    for (const key of ['nudge', 'hide-nudge', 'amend0']) {
      const game = setup(DOOR, { nudges: ['One.'], help: { fails: 3, shown: 0 } });
      assert.equal(game.flow.phase, 'intro');
      game.flow.command(key);
      assert.equal(game.flow.phase, 'play', key);
      assert.equal(game.flow.session.beat, 0);
      assert.deepEqual(game.host.helped, [], key);
    }
  });
});

describe('B4: H or T right after the press that lifts the card between takes', () => {
  const atCard = () => {
    const game = setup(DOOR);
    game.flow.command('continue');
    for (const action of 'RRRRW') game.flow.command(action);
    game.clock.advance(700);
    assert.equal(game.flow.cardUp, true);
    return game;
  };

  test('H within the guard time is dropped: the take is not held to the curtain', () => {
    const game = atCard();
    game.flow.command('continue');
    assert.equal(game.flow.phase, 'play');
    game.clock.advance(LIFT_GUARD_MS - 40);
    game.flow.command('hold');
    assert.equal(game.flow.session.beat, 0, 'no beat was played');
    assert.equal(game.flow.session.live, '');
    assert.equal(game.flow.phase, 'play');
    assert.equal(game.flow.help.fails, 0, 'and no failed curtain was counted');
    // A second H on the heels of the first is the same burst.
    game.clock.advance(LIFT_GUARD_MS - 40);
    game.flow.command('hold');
    assert.equal(game.flow.session.beat, 0);
  });

  test('H after the guard time holds as before', () => {
    const game = atCard();
    game.flow.command('continue');
    game.clock.advance(LIFT_GUARD_MS + 20);
    game.flow.command('hold');
    assert.equal(game.flow.session.live, 'WWWWW');
  });

  test('H lifting the card and H again at once: one lift, no hold', () => {
    const game = atCard();
    game.flow.command('hold');
    assert.equal(game.flow.phase, 'play');
    game.clock.advance(30);
    game.flow.command('hold');
    assert.equal(game.flow.session.beat, 0);
  });

  test('T within the guard time does not start the tapes', () => {
    const tape = parseLevel({ id: 't', act: 3, title: 'T', direction: 'x', beats: 4, par: null, improv: true, given: ['RRWW'], map: ['######', '#1.x.#', '#2.x.#', '#3.x.#', '######'] });
    const game = setup(tape);
    game.flow.command('continue');
    for (const action of 'RRWW') game.flow.command(action);
    game.clock.advance(700);
    assert.equal(game.flow.cardUp, true);
    game.flow.command('continue');
    game.clock.advance(50);
    game.flow.command('tapes');
    assert.equal(game.flow.phase, 'play');
    game.clock.advance(LIFT_GUARD_MS + 20);
    game.flow.command('tapes');
    assert.equal(game.flow.phase, 'preview');
  });
});

describe('B5: the small ones', () => {
  test('R on the card between takes does not wipe a set-aside take that has just come back', () => {
    const game = setup(TRIO);
    const { flow, host, clock } = game;
    flow.command('continue');
    for (const action of 'RRWW') flow.command(action);
    nextTake(game);
    flow.command('R');
    assert.equal(flow.session.liveRole, 1);
    // Role A is picked in the middle of Role B's take: that take is set aside.
    flow.command('amend0');
    assert.equal(flow.session.pending, 'R');
    for (const action of 'RRWW') flow.command(action);
    clock.advance(700);
    assert.equal(flow.cardUp, true);
    assert.equal(flow.session.liveRole, 1);
    assert.equal(flow.session.live, 'R', 'the take is back behind the card');
    flow.command('retake');
    assert.equal(flow.phase, 'play', 'R lifts the card');
    assert.equal(flow.session.live, 'R', 'and the take that came back is still there');
    assert.ok(!host.toasts.some((text) => /Take cleared/.test(text)));
    // Once the card is down, R is a retake as ever, and Z brings the take back.
    clock.advance(500);
    flow.command('retake');
    assert.equal(flow.session.live, '');
    flow.command('undo');
    assert.equal(flow.session.live, 'R');
  });

  test('R before the card is up still retakes the take that has just ended', () => {
    const game = setup(TRIO);
    game.flow.command('continue');
    for (const action of 'RRWW') game.flow.command(action);
    assert.equal(game.flow.phase, 'interlude');
    assert.equal(game.flow.cardUp, false);
    game.flow.command('retake');
    assert.equal(game.flow.phase, 'play');
    assert.equal(game.flow.session.liveRole, 0);
    assert.equal(game.flow.session.live, '');
  });

  test('blockingRole: with three roles on stage the one that was really in the way is named', () => {
    // A walks into B. B then steps away and C steps onto the tile B left, all on one beat.
    const swap = parseLevel({ id: 'swap', beats: 4, map: ['#####', '#12x#', '##3##', '#####'] });
    const { states, events } = runTake(swap, ['RWWW', 'RWWW', 'UWWW'], 2, true);
    const flub = events[0].find((e) => e.type === 'flub');
    assert.equal(flub.role, 0);
    assert.deepEqual([states[1].actors[2].x, states[1].actors[2].y], [2, 1], 'Role C ends the beat on the tile Role A wanted');
    assert.equal(blockingRole(flub, states[0], states[1]), 1, 'but it was Role B that stood there when Role A moved');
    // The other order: an earlier role has already moved onto the tile when a later one tries it.
    const meet = parseLevel({ id: 'meet', beats: 4, map: ['#####', '#1x2#', '#####'] });
    const run = runTake(meet, ['RWWW', 'LWWW'], 1, true);
    const late = run.events[0].find((e) => e.type === 'flub');
    assert.equal(late.role, 1);
    assert.equal(blockingRole(late, run.states[0], run.states[1]), 0);
    assert.equal(blockingRole({ role: 0 }, run.states[0], run.states[1]), -1, 'an event with no target names nobody');
    // A wall or a crate is no role.
    const wall = runTake(meet, ['LWWW', 'WWWW'], 1, true);
    assert.equal(blockingRole(wall.events[0][0], wall.states[0], wall.states[1]), -1);
  });

  test('the flub line on screen names the right role with three roles on stage', () => {
    const swap = parseLevel({ id: 'swap', act: 1, title: 'Swap', direction: 'x', beats: 4, par: null, map: ['#####', '#12x#', '##3##', '#####'] });
    const game = setup(swap, { saved: { recorded: ['RWWW', 'RWWW'], live: '' } });
    game.flow.command('continue');
    game.flow.command('U');
    assert.match(game.host.toasts.at(-1), /^Role A flubbed: Role B was in the way/);
  });

  test('Prev role is off while the tapes are being watched, and back on afterwards', () => {
    const tape = parseLevel({ id: 't', act: 3, title: 'T', direction: 'x', beats: 4, par: null, improv: true, given: ['RRWW'], map: ['######', '#1.x.#', '#2.x.#', '#3.x.#', '######'] });
    const game = setup(tape);
    const { flow, clock } = game;
    flow.command('continue');
    assert.equal(flow.hud().canPrev, false, 'only a tape comes before');
    for (const action of 'RRWW') flow.command(action);
    nextTake(game);
    assert.equal(flow.session.liveRole, 2);
    assert.equal(flow.hud().canPrev, true);
    assert.equal(flow.hud().prevLetter, 'B');
    flow.command('tapes');
    assert.equal(flow.phase, 'preview');
    assert.equal(flow.hud().canPrev, false);
    assert.equal(flow.hud().prevLetter, '');
    clock.advance(10000);
    assert.equal(flow.phase, 'play');
    assert.equal(flow.hud().canPrev, true);
  });
});

describe('C1: I-6 says what its timing rests on', () => {
  test('the hint is there, is the same in the draft, and is true of the stored solution', () => {
    const { def, level } = scene('a1s6');
    assert.match(def.hint, /A door that is open when a beat starts stays open for that beat\./);
    assert.match(def.hint, /step off the plate on the very beat the other steps into the doorway/);
    assert.equal(DRAFT.find((entry) => entry.title === def.title).hint, def.hint);
    assert.equal(def.hintTouch, undefined, 'it names no key, so it needs no touch twin');
    // In the stored solution it happens twice: The Lead leaves the outside plate as The
    // Rival steps into the doorway, and The Rival leaves the inside plate as The Lead does.
    const { states } = runTake(level, def.solution, 1, true);
    const [dx, dy] = level.doors[0];
    const onPlate = (state, role) => level.plates.some(([x, y]) => state.actors[role].x === x && state.actors[role].y === y);
    const inDoor = (state, role) => state.actors[role].x === dx && state.actors[role].y === dy;
    const swaps = [];
    for (let beat = 1; beat < states.length; beat += 1) {
      for (const [leaver, enterer] of [[0, 1], [1, 0]]) {
        if (onPlate(states[beat - 1], leaver) && !onPlate(states[beat], leaver) && !inDoor(states[beat - 1], enterer) && inDoor(states[beat], enterer)) swaps.push([beat, leaver]);
      }
    }
    assert.deepEqual(swaps, [[3, 0], [6, 1]]);
  });

  test('exhaustive search: I-6 cannot be solved without one role leaving a plate as the other enters the doorway', () => {
    const { level } = scene('a1s6');
    const actions = ['U', 'D', 'L', 'R', 'W'];
    const key = (state) => state.actors.map((a) => `${a.x},${a.y}`).join(';');
    const onPlate = (state, role) => level.plates.some(([x, y]) => state.actors[role].x === x && state.actors[role].y === y);
    const inDoor = (state, role) => level.doors.some(([x, y]) => state.actors[role].x === x && state.actors[role].y === y);
    // Every reachable position after each beat, kept apart by whether the swap has happened.
    let layer = new Map([[`${key(initialState(level, 1))}|0`, { state: initialState(level, 1), swapped: false }]]);
    for (let beat = 0; beat < level.beats; beat += 1) {
      const next = new Map();
      for (const { state, swapped } of layer.values()) {
        for (const lead of actions) {
          for (const rival of actions) {
            const after = step(level, state, [lead, rival], -1).state;
            let now = swapped;
            for (const [leaver, enterer] of [[0, 1], [1, 0]]) {
              if (onPlate(state, leaver) && !onPlate(after, leaver) && !inDoor(state, enterer) && inDoor(after, enterer)) now = true;
            }
            next.set(`${key(after)}|${now ? 1 : 0}`, { state: after, swapped: now });
          }
        }
      }
      layer = next;
    }
    const solved = [...layer.values()].filter(({ state }) => isSolved(level, state, 2));
    assert.ok(solved.length > 0);
    assert.ok(solved.every(({ swapped }) => swapped), 'no solved ending is reached without it');
  });

  test('the map, the beats, the par and the solution of I-6 are what they were', () => {
    const { def } = scene('a1s6');
    assert.deepEqual(def.map, ['########', '#a.1####', '##.2Aax#', '#####x##', '########']);
    assert.deepEqual([def.beats, def.par], [8, 11]);
    assert.deepEqual(def.solution, ['LLRDRRRR', 'WWRRWDWW']);
  });
});

describe('C2: the first scene of each act is open from the start', () => {
  const levels = LEVELS.map((def) => parseLevel(def));
  const ids = levels.map((level) => level.id);
  const starts = actStarts(levels);

  test('actStarts names the first scene of each act, in play order', () => {
    assert.deepEqual(starts.map((index) => ids[index]), ['a1s1', 'a2s1', 'a3s1']);
    assert.deepEqual(actStarts([{ act: 2 }, { act: 2 }, { act: 5 }]), [0, 2]);
    assert.deepEqual(actStarts([]), []);
  });

  test('a fresh save has exactly those open, and the first scene of Act III has a tape', () => {
    const open = unlockedFlags(ids, {}, false, {}, starts);
    assert.deepEqual(ids.filter((_, index) => open[index]), ['a1s1', 'a2s1', 'a3s1']);
    assert.ok(levels[starts[2]].given.length > 0);
    assert.equal(levels.findIndex((level) => level.given.length > 0), starts[2], 'no tape before Act III');
  });

  test('inside an act the scenes still open one after another', () => {
    const open = unlockedFlags(ids, { a3s1: {} }, false, { a2s1: true }, starts);
    assert.deepEqual(ids.filter((_, index) => open[index]), ['a1s1', 'a2s1', 'a2s2', 'a3s1', 'a3s2']);
  });

  test('"Play" keeps to play order: an open later act never comes before an unsolved earlier scene', () => {
    assert.equal(nextSceneIndex(ids, {}, false, {}, starts), 0);
    assert.equal(ids[nextSceneIndex(ids, { a3s1: {} }, false, {}, starts)], 'a1s1');
    assert.equal(ids[nextSceneIndex(ids, { a1s1: {}, a3s1: {} }, false, {}, starts)], 'a1s2');
    const actOne = Object.fromEntries(ids.filter((id) => id.startsWith('a1')).map((id) => [id, {}]));
    assert.equal(ids[nextSceneIndex(ids, actOne, false, {}, starts)], 'a2s1');
    const all = Object.fromEntries(ids.map((id) => [id, {}]));
    assert.equal(nextSceneIndex(ids, all, false, {}, starts), 0);
  });

  test('without `starts` the old rule holds: only the very first scene', () => {
    assert.deepEqual(unlockedFlags(['a', 'b', 'c'], {}), [true, false, false]);
  });

  test('a player who jumps in gets the rules in short on the scene\'s first card, and only there', () => {
    const primer = 'New here? Arrow keys move, Space waits.';
    const game = setup(TRIO, { primer });
    assert.equal(game.host.cardInfo.notes.at(-1), primer);
    game.flow.command('continue');
    for (const action of 'RRWW') game.flow.command(action);
    game.clock.advance(700);
    assert.equal(game.flow.cardUp, true);
    assert.ok(!game.host.cardInfo.notes.includes(primer));
    assert.deepEqual(setup(TRIO).host.cardInfo.notes, []);
  });
});

describe('A5: the numbers the documents give', () => {
  test('a perfect run: 300 moves, 520 presses with every wait, 507 when Hold ends each take', () => {
    let moves = 0;
    let presses = 0;
    let withHold = 0;
    for (const def of LEVELS) {
      for (const script of def.solution.slice((def.given ?? []).length)) {
        const tail = script.match(/W*$/)[0].length;
        moves += script.replaceAll('W', '').length;
        presses += script.length;
        // One press of H stands in for the waits at the end of a take.
        withHold += script.length - tail + (tail > 0 ? 1 : 0);
      }
    }
    assert.deepEqual({ moves, presses, withHold }, { moves: 300, presses: 520, withHold: 507 });
  });

  test('three scenes have more roles than marks, so "every role on a mark" is not the rule', () => {
    const spare = LEVELS.filter((def) => {
      const level = parseLevel(def);
      return level.marks.length < level.roles;
    }).map((def) => def.id);
    assert.deepEqual(spare, ['a3s4', 'a3s7', 'a3s8']);
  });
});
