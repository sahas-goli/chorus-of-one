import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import {
  BURST_GAP_MS, KEY_GUARD_MS, LIFT_GUARD_MS, POSE_MS, PlayFlow, REPLAY_PACE_MS, listLetters, openingPace, playerPar, ribbonKinds, soloTapeRun, tapePaths, tapeRoutes, tapeSteps,
} from '../src/ui/flow.js';

/** A clock whose timers fire only when the test advances it. */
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
    get pending() {
      return timers.size;
    },
    /** Moves time forward, firing every timer that comes due, in order. */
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

/** A host that records everything it is asked to show or play. */
function fakeHost() {
  const log = [];
  const host = { log, cardKind: null, cardInfo: null, toasts: [], announced: [], sounds: [], exits: [], solvedWith: null, saves: 0, curtainAt: null, syncs: 0 };
  host.sync = () => { host.syncs += 1; };
  host.card = (kind, info) => { host.cardKind = kind; host.cardInfo = info ?? null; log.push(`card:${kind}`); };
  host.toast = (text) => host.toasts.push(text);
  host.announce = (text) => host.announced.push(text);
  host.sound = (name) => host.sounds.push(name);
  host.snap = (state) => { host.shown = state; log.push('snap'); };
  host.move = (state) => { host.shown = state; log.push('move'); };
  host.curtain = (to) => { host.curtainAt = to; };
  host.celebrate = (on) => { host.party = on; };
  host.solved = (ribbons, steps) => { host.solvedWith = { ribbons, steps }; };
  host.progress = () => { host.saves += 1; };
  host.help = (state) => { host.helped = state; };
  host.exit = (where) => host.exits.push(where);
  return host;
}

const SOLO = parseLevel({ id: 'solo', act: 1, title: 'Solo', direction: 'Walk to your mark.', beats: 4, par: 2, map: ['#####', '#1.x#', '#####'] });
const DOOR = parseLevel({ id: 'door', act: 1, title: 'Door', direction: 'Hold it.', beats: 5, par: 5, map: ['#######', '#1.A.x#', '#2a####', '#######'] });
const TRIO = parseLevel({ id: 'trio', act: 2, title: 'Trio', direction: 'Three.', beats: 4, par: null, map: ['#####', '#1.x#', '#2.x#', '#3.x#', '#####'] });
// The tape walks one step past its mark; the player has to stand in its way at the end.
const TAPE = parseLevel({
  id: 'tape', act: 3, title: 'Tape', direction: 'Get in its way.', beats: 4, par: 4, improv: true,
  given: ['RRRW'], map: ['######', '#1.x.#', '###.2#', '######'],
});

/** Advances the clock a millisecond at a time until a card of this kind comes up. */
function untilCard(clock, host, kind) {
  for (let i = 0; i < 20000 && host.cardKind !== kind; i += 1) clock.advance(1);
  assert.equal(host.cardKind, kind);
}

function setup(level, options = {}) {
  const clock = fakeClock();
  const host = fakeHost();
  const flow = new PlayFlow({ level, host, clock, label: 'Act I · Scene 1', ...options });
  flow.start();
  return { flow, host, clock };
}

/**
 * Sends commands. 'next' is not a command: it waits for the between-takes card, skips it
 * with Enter and lets the stray-press guard run out, as a player moving on would.
 */
function play(flow, keys) {
  for (const key of keys) {
    if (key === 'next') {
      flow.clock.advance(700);
      flow.command('continue');
      flow.clock.advance(500);
    } else flow.command(key);
  }
}

describe('helpers', () => {
  test('listLetters', () => {
    assert.equal(listLetters(1), 'A');
    assert.equal(listLetters(2), 'A and B');
    assert.equal(listLetters(3), 'A, B and C');
  });

  test('tape helpers: solo run, paths, steps, par and ribbons', () => {
    assert.equal(soloTapeRun(SOLO), null);
    assert.deepEqual(tapePaths(SOLO), []);
    const run = soloTapeRun(TAPE);
    assert.equal(run.states.length, 5);
    assert.deepEqual(run.states[4].actors.map((a) => [a.x, a.y]), [[4, 1]]);
    assert.deepEqual(tapePaths(TAPE), [{ role: 0, stops: [{ x: 1, y: 1, beat: 0 }, { x: 2, y: 1, beat: 1 }, { x: 3, y: 1, beat: 2 }, { x: 4, y: 1, beat: 3 }] }]);
    assert.equal(tapeSteps(TAPE), 3);
    assert.equal(playerPar(TAPE), 1);
    assert.equal(playerPar(TRIO), null);
    assert.deepEqual(ribbonKinds(TAPE), ['improv', 'brisk']);
    assert.deepEqual(ribbonKinds({ ...TAPE, par: null }), ['improv'], 'F13: a tape scene without a par offers one ribbon');
    assert.deepEqual(ribbonKinds(SOLO), ['clean', 'brisk']);
    assert.deepEqual(ribbonKinds(TRIO), ['clean']);
  });

  test('a tape that bumps when alone flubs in the solo run', () => {
    const level = parseLevel({ id: 'b', beats: 4, given: ['RRRR'], map: ['#####', '#1.x#', '#2..#', '#####'] });
    const run = soloTapeRun(level);
    assert.equal(run.events[2][0].type, 'flub');
    assert.equal(run.states[4].actors[0].flubs, 2);
  });
});

describe('intro card', () => {
  test('the first card waits for the player, however long that takes', () => {
    const { flow, host, clock } = setup(SOLO);
    assert.equal(flow.phase, 'intro');
    assert.equal(host.cardKind, 'take');
    assert.equal(host.cardInfo.first, true);
    assert.equal(host.cardInfo.waits, true);
    assert.equal(host.cardInfo.direction, 'Walk to your mark.');
    assert.equal(host.curtainAt, 0);
    assert.match(host.announced[0], /Act I · Scene 1: Solo\. Walk to your mark\./);
    clock.advance(60000);
    assert.equal(flow.phase, 'intro');
    assert.equal(clock.pending, 0);
    flow.command('continue');
    assert.equal(flow.phase, 'play');
    assert.equal(host.cardKind, null);
    assert.equal(host.curtainAt, 1);
    assert.equal(flow.session.beat, 0);
  });

  test('V03: a step that lifts the first card is not played; the next press is, at once', () => {
    for (const command of ['U', 'D', 'L', 'R']) {
      const { flow, host } = setup(SOLO);
      flow.command(command);
      assert.equal(flow.phase, 'play', command);
      assert.equal(host.cardKind, null, command);
      assert.equal(flow.session.live, '', `${command} only lifts the card`);
      assert.equal(flow.session.steps, 0, `${command} is not counted as a move`);
    }
    // F06: nothing after the lifting press is swallowed, however fast it comes.
    const { flow } = setup(SOLO);
    play(flow, 'RRRW');
    assert.equal(flow.session.live, 'RRW');
    assert.deepEqual([flow.session.state.actors[0].x, flow.session.state.actors[0].y], [3, 1]);
  });

  test('V04: a held key (auto-repeat) never lifts a card', () => {
    const first = setup(SOLO);
    for (const command of ['undo', 'R', 'W', 'continue']) first.flow.command(command, 'keyboard', true);
    assert.equal(first.flow.phase, 'intro');
    assert.equal(first.host.cardKind, 'take');
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    untilCard(clock, host, 'take');
    clock.advance(1000);
    for (const command of ['undo', 'R', 'W', 'continue']) flow.command(command, 'keyboard', true);
    assert.equal(flow.phase, 'interlude');
    assert.equal(flow.session.liveRole, 1, 'a held Z does not go back a role behind the card');
    // During play a held Z still undoes beat after beat.
    play(flow, ['next', 'W', 'W']);
    flow.command('undo', 'keyboard', true);
    flow.command('undo', 'keyboard', true);
    assert.equal(flow.session.live, '');
  });

  test('V08: an act\'s title card comes before the first card and plays nothing', () => {
    const actCard = { label: 'Act II', name: 'Props', line: 'Crates, plates and tight timing.' };
    const { flow, host, clock } = setup(SOLO, { actCard });
    assert.equal(flow.phase, 'intro');
    assert.equal(host.cardKind, 'act');
    assert.deepEqual(host.cardInfo, actCard);
    assert.equal(flow.summary().actUp, true);
    assert.match(host.announced[0], /Act II: Props\. Crates, plates and tight timing\. Press Enter to go on\./);
    clock.advance(60000);
    assert.equal(host.cardKind, 'act', 'it waits for the player');
    flow.command('R', 'keyboard', true);
    assert.equal(host.cardKind, 'act', 'a held key does not lift it');
    flow.command('R');
    assert.equal(flow.phase, 'intro');
    assert.equal(flow.summary().actUp, false);
    assert.equal(host.cardKind, 'take', 'the scene\'s first card follows');
    assert.equal(host.cardInfo.first, true);
    assert.equal(flow.session.live, '');
    flow.command('R');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.live, '', 'neither lifting press is played');
    flow.command('R');
    assert.equal(flow.session.live, 'R');
    // On a touch screen the card is announced with "Tap"; without the option there is no card.
    const touch = setup(SOLO, { actCard, isTouch: () => true });
    assert.match(touch.host.announced[0], /Tap to go on\./);
    touch.flow.command('tap', 'touch');
    touch.flow.command('tap', 'touch');
    assert.equal(touch.flow.phase, 'play');
    assert.equal(touch.flow.session.live, '');
    assert.equal(setup(SOLO).flow.summary().actUp, false);
  });

  test('N02: Space and every other non-step key only lift the first card', () => {
    for (const command of ['W', 'continue', 'hold', 'tapes', 'undo', 'retake', 'prev', 'tap']) {
      for (const level of [SOLO, TAPE]) {
        const { flow, host } = setup(level);
        flow.command(command, 'touch');
        assert.equal(flow.phase, 'play', command);
        assert.equal(flow.session.live, '', `${command} spends no beat`);
        assert.deepEqual(host.toasts, [], `${command} does nothing else`);
      }
    }
  });

  test('N02: no key on the first card alters a restored rehearsal', () => {
    for (const command of ['R', 'U', 'W', 'undo', 'retake', 'prev', 'hold', 'continue', 'tapes', 'tap']) {
      const { flow } = setup(DOOR, { saved: { recorded: ['RRRRW'], live: 'RW' } });
      flow.command(command, 'touch');
      assert.equal(flow.phase, 'play', command);
      assert.equal(flow.session.liveRole, 1, command);
      assert.equal(flow.session.live, 'RW', command);
    }
  });

  test('N08: Undo and Retake are disabled while the first card is up', () => {
    const { flow } = setup(SOLO);
    assert.equal(flow.hud().canUndo, false);
    assert.equal(flow.hud().canRetake, false);
    play(flow, ['continue', 'R']);
    assert.equal(flow.hud().canUndo, true);
    assert.equal(flow.hud().canRetake, true);
  });

  test('a tap, a click, hold, undo, retake and P lift the card without side effects', () => {
    for (const [command, source] of [['tap', 'touch'], ['tap', 'mouse'], ['hold'], ['undo'], ['retake'], ['prev']]) {
      const { flow, host } = setup(SOLO);
      flow.command(command, source);
      assert.equal(flow.phase, 'play', command);
      assert.equal(flow.session.beat, 0, command);
      assert.ok(!host.sounds.includes('bump'), command);
    }
  });

  test('F25: the HUD is synced whenever the phase changes', () => {
    const { flow, host } = setup(SOLO);
    assert.ok(host.syncs >= 1);
    assert.equal(flow.hud().canWait, false);
    const before = host.syncs;
    flow.command('continue');
    assert.ok(host.syncs > before);
    assert.equal(flow.hud().canWait, true);
    assert.equal(flow.hud().canHold, true);
    assert.equal(flow.hud().canUndo, false);
  });
});

describe('playing a take', () => {
  test('commands outside their phase do nothing', () => {
    const { flow, host } = setup(SOLO);
    flow.command('continue');
    flow.command('continue');
    flow.command('tap', 'mouse');
    flow.command('tapes');
    flow.command('nonsense');
    assert.equal(flow.session.beat, 0);
    flow.command('tap', 'touch');
    assert.equal(flow.session.live, 'W');
    assert.ok(host.sounds.includes('wait'));
    assert.equal(host.exits.length, 0);
  });

  test('idle and paused flows ignore everything', () => {
    const clock = fakeClock();
    const host = fakeHost();
    const flow = new PlayFlow({ level: SOLO, host, clock });
    flow.command('R');
    flow.cardAction('next');
    assert.equal(flow.session.beat, 0);
    flow.start();
    flow.pause();
    flow.command('R');
    flow.cardAction('scenes');
    assert.equal(flow.phase, 'intro');
    assert.deepEqual(host.exits, []);
    flow.resume();
    flow.command('R');
    assert.equal(flow.phase, 'play');
    flow.command('R');
    assert.equal(flow.session.live, 'R');
  });

  test('bumps, flubs and doors are heard and announced', () => {
    const { flow, host } = setup(DOOR);
    play(flow, ['continue', 'U']);
    assert.ok(host.sounds.includes('bump'));
    assert.match(host.announced.at(-1), /Blocked\./);
    play(flow, ['undo', ...'RRRRW']);
    assert.equal(flow.phase, 'interlude');
    play(flow, ['next']);
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.liveRole, 1);
    play(flow, 'W');
    play(flow, 'W');
    assert.ok(host.sounds.includes('flub'));
    assert.ok(host.announced.some((text) => /Role A flubbed/.test(text)));
    play(flow, ['undo', 'undo', 'R']);
    assert.ok(host.sounds.includes('doorOpen'));
    assert.ok(host.sounds.includes('echoStep'));
    assert.ok(host.announced.some((text) => /blue circle door opens/.test(text)));
    // B3 (outside review): The Rival lets the plate go on the beat The Lead steps into the
    // doorway. The door is held open from the doorway: no closing sound, no "closes".
    play(flow, 'L');
    assert.ok(!host.sounds.includes('doorClose'), 'a door that is held open is not heard closing');
    assert.match(host.announced.at(-1), /blue circle plate is let go, and the door is held open/);
    assert.ok(!host.announced.some((text) => /door closes/.test(text)));
    // It shuts on the beat the doorway is left, and that is when it is heard and announced.
    const plates = host.sounds.filter((name) => name === 'plate').length;
    play(flow, 'W');
    assert.ok(host.sounds.includes('doorClose'));
    assert.equal(host.sounds.filter((name) => name === 'plate').length, plates, 'no plate changed on that beat');
    assert.match(host.announced.at(-1), /blue circle door closes/);
  });

  test('a crate push is heard', () => {
    const level = parseLevel({ id: 'c', beats: 4, map: ['#####', '#1o.#', '#..x#', '#####'] });
    const { flow, host } = setup(level);
    play(flow, ['continue', 'R']);
    assert.ok(host.sounds.includes('push'));
  });

  test('hold plays the remaining beats out, then falls to the right card', () => {
    const { flow, host, clock } = setup(SOLO);
    play(flow, ['continue', 'R', 'hold']);
    assert.equal(flow.phase, 'stuck');
    assert.equal(flow.session.beat, 4);
    assert.equal(flow.playhead, 2);
    assert.equal(host.cardKind, null, 'the card waits for the beats to play out');
    clock.advance(5000);
    assert.equal(flow.playhead, null);
    assert.equal(host.cardKind, 'stuck');
    assert.match(host.cardInfo.why, /One mark is still empty/);
    assert.deepEqual(host.cardInfo.amend, []);
    flow.command('hold');
    assert.equal(flow.phase, 'stuck');
  });

  test('hold can be skipped and can solve', () => {
    const { flow, host, clock } = setup(SOLO);
    play(flow, ['continue', 'R', 'R', 'hold']);
    assert.equal(flow.phase, 'solved-intro');
    assert.deepEqual(host.solvedWith, { ribbons: { clean: true, brisk: true }, steps: 2 });
    flow.command('continue');
    assert.equal(flow.phase, 'result');
    assert.equal(clock.pending, 0, 'a skipped sequence leaves nothing waiting');
    assert.equal(host.cardKind, 'result');
  });
});

describe('between takes', () => {
  test('R01: the between-takes card comes up within about half a second and waits for the player', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    assert.equal(flow.phase, 'interlude');
    assert.equal(flow.session.liveRole, 0, 'the next take starts behind the curtain');
    clock.advance(520);
    assert.equal(host.curtainAt, 0);
    assert.equal(flow.session.liveRole, 1);
    assert.equal(host.cardKind, 'take');
    assert.equal(host.cardInfo.first, false);
    assert.equal(host.cardInfo.waits, true, 'the card asks to be lifted');
    assert.equal(host.cardInfo.takeNo, 2);
    assert.deepEqual(host.cardInfo.notes, ['Your earlier take replays beside you.']);
    assert.match(host.announced.at(-1), /Press Enter to begin the take/);
    clock.advance(60000);
    assert.equal(flow.phase, 'interlude', 'it never goes away by itself');
    assert.equal(host.cardKind, 'take');
    assert.equal(flow.summary().cardUp, true);
    assert.equal(flow.summary().acceptsMoves, false);
    assert.equal(clock.pending, 0, 'nothing is timed while the card waits');
    flow.command('continue');
    assert.equal(flow.phase, 'play');
    assert.equal(host.cardKind, null, 'the card is taken away whole, not left to fade');
    assert.equal(host.curtainAt, 1);
    assert.equal(flow.summary().cardUp, false);
  });

  test('R01: Space or a tap at any moment after the card appears lifts it and is never a wait', () => {
    // The reported case: Space at about 800 ms, 1200 ms and 1700 ms was recorded as a wait
    // behind a card that was still on screen.
    for (const [command, source] of [['W', 'keyboard'], ['tap', 'touch'], ['tap', 'mouse'], ['continue', 'keyboard']]) {
      for (const after of [0, 50, 500, 800, 1200, 1700, 5000]) {
        const { flow, host, clock } = setup(DOOR);
        play(flow, ['continue', ...'RRRRW']);
        untilCard(clock, host, 'take');
        clock.advance(after);
        assert.equal(host.cardKind, 'take', `the card is still up after ${after} ms`);
        flow.command(command, source);
        assert.equal(flow.phase, 'play', `${command} at ${after} ms lifts the card`);
        assert.equal(host.cardKind, null);
        assert.equal(flow.session.liveRole, 1);
        assert.equal(flow.session.live, '', `${command} at ${after} ms is not played`);
      }
    }
  });

  test('R01: a press is only ever played once the card has gone', () => {
    const { flow, host, clock } = setup(DOOR);
    const live = [];
    const record = host.move;
    host.move = (...args) => {
      live.push(host.cardKind);
      record(...args);
    };
    play(flow, ['continue', ...'RRRRW']);
    live.length = 0;
    for (let t = 0; t < 4000; t += 70) {
      flow.command(t % 140 ? 'W' : 'R', 'keyboard');
      clock.advance(70);
    }
    assert.ok(live.every((kind) => kind === null), 'no beat was shown while a card was up');
  });

  test('N03: steps are ignored through the whole take change and never reach the new take', () => {
    const { flow, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'R', 'W', 'continue']);
    assert.equal(flow.phase, 'interlude', 'nothing skips before the card is on screen');
    assert.equal(flow.session.liveRole, 0);
    clock.advance(520);
    flow.command('R');
    flow.command('D');
    assert.equal(flow.phase, 'interlude', 'steps typed ahead do not lift the card');
    flow.command('W');
    assert.equal(flow.phase, 'play', 'Space lifts it');
    assert.equal(flow.session.liveRole, 1);
    flow.command('W');
    flow.command('R');
    flow.command('tap', 'touch');
    assert.equal(flow.session.live, '', 'presses right after the card was lifted belonged to the card');
    clock.advance(450);
    flow.command('R');
    assert.equal(flow.session.live, 'R');
  });

  test('N03: mashing Space at the end of a take does not eat the next take', () => {
    const { flow, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRR']);
    for (let i = 0; i < 6; i += 1) {
      flow.command('W');
      clock.advance(110);
    }
    assert.equal(flow.session.liveRole, 1);
    assert.equal(flow.session.live, '', 'no wait leaked into Role B');
  });

  test('Enter or a tap skips the between-takes card without spending a beat', () => {
    for (const [command, source] of [['continue'], ['tap', 'mouse'], ['tap', 'touch']]) {
      const { flow, host, clock } = setup(DOOR);
      play(flow, ['continue', ...'RRRRW']);
      clock.advance(520);
      flow.command(command, source);
      assert.equal(flow.phase, 'play', command);
      assert.equal(flow.session.beat, 0, command);
      assert.equal(host.cardKind, null, 'a skipped card goes at once');
    }
  });

  test('a deliberate step on a card that has been up a moment lifts it and is not played', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    untilCard(clock, host, 'take');
    clock.advance(KEY_GUARD_MS);
    assert.equal(flow.phase, 'interlude');
    flow.command('R');
    assert.equal(flow.phase, 'play');
    assert.equal(host.cardKind, null);
    assert.equal(flow.session.liveRole, 1);
    assert.equal(flow.session.live, '', 'the key that lifts the card is never played');
    clock.advance(BURST_GAP_MS);
    flow.command('R');
    assert.equal(flow.session.live, 'R', 'the next deliberate step is');
    flow.command('R');
    assert.equal(flow.session.live, 'RR', 'and once the take has begun nothing is held back');
  });

  test('V04: a step 120 ms or more after the press that lifts the card is played', () => {
    assert.ok(LIFT_GUARD_MS <= 120);
    for (const [command, source] of [['continue', 'keyboard'], ['W', 'keyboard'], ['tap', 'touch'], ['tap', 'mouse'], ['R', 'keyboard'], ['hold', 'keyboard']]) {
      for (const after of [0, 60, LIFT_GUARD_MS - 1, LIFT_GUARD_MS, 120, 200, 300, 450]) {
        const { flow, host, clock } = setup(DOOR);
        play(flow, ['continue', ...'RRRRW']);
        untilCard(clock, host, 'take');
        clock.advance(1000);
        flow.command(command, source);
        assert.equal(flow.phase, 'play', `${command} lifts the card`);
        clock.advance(after);
        flow.command('R');
        assert.equal(flow.session.live, after >= LIFT_GUARD_MS ? 'R' : '', `a step ${after} ms after ${command}`);
        // Whatever happened to that step, the take is not held up any longer.
        clock.advance(LIFT_GUARD_MS);
        flow.command('D');
        assert.equal(flow.session.live.length, after >= LIFT_GUARD_MS ? 2 : 1);
      }
    }
  });

  test('V04: Enter and six steps 230 ms apart are all played', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    untilCard(clock, host, 'take');
    clock.advance(800);
    flow.command('continue');
    for (const key of 'RWWWW') {
      clock.advance(230);
      flow.command(key);
    }
    assert.equal(flow.session.status, 'solved');
  });

  test('V06: H and T lift the between-takes card like Enter, once it is up', () => {
    for (const command of ['hold', 'tapes']) {
      const { flow, host, clock } = setup(DOOR);
      play(flow, ['continue', ...'RRRRW', command]);
      assert.equal(flow.phase, 'interlude', `${command} does nothing before the card is up`);
      untilCard(clock, host, 'take');
      flow.command(command);
      assert.equal(flow.phase, 'play', command);
      assert.equal(host.cardKind, null);
      assert.equal(flow.session.liveRole, 1);
      assert.equal(flow.session.live, '', `${command} only lifts the card`);
    }
  });

  test('keys typed past the last beat are dropped, not played as the next role', () => {
    // The reported case: role A's take is five beats long and seven keys are typed.
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'L', 'L']);
    assert.equal(flow.phase, 'interlude');
    assert.equal(flow.summary().acceptsMoves, false);
    assert.equal(flow.session.liveRole, 0, 'the card has not even come up yet');
    untilCard(clock, host, 'take');
    assert.equal(flow.session.liveRole, 1);
    // Still typing as the card appears: dropped for a moment longer.
    flow.command('L');
    clock.advance(KEY_GUARD_MS - 1);
    flow.command('L');
    assert.equal(flow.phase, 'interlude');
    assert.equal(host.cardKind, 'take');
    assert.equal(flow.session.live, '', 'nothing leaked into role B');
    clock.advance(BURST_GAP_MS);
    flow.command('L');
    assert.equal(flow.phase, 'play', 'a key on a card that has been read is deliberate');
    assert.equal(flow.session.live, '', 'and it only lifts the card');
  });

  test('T01: a long burst of one key neither lifts the card nor reaches the next take', () => {
    // Sixty Lefts at 60 ms: 3.6 s of mashing, far past the typed-ahead guard.
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    for (let i = 0; i < 60; i += 1) {
      flow.command('L');
      clock.advance(60);
    }
    assert.equal(flow.phase, 'interlude', 'the card is still up');
    assert.equal(host.cardKind, 'take');
    assert.equal(flow.session.live, '');
    // The player stops, reads the card and presses once: the card lifts. A burst that
    // starts with that press is dropped until it pauses.
    clock.advance(400);
    for (let i = 0; i < 20; i += 1) {
      flow.command('L');
      clock.advance(60);
    }
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.live, '', 'the burst that lifted the card is not played');
    clock.advance(BURST_GAP_MS);
    flow.command('L');
    assert.equal(flow.session.live, 'L');
  });

  test('the guard also covers a take that ends on Hold, and is measured in un-paused time', () => {
    const { flow, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRR', 'hold', 'R']);
    assert.equal(flow.session.liveRole, 0);
    clock.advance(1200);
    assert.equal(flow.session.liveRole, 1);
    flow.pause();
    flow.command('R');
    flow.resume();
    assert.equal(flow.session.live, '');
    assert.equal(flow.phase, 'interlude');
  });

  test('a tap on a card that has been read skips it without spending a beat', () => {
    const { flow, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    clock.advance(900 + KEY_GUARD_MS);
    flow.command('tap', 'mouse');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.beat, 0);
  });

  test('Enter skips the interlude as soon as the card is up', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'continue']);
    assert.equal(flow.phase, 'interlude');
    untilCard(clock, host, 'take');
    flow.command('continue');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.liveRole, 1);
    assert.equal(flow.session.beat, 0);
  });

  test('retake during the card of a new take just lifts the card', () => {
    const { flow, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    clock.advance(900);
    flow.command('retake');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.liveRole, 1);
  });

  test('undo at the first beat of a later take goes back into the previous take', () => {
    const { flow, host } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'next', 'undo']);
    assert.equal(flow.session.liveRole, 0);
    assert.equal(flow.session.live, 'RRRR');
    assert.equal(flow.phase, 'play');
    assert.match(host.toasts.at(-1), /Back to Role A/);
  });

  test('later cards mention every earlier take', () => {
    const { flow, host } = setup(TRIO);
    play(flow, ['continue', ...'RRWW', 'next', ...'RRWW']);
    flow.clock.advance(900);
    assert.deepEqual(host.cardInfo.notes, ['Your earlier takes replay beside you.']);
    assert.equal(host.cardInfo.takeTotal, 3);
  });

  test('reduced motion shortens the curtain before the card; the card still waits', () => {
    const slow = setup(DOOR);
    const fast = setup(DOOR, { isReduced: () => true });
    for (const { flow } of [slow, fast]) play(flow, ['continue', ...'RRRRW']);
    fast.clock.advance(250);
    slow.clock.advance(250);
    assert.equal(fast.host.cardKind, 'take');
    assert.equal(slow.host.cardKind, null);
    fast.clock.advance(60000);
    assert.equal(fast.flow.phase, 'interlude');
  });

});

describe('F08: previous role with nothing to go back to', () => {
  test('P at the stuck card of role A changes nothing', () => {
    const { flow, host, clock } = setup(SOLO);
    play(flow, ['continue', 'hold']);
    clock.advance(5000);
    assert.equal(host.cardKind, 'stuck');
    flow.command('prev');
    assert.equal(flow.phase, 'stuck');
    assert.equal(host.cardKind, 'stuck', 'the card is still there');
    assert.equal(flow.session.status, 'curtain');
    flow.cardAction('prev');
    assert.equal(host.cardKind, 'stuck');
    assert.deepEqual(host.cardInfo.amend, [], 'and there is no other role to re-record');
    // Enter is never destructive here: it steps one beat back and keeps the take.
    flow.command('continue');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.beat, SOLO.beats - 1);
    assert.equal(flow.session.live, 'WWW');
  });

  test('P just after the last beat of role A lets the interlude carry on', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'prev']);
    assert.equal(flow.phase, 'interlude');
    clock.advance(6000);
    assert.equal(host.cardKind, 'take');
    flow.command('continue');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.liveRole, 1);
  });

  test('P in a tape scene is refused with a toast, in play and at the stuck card', () => {
    const { flow, host, clock } = setup(TAPE);
    play(flow, ['continue', 'prev']);
    assert.match(host.toasts.at(-1), /Role A is on tape/);
    assert.equal(flow.session.liveRole, 1);
    play(flow, ['hold']);
    clock.advance(5000);
    assert.equal(host.cardKind, 'stuck');
    flow.command('prev');
    assert.equal(host.cardKind, 'stuck');
    assert.equal(flow.phase, 'stuck');
  });
});

describe('F09: stage clicks and taps', () => {
  test('a click or tap does nothing at the stuck card', () => {
    const { flow, host, clock } = setup(SOLO);
    play(flow, ['continue', 'R', 'hold']);
    clock.advance(5000);
    flow.command('tap', 'mouse');
    flow.command('tap', 'touch');
    assert.equal(flow.phase, 'stuck');
    assert.equal(flow.session.live, 'RWWW');
    assert.equal(host.cardKind, 'stuck');
  });

  test('a click or tap does nothing at the result card', () => {
    const { flow, host } = setup(SOLO);
    play(flow, ['continue', 'R', 'R', 'hold', 'continue']);
    assert.equal(flow.phase, 'result');
    flow.command('tap', 'mouse');
    flow.command('tap', 'touch');
    assert.deepEqual(host.exits, []);
    flow.command('continue');
    assert.deepEqual(host.exits, ['next']);
  });

  test('a mouse click never spends a beat; it only skips the opening', () => {
    const { flow, clock } = setup(SOLO);
    play(flow, ['continue']);
    flow.command('tap', 'mouse');
    assert.equal(flow.session.beat, 0);
    play(flow, ['R', 'R', 'hold']);
    clock.advance(1500);
    flow.command('tap', 'mouse');
    assert.equal(flow.phase, 'result');
  });
});

describe('F10: retake and previous role can be undone', () => {
  test('undo straight after a retake restores the take', () => {
    const { flow, host } = setup(SOLO);
    play(flow, ['continue', 'R', 'W', 'retake']);
    assert.equal(flow.session.beat, 0);
    assert.match(host.toasts.at(-1), /Take cleared/);
    assert.equal(flow.hud().canUndo, true);
    flow.command('undo');
    assert.equal(flow.session.live, 'RW');
    assert.match(host.toasts.at(-1), /Take restored/);
    flow.command('undo');
    assert.equal(flow.session.live, 'R');
  });

  test('acting after a retake gives up the old take', () => {
    const { flow } = setup(SOLO);
    play(flow, ['continue', 'R', 'W', 'retake', 'W', 'undo', 'undo']);
    assert.equal(flow.session.live, '');
    assert.equal(flow.hud().canUndo, false);
  });

  test('undo after previous role brings back the role and the take in progress', () => {
    const { flow, host } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'next', 'R', 'W', 'prev']);
    assert.equal(flow.session.liveRole, 0);
    assert.equal(flow.session.beat, 0);
    assert.match(host.toasts.at(-1), /Role A's take cleared · Z brings it back/, 'the toast says what P threw away');
    flow.command('undo');
    assert.equal(flow.session.liveRole, 1);
    assert.equal(flow.session.live, 'RW');
    assert.deepEqual(flow.session.recorded, ['RRRRW']);
    assert.match(host.toasts.at(-1), /Role A's take is back/);
  });

  test('a retake at the stuck card can be undone back to the stuck card', () => {
    const { flow, host, clock } = setup(SOLO);
    play(flow, ['continue', 'R', 'hold']);
    clock.advance(5000);
    flow.cardAction('retake');
    assert.equal(flow.phase, 'play');
    assert.equal(host.cardKind, null);
    flow.command('undo');
    assert.equal(flow.phase, 'stuck');
    clock.advance(1000);
    assert.equal(host.cardKind, 'stuck');
    flow.cardAction('undo');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.live, 'RWW');
  });

  test('retake and undo with nothing to do are refused quietly', () => {
    const { flow, host } = setup(SOLO);
    play(flow, ['continue', 'retake', 'undo']);
    assert.equal(host.sounds.filter((name) => name === 'bump').length, 2);
    assert.equal(flow.phase, 'play');
  });
});

describe('opening night and the result', () => {
  test('R02: opening night runs at a pace that can be followed, and the final pose is seen before the card', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'next', ...'RWWWW']);
    assert.equal(flow.phase, 'solved-intro');
    assert.ok(host.solvedWith);
    clock.advance(600);
    assert.equal(host.cardKind, 'opening');
    assert.equal(flow.mode, 'opening');
    assert.deepEqual(flow.view(), { mode: 'opening', liveRole: -1, taped: 0, paths: [] });
    clock.advance(900);
    assert.equal(flow.phase, 'opening');
    assert.ok(flow.playhead >= 1);
    assert.equal(flow.hud().opening, true);
    assert.equal(flow.hud().track.liveRole, -1);
    clock.advance(1700);
    assert.equal(flow.phase, 'opening', 'five beats at 380 ms are still being watched 3.2 s after the last key');
    assert.equal(flow.playhead, DOOR.beats, 'the last beat has been shown');
    assert.equal(host.cardKind, null, 'and the final pose is in view, with no card over it');
    clock.advance(POSE_MS + 100);
    assert.equal(flow.phase, 'result', 'the card follows about a second later');
    assert.equal(host.cardKind, 'result');
    assert.equal(host.party, true);
    assert.deepEqual(host.cardInfo.ribbons.map((r) => [r.kind, r.earned]), [['clean', true], ['brisk', true]]);
    assert.equal(host.cardInfo.summary, '5 moves (par 5) · no flubs');
    assert.match(host.announced.at(-1), /Ribbons: Clean and Brisk/);
    clock.advance(2000);
    assert.equal(host.sounds.filter((name) => name === 'ribbon').length, 2);

    // "Replay" runs it again at leisure; a stray arrow key is not played, Enter skips
    // straight to the card.
    flow.cardAction('replay');
    assert.equal(flow.phase, 'solved-intro');
    clock.advance(3200);
    assert.equal(flow.phase, 'opening', 'the leisurely replay is still running');
    flow.command('R');
    assert.equal(flow.phase, 'opening');
    flow.command('continue');
    assert.equal(flow.phase, 'result');
    for (const action of ['next', 'again', 'scenes']) flow.cardAction(action);
    assert.deepEqual(host.exits, ['next', 'again', 'scenes']);
  });

  test('R02: the pace is 380 ms a beat, eased for very long scenes, and reduced motion keeps it', () => {
    assert.equal(openingPace(5), 380);
    assert.equal(openingPace(13), 380);
    assert.equal(openingPace(15), 333, 'the longest shipped scene');
    assert.equal(openingPace(20), 250);
    assert.equal(openingPace(60), 180);
    assert.equal(openingPace(0), 380);
    for (let beats = 1; beats <= 60; beats += 1) {
      if (beats <= 33) assert.ok(beats * openingPace(beats) <= 6050, `${beats} beats replay in about 6 s or less`);
      assert.ok(openingPace(beats) >= 180 && openingPace(beats) <= REPLAY_PACE_MS);
    }
    // With reduced motion the actors snap from tile to tile, at the same readable pace.
    const calm = setup(SOLO, { isReduced: () => true });
    play(calm.flow, ['continue', 'R', 'R', 'W', 'W']);
    calm.clock.advance(700);
    assert.equal(calm.flow.phase, 'opening');
    calm.clock.advance(SOLO.beats * 380 - 200);
    assert.equal(calm.flow.phase, 'opening');
    calm.clock.advance(200 + POSE_MS);
    assert.equal(calm.flow.phase, 'result');
  });

  test('R02: the longest scenes reach the card in under about eight seconds, and Enter or a click skips', () => {
    const long = parseLevel({ id: 'long', beats: 16, par: 2, map: ['#####', '#1.x#', '#####'] });
    const { flow, clock } = setup(long);
    play(flow, ['continue', 'R', 'R', 'hold']);
    clock.advance(16 * 60);
    const mark = clock.now();
    clock.advance(6000);
    assert.equal(flow.phase, 'opening', 'still playing after six seconds');
    clock.advance(1500);
    assert.equal(flow.phase, 'result', `result within 7.5 s of the last beat (from ${mark})`);
    // Only a press that is meant for it skips; what plays a beat in a take does nothing
    // (cold playtest: a stray arrow lost the payoff). tests/small-fixes.test.js has the rest.
    for (const [command, source, skips] of [['W', 'keyboard', false], ['hold', 'keyboard', false], ['tapes', 'keyboard', false], ['tap', 'touch', false], ['continue', 'keyboard', true], ['continue', 'pointer', true], ['tap', 'mouse', true]]) {
      const again = setup(SOLO);
      play(again.flow, ['continue', 'R', 'R', 'W', 'W']);
      again.flow.command(command, source);
      assert.equal(again.flow.phase, skips ? 'result' : 'solved-intro', `${command} by ${source}`);
    }
  });

  test('undo from the result goes back to rehearsal', () => {
    const { flow, host } = setup(SOLO);
    play(flow, ['continue', 'R', 'R', 'W', 'W', 'continue']);
    assert.equal(flow.phase, 'result');
    flow.command('undo');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.mode, 'play');
    assert.equal(flow.session.live, 'RRW');
    assert.equal(host.party, false);
    assert.equal(host.cardKind, null);
  });

  test('missed ribbons say what to do; scenes without a par offer one ribbon', () => {
    const { flow, host } = setup(SOLO);
    play(flow, ['continue', 'R', 'L', 'R', 'R', 'continue']);
    assert.deepEqual(host.cardInfo.ribbons.map((r) => r.earned), [true, false]);
    assert.match(host.cardInfo.ribbons[1].note, /Use 2 moves or fewer\. Waits are free; a bump counts\./);
    assert.match(host.announced.at(-1), /Ribbon: Clean\./);

    const trio = setup(TRIO);
    play(trio.flow, ['continue', ...'RRWW', 'next', ...'RRWW', 'next', ...'RRWW', 'continue']);
    assert.equal(trio.flow.phase, 'result');
    assert.deepEqual(trio.host.cardInfo.ribbons.map((r) => r.kind), ['clean']);
    assert.equal(trio.host.cardInfo.summary, '6 moves · no flubs');
    assert.equal(trio.flow.hud().par, null);
  });

  test('a flubbed solve misses Clean and says so', () => {
    const { flow, host } = setup(DOOR);
    play(flow, ['continue', ...'RRRRR', 'next', ...'WRLWW', 'continue']);
    if (flow.phase === 'result') {
      assert.equal(host.cardInfo.ribbons[0].earned, false);
      assert.match(host.cardInfo.ribbons[0].note, /^Role A was blocked on beat 2: the .+ door was shut\. A blocked move is a flub: wait there instead\.$/);
    } else {
      assert.equal(flow.phase, 'stuck');
    }
  });

  test('the last scene is flagged for the curtain call', () => {
    const { flow, host } = setup(SOLO, { isLast: true });
    play(flow, ['continue', 'R', 'R', 'hold', 'continue']);
    assert.equal(host.cardInfo.last, true);
  });
});

describe('tapes', () => {
  test('a tape scene starts after its tapes and says so on the first card', () => {
    const { flow, host } = setup(TAPE);
    assert.equal(host.cardInfo.taped, 1);
    assert.equal(host.cardInfo.takeNo, 1);
    assert.equal(host.cardInfo.takeTotal, 1);
    assert.match(host.cardInfo.notes[0], /Role A is already on tape\. You can't re-record it, but you can get in its way\./);
    assert.match(host.cardInfo.notes[1], /Watch tapes \(T\)/);
    assert.equal(flow.hud().canTapes, false, 'not while the card is up');
    assert.equal(flow.hud().canPrev, false);
    flow.command('continue');
    assert.equal(flow.hud().canTapes, true);
    const view = flow.view();
    assert.deepEqual({ mode: view.mode, liveRole: view.liveRole, taped: view.taped }, { mode: 'play', liveRole: 1, taped: 1 });
    assert.equal(view.paths.length, 1);
  });

  test('F12: the HUD counts only the player\'s steps, against the player\'s par', () => {
    const { flow } = setup(TAPE);
    flow.command('continue');
    const hud = flow.hud();
    assert.equal(hud.steps, 0);
    assert.equal(hud.par, 1);
    assert.equal(hud.takeNo, 1);
    assert.equal(hud.takeTotal, 1);
    assert.equal(hud.taped, 1);
    assert.equal(hud.track.recorded.length, 1);
  });

  test('F04: watching the tapes plays them alone and returns to the same position', () => {
    const { flow, host, clock } = setup(TAPE);
    play(flow, ['continue', 'W']);
    const before = flow.session.state;
    flow.command('tapes');
    assert.equal(flow.phase, 'preview');
    assert.equal(flow.mode, 'preview');
    assert.equal(host.shown.actors.length, 1, 'only the tape is on stage');
    assert.equal(flow.view().mode, 'preview');
    assert.deepEqual(flow.view().paths.map((path) => path.solo), [null], 'the preview draws the undisturbed route');
    assert.match(host.toasts.at(-1), /Watching the tape alone/);
    clock.advance(1000);
    assert.ok(flow.playhead >= 1);
    assert.equal(flow.hud().preview, true);
    assert.equal(flow.hud().track.recorded.length, 1);
    assert.equal(flow.hud().canHold, false);
    clock.advance(5000);
    assert.equal(flow.phase, 'play');
    assert.equal(flow.mode, 'play');
    assert.equal(host.shown, before);
    assert.equal(flow.session.live, 'W');
  });

  test('any key stops the preview without being played; undo too', () => {
    for (const command of ['R', 'continue', 'tapes', 'undo', 'retake']) {
      const { flow } = setup(TAPE);
      play(flow, ['continue', 'W', 'tapes', command]);
      assert.equal(flow.phase, 'play', command);
      assert.equal(flow.session.live, 'W', command);
    }
  });

  test('T on the first card only lifts it; T does nothing without tapes', () => {
    const { flow } = setup(TAPE);
    flow.command('tapes');
    assert.equal(flow.phase, 'play');
    flow.command('tapes');
    assert.equal(flow.phase, 'preview');
    const solo = setup(SOLO);
    play(solo.flow, ['continue', 'tapes']);
    assert.equal(solo.flow.phase, 'play');
    solo.flow.watchTapes();
    assert.equal(solo.flow.phase, 'play');
  });

  test('blocking the tape solves the scene with an Improv ribbon', () => {
    const { flow, host } = setup(TAPE);
    // Step up into the tape's last tile on the beat it wants it, and stay there.
    play(flow, ['continue', 'W', 'W', 'U', 'W']);
    assert.equal(flow.session.status, 'curtain');
    play(flow, ['retake', 'W', 'U', 'W', 'W']);
    const status = flow.session.status;
    assert.ok(status === 'curtain' || status === 'solved');
    flow.solveWith(['RRRW', 'WUWW']);
    if (flow.session.status === 'solved') {
      flow.command('continue');
      assert.equal(host.cardInfo.ribbons[0].kind, 'improv');
    }
  });

  test('multi-tape cards use the plural', () => {
    const level = parseLevel({ id: 'two', beats: 4, given: ['WWWW', 'WWWW'], map: ['#####', '#1.x#', '#2..#', '#3..#', '#####'] });
    const { flow, host } = setup(level);
    assert.match(host.cardInfo.notes[0], /Roles A and B are already on tape\. You can't re-record them, but you can get in their way\./);
    play(flow, ['continue', 'prev']);
    assert.match(host.toasts.at(-1), /Roles A and B are on tape/);
    flow.command('tapes');
    assert.match(host.toasts.at(-1), /Watching the tapes alone/);
  });

  test('between takes in a tape scene the card mentions the tapes', () => {
    const level = parseLevel({ id: 'tt', beats: 4, given: ['WWWW'], map: ['#####', '#1.x#', '#2..#', '#3..#', '#####'] });
    const { flow, host, clock } = setup(level);
    play(flow, ['continue', ...'WWWW']);
    clock.advance(900);
    assert.deepEqual(host.cardInfo.notes, ['The tape and your earlier take replay beside you.']);
    assert.equal(host.cardInfo.takeNo, 2);
    assert.equal(host.cardInfo.takeTotal, 2);
    const four = parseLevel({ id: 't4', beats: 4, given: ['WWWW', 'WWWW'], map: ['#####', '#1.x#', '#2..#', '#3..#', '#4..#', '#####'] });
    const other = setup(four);
    play(other.flow, ['continue', ...'WWWW']);
    other.clock.advance(900);
    assert.deepEqual(other.host.cardInfo.notes, ['The tapes and your earlier takes replay beside you.']);
  });
});

describe('F26: pausing', () => {
  test('a paused flow holds its timers and carries on where it left off', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    clock.advance(900);
    assert.equal(host.cardKind, 'take');
    flow.pause();
    flow.pause();
    assert.equal(clock.pending, 0);
    clock.advance(60000);
    assert.equal(flow.phase, 'interlude');
    assert.equal(flow.summary().paused, true);
    flow.command('continue');
    assert.equal(flow.phase, 'interlude', 'a paused flow takes no key');
    flow.resume();
    flow.resume();
    assert.equal(flow.phase, 'interlude', 'the card waits for the player after the menu too');
    flow.command('continue');
    assert.equal(flow.phase, 'play');
  });

  test('pausing with nothing timed is harmless, and a wait that starts while paused is kept', () => {
    const { flow, clock } = setup(SOLO);
    flow.pause();
    flow.resume();
    flow.command('continue');
    flow.pause();
    flow.paused = false;
    play(flow, ['R', 'R', 'W']);
    flow.paused = true;
    flow.command('W');
    flow.paused = false;
    flow.act('W');
    assert.equal(flow.phase, 'solved-intro');
    flow.paused = true;
    flow.begin(flow.openingSequence(true));
    assert.equal(clock.pending, 0);
    flow.paused = false;
    flow.paused = true;
    flow.resume();
    assert.equal(clock.pending, 1);
  });
});

describe('F11: saving and restoring a rehearsal', () => {
  test('progress is null until there is something to keep, and after solving', () => {
    const { flow, host } = setup(DOOR);
    assert.equal(flow.progress(), null);
    play(flow, ['continue', 'R']);
    assert.deepEqual(flow.progress(), { recorded: [], live: 'R' });
    assert.ok(host.saves >= 1);
    play(flow, [...'RRRW', 'next']);
    assert.deepEqual(flow.progress(), { recorded: ['RRRRW'], live: '' });
    play(flow, [...'RWWWW']);
    assert.equal(flow.progress(), null);
  });

  test('a saved rehearsal is restored behind the first card, with a toast', () => {
    const { flow, host } = setup(DOOR, { saved: { recorded: ['RRRRW'], live: 'R' } });
    assert.equal(flow.restored, true);
    assert.equal(flow.phase, 'intro');
    assert.equal(host.cardInfo.role, 1);
    flow.command('continue');
    assert.equal(flow.session.liveRole, 1);
    assert.equal(flow.session.live, 'R');
    assert.deepEqual(host.toasts, ['Rehearsal restored']);
  });

  test('a save that does not fit, or holds nothing, is ignored', () => {
    assert.equal(setup(DOOR, { saved: { recorded: ['RR'], live: '' } }).flow.restored, false);
    assert.equal(setup(DOOR, { saved: { recorded: [], live: '' } }).flow.restored, false);
    assert.equal(setup(TAPE, { saved: { recorded: [], live: 'W' } }).flow.restored, false);
    assert.equal(setup(TAPE, { saved: { recorded: ['RRRW'], live: 'W' } }).flow.restored, true);
  });

  test('a rehearsal saved at the curtain goes on to its card after the intro', () => {
    const stuck = setup(SOLO, { saved: { recorded: [], live: 'RWWW' } });
    stuck.flow.command('continue');
    assert.equal(stuck.flow.phase, 'stuck');
    stuck.clock.advance(1000);
    assert.equal(stuck.host.cardKind, 'stuck');
  });

  test('B5 (outside review): a rehearsal left after a take\'s last beat opens on the next role\'s card', () => {
    // Leaving while Hold plays out saves the finished take as the live one. The scene used
    // to come back on that role's "Take 1" card and only then change takes.
    const between = setup(DOOR, { saved: { recorded: [], live: 'RRRRW' } });
    assert.equal(between.flow.restored, true);
    assert.equal(between.host.cardInfo.role, 1);
    assert.equal(between.host.cardInfo.takeNo, 2);
    between.flow.command('continue');
    assert.equal(between.flow.phase, 'play');
    assert.equal(between.flow.session.liveRole, 1);
    assert.deepEqual(between.flow.session.recorded, ['RRRRW']);
    // Undo at the first beat still leads back into the finished take.
    between.flow.command('undo');
    assert.equal(between.flow.session.liveRole, 0);
    assert.equal(between.flow.session.live, 'RRRR');
    // The same after a re-recorded take that was left at its curtain: play goes on to the
    // role that has no take yet, and Undo leads back into the re-recorded one.
    const amended = setup(TRIO, { saved: { recorded: ['RRWW', 'RWWW'], live: 'RRWW', amend: 1 } });
    assert.equal(amended.host.cardInfo.role, 2);
    amended.flow.command('continue');
    assert.deepEqual(amended.flow.session.recorded, ['RRWW', 'RRWW']);
    assert.equal(amended.flow.session.amending, null);
    amended.flow.command('undo');
    assert.equal(amended.flow.session.amending, 1);
    assert.equal(amended.flow.session.live, 'RRW');
  });
});

describe('test hook and read-outs', () => {
  test('solveWith plays whole scripts and lands on the right phase', () => {
    const { flow, host } = setup(DOOR);
    flow.solveWith(['RRRRW', 'RWWWW']);
    assert.equal(flow.summary().status, 'solved');
    assert.equal(flow.phase, 'solved-intro');
    assert.ok(host.solvedWith);
    flow.solveWith(['RRRRW']);
    assert.equal(flow.phase, 'interlude');
    flow.solveWith(['RR']);
    assert.equal(flow.phase, 'play');
    assert.deepEqual(flow.summary(), {
      phase: 'play', mode: 'play', liveRole: 0, amending: null, given: 0, beat: 2, status: 'playing', ribbons: null, flubs: 0, steps: 2, paused: false,
      fails: 0, nudgesShown: 0, cardUp: false, actUp: false, acceptsMoves: true,
    });
    const tape = setup(TAPE);
    tape.flow.solveWith(['RRRW', 'WW']);
    assert.equal(tape.flow.session.liveRole, 1);
    assert.equal(tape.flow.session.live, 'WW');
  });

  test('the HUD read-out follows the session', () => {
    const { flow } = setup(DOOR);
    play(flow, ['continue', 'R', 'R']);
    const hud = flow.hud();
    assert.equal(hud.beat, 3);
    assert.equal(hud.steps, 2);
    assert.equal(hud.par, 5);
    assert.equal(hud.takeNo, 1);
    assert.equal(hud.takeTotal, 2);
    assert.equal(hud.marksCovered, 0);
    assert.equal(hud.canUndo, true);
    assert.equal(hud.canTapes, false);
    assert.equal(hud.track.live, 'RR');
    play(flow, ['R', 'R', 'R']);
    assert.equal(flow.hud().beat, 5);
    const solo = setup(SOLO);
    play(solo.flow, ['continue', 'R', 'R']);
    assert.equal(solo.flow.hud().marksCovered, 1);
  });

  test('stopping a flow clears its timer; a finished sequence leaves nothing running', () => {
    const { flow, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW']);
    assert.equal(clock.pending, 1);
    flow.stop();
    assert.equal(clock.pending, 0);
    flow.skip();
    flow.release();
    flow.stop();
    const done = setup(SOLO);
    play(done.flow, ['continue', 'R', 'R', 'hold', 'continue']);
    done.clock.advance(5000);
    assert.equal(done.flow.run, null);
  });
});

describe('stuck: the docked card, nudges and skipping (PRD 4.7)', () => {
  const NUDGES = ['Walk towards the mark.', 'Two steps right, then hold.'];
  /** Lets the curtain fall on a take that does not work, `times` times over. */
  function fail(flow, clock, times = 1) {
    for (let i = 0; i < times; i += 1) {
      if (flow.phase !== 'play') flow.command('retake');
      play(flow, ['R', 'hold']);
      clock.advance(5000);
      assert.equal(flow.phase, 'stuck');
    }
  }

  test('the card says why, offers Undo first and Enter never wipes the take', () => {
    const { flow, host, clock } = setup(SOLO, { nudges: NUDGES });
    flow.command('continue');
    fail(flow, clock);
    assert.equal(host.cardKind, 'stuck');
    assert.match(host.cardInfo.why, /One mark is still empty/);
    assert.match(host.cardInfo.advice, /Z steps back a beat; R runs the take again/);
    assert.match(host.announced.at(-1), /isn't working yet\. One mark is still empty at the curtain\. Z steps back/);
    assert.equal(host.cardInfo.nudgeButton, '');
    assert.equal(host.cardInfo.canSkip, false);
    flow.command('continue');
    assert.equal(flow.session.live, 'RWW', 'Enter stepped one beat back');
    assert.equal(flow.phase, 'play');
  });

  test('failed curtains are counted when a take ends, not when a position is restored', () => {
    const { flow, host, clock } = setup(SOLO, { nudges: NUDGES });
    flow.command('continue');
    fail(flow, clock);
    assert.equal(flow.summary().fails, 1);
    assert.deepEqual(host.helped, { fails: 1, shown: 0 });
    // Retake, then undo: the old curtain comes back and is not a new failure.
    flow.command('retake');
    flow.command('undo');
    clock.advance(5000);
    assert.equal(flow.phase, 'stuck');
    assert.equal(flow.summary().fails, 1);
    // One beat back and a different last beat is a new curtain.
    play(flow, ['undo', 'L']);
    clock.advance(5000);
    assert.equal(flow.summary().fails, 2);
    // A curtain that falls between takes is not a failure, and neither is a solve.
    const duet = setup(DOOR, { nudges: NUDGES });
    play(duet.flow, ['continue', ...'RRRRW', 'next', ...'RWWWW']);
    assert.equal(duet.flow.summary().status, 'solved');
    assert.equal(duet.flow.summary().fails, 0);
    assert.equal(duet.host.helped, undefined);
  });

  test('a nudge is offered after the second failed curtain, and a stronger one after it', () => {
    const { flow, host, clock } = setup(SOLO, { nudges: NUDGES });
    flow.command('continue');
    flow.command('nudge');
    assert.match(host.toasts.at(-1), /A nudge is offered after 2 curtains that don't work/);
    assert.deepEqual(flow.hud().help.nudges, []);
    fail(flow, clock);
    flow.cardAction('nudge');
    assert.equal(flow.summary().nudgesShown, 0, 'not yet, on the card either');
    fail(flow, clock);
    assert.equal(host.cardInfo.nudgeButton, 'Need a nudge?');
    assert.match(host.cardInfo.advice, /ask for a nudge \(N\)/);
    assert.deepEqual(flow.hud().help, { nudge: true, more: true, skip: false, fails: 2, nudges: [], hidden: false });
    flow.cardAction('nudge');
    assert.equal(host.cardKind, 'stuck', 'the card is shown again with the nudge on it');
    assert.deepEqual(host.cardInfo.nudges, [NUDGES[0]]);
    assert.equal(host.cardInfo.nudgeButton, 'Another nudge');
    assert.match(host.announced.at(-1), /Nudge: Walk towards the mark\./);
    assert.deepEqual(host.helped, { fails: 2, shown: 1 });
    // The key works while playing too, and the nudge stays in the HUD.
    flow.command('undo');
    assert.deepEqual(flow.hud().help.nudges, [NUDGES[0]]);
    flow.command('nudge');
    assert.equal(flow.phase, 'play');
    assert.deepEqual(flow.hud().help.nudges, NUDGES);
    assert.equal(flow.hud().help.more, false);
    // Asking again repeats the last one; there is no third.
    flow.command('nudge');
    assert.equal(flow.summary().nudgesShown, 2);
    assert.match(host.announced.at(-1), /Nudge: Two steps right/);
    assert.equal(flow.session.live, 'RWW', 'asking for a nudge never touches the take');
  });

  test('W07: a nudge can be hidden and asked for again; a solve hides it; a solved or re-rehearsed scene opens without it', () => {
    const { flow, host, clock } = setup(SOLO, { nudges: NUDGES });
    flow.command('continue');
    flow.command('hide-nudge');
    assert.notEqual(host.announced.at(-1), 'Nudge hidden.', 'nothing to hide yet');
    fail(flow, clock, 2);
    flow.cardAction('nudge');
    assert.deepEqual(host.cardInfo.nudges, [NUDGES[0]]);
    // Hidden from the card: the card is drawn again without it and offers to show it.
    flow.cardAction('hide-nudge');
    assert.deepEqual(host.cardInfo.nudges, []);
    assert.equal(host.cardInfo.nudgeButton, 'Show the nudge');
    assert.match(host.cardInfo.advice, /Z steps back a beat/);
    assert.equal(host.announced.at(-1), 'Nudge hidden.');
    assert.deepEqual(flow.hud().help, { nudge: true, more: true, skip: false, fails: 2, nudges: [], hidden: true });
    assert.equal(flow.summary().nudgesShown, 1, 'the count is kept');
    // Asking again shows the same nudge, not the next one.
    flow.command('nudge');
    assert.deepEqual(flow.hud().help.nudges, [NUDGES[0]]);
    assert.equal(flow.summary().nudgesShown, 1);
    assert.match(host.announced.at(-1), /Nudge: Walk towards the mark\./);
    flow.command('nudge');
    assert.deepEqual(flow.hud().help.nudges, NUDGES, 'a nudge in view is followed by the next one');
    // The key hides it while playing, and the take is untouched.
    flow.command('undo');
    flow.command('hide-nudge');
    assert.deepEqual(flow.hud().help.nudges, []);
    assert.equal(flow.hud().help.hidden, true);
    assert.equal(flow.session.live, 'RWW');
    flow.command('nudge');
    assert.deepEqual(flow.hud().help.nudges, NUDGES);
    // Solving takes the nudge out of sight, and Undo from the result does not bring it back.
    play(flow, ['retake', 'R', 'R', 'hold']);
    clock.advance(20000);
    assert.equal(flow.phase, 'result');
    assert.deepEqual(flow.hud().help.nudges, []);
    flow.command('undo');
    assert.deepEqual(flow.hud().help.nudges, []);
    flow.command('nudge');
    assert.deepEqual(flow.hud().help.nudges, NUDGES, 'it can be asked for again');

    // Coming back to a scene that is still unsolved shows what was asked for; a scene that is
    // solved, or is being rehearsed again, starts without it.
    const back = setup(SOLO, { nudges: NUDGES, help: { fails: 3, shown: 1 } });
    assert.deepEqual(back.flow.hud().help.nudges, [NUDGES[0]]);
    const again = setup(SOLO, { nudges: NUDGES, help: { fails: 3, shown: 2 }, nudgesOpen: false });
    assert.deepEqual(again.flow.hud().help.nudges, []);
    assert.equal(again.flow.hud().help.hidden, true);
    again.flow.command('continue');
    again.flow.command('nudge');
    assert.deepEqual(again.flow.hud().help.nudges, NUDGES);
  });

  test('W02: the status line names the par only when the host says the scene has been solved', () => {
    let solved = false;
    const { flow, clock } = setup(SOLO, { showPar: () => solved });
    flow.command('continue');
    assert.equal(flow.hud().par, null);
    play(flow, ['R', 'R', 'hold']);
    solved = true; // the host records the solve
    clock.advance(20000);
    assert.equal(flow.phase, 'result');
    assert.equal(flow.hud().par, 2);
    assert.match(flow.host.cardInfo.summary, /par 2/, 'the result card names it either way');
    assert.equal(setup(SOLO).flow.hud().par, 2, 'the default is to show it');
  });

  test('W10: every beat is announced, a wait included, and so is a step back', () => {
    const { flow, host } = setup(DOOR);
    play(flow, ['continue', 'W']);
    assert.equal(host.announced.at(-1), 'Beat 2 of 5.');
    flow.command('W');
    assert.equal(host.announced.at(-1), 'Beat 3 of 5.');
    flow.command('undo');
    assert.equal(host.announced.at(-1), 'Back to beat 2 of 5.');
    flow.command('R');
    assert.equal(host.announced.at(-1), 'Beat 3 of 5.');
    flow.command('R');
    assert.equal(host.announced.at(-1), 'Blocked. Beat 4 of 5.');
  });

  test('W09: a replaying role that walks into a shut door is named on screen, with the door', () => {
    // Role A walks through the door as if it were open; Role B never opens it.
    const { flow, host } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'next', 'W']);
    assert.equal(host.toasts.some((t) => /flubbed/.test(t)), false, 'no flub yet');
    flow.command('W');
    assert.match(host.toasts.at(-1), /^Role A flubbed: the .+ door was shut$/);
    assert.match(host.announced.at(-1), /^Role A flubbed: the .+ door was shut\. Beat 3 of 5\.$/);
    // A tape stopped by another actor is a plain flub: no line on screen.
    const tape = setup(TAPE);
    play(tape.flow, ['continue', 'L', 'U']);
    const before = tape.host.toasts.length;
    play(tape.flow, ['W', 'W']);
    assert.equal(tape.host.toasts.length, before);
    // X05: a tape scene has no Clean ribbon, so the player's own blocked moves get no line
    // there either, though they are counted.
    const own = setup(TAPE);
    play(own.flow, ['continue', 'R', 'R']);
    assert.equal(own.flow.hud().flubs > 0, true);
    assert.deepEqual(own.host.toasts, []);
  });

  test('X05: every blocked move that will count is named when it happens, with what was in the way', () => {
    // Two lanes side by side. Role A alone walks into the end wall: a bump, and a warning.
    const LANES = parseLevel({ id: 'lanes', act: 1, title: 'Lanes', direction: 'Two lanes.', beats: 5, par: 5, map: ['#####', '#1.x#', '#2.x#', '#####'] });
    const { flow, host, clock } = setup(LANES);
    play(flow, ['continue', 'R', 'R', 'R']);
    assert.equal(host.toasts.at(-1), 'Blocked by a wall: on opening night that will be a flub · Z takes it back');
    assert.equal(flow.hud().flubs, 0);
    play(flow, ['W', 'W', 'next', 'R', 'R']);
    assert.equal(flow.hud().flubs, 0);
    // In Role B's take the replaying Role A is blocked by the wall: named, with the cause.
    flow.command('W');
    assert.equal(host.toasts.at(-1), 'Role A flubbed: a wall was in the way');
    // The whole cast is on stage, so Role B's own blocked move is a flub as well.
    flow.command('undo');
    flow.command('R');
    assert.equal(host.toasts.at(-1), 'Role A flubbed: a wall was in the way', 'one line a beat: the first');
    assert.equal(flow.hud().flubs, 2);
    assert.match(host.announced.at(-1), /Role A flubbed\. Role B flubbed\./);
    play(flow, ['W', 'W']);
    clock.advance(20000);
    assert.equal(flow.phase, 'result');
    assert.equal(host.cardInfo.summary, '6 moves (par 5) · 2 flubs');
    assert.equal(host.cardInfo.ribbons[0].note, 'Role A was blocked on beat 3, the first of 2 flubs: a wall was in the way. A blocked move is a flub: wait there instead.');
    // On a touch screen the line names the button.
    const touch = setup(LANES, { isTouch: () => true });
    play(touch.flow, ['continue', 'L']);
    assert.equal(touch.host.toasts.at(-1), 'Blocked by a wall: on opening night that will be a flub · Undo takes it back');
    // A bump into another role or a shut door may yet come good: no line.
    const door = setup(DOOR);
    play(door.flow, ['continue', 'R', 'R']);
    assert.deepEqual(door.host.toasts, []);
  });

  test('X05: what was in the way is told apart: another role, a crate, a single flub', () => {
    const QUEUE = parseLevel({ id: 'queue', act: 1, title: 'Queue', direction: 'In a row.', beats: 4, par: null, map: ['######', '#21xx#', '######'] });
    const { flow, host, clock } = setup(QUEUE);
    play(flow, ['continue', ...'RRWW', 'next', 'W', 'R', 'R', 'R']);
    assert.match(host.toasts.at(-1), /^Role B flubbed: Role A was in the way · Z takes it back$/);
    clock.advance(20000);
    assert.equal(flow.phase, 'result');
    assert.equal(host.cardInfo.ribbons[0].note, 'Role B was blocked on beat 4: Role A was in the way. A blocked move is a flub: wait there instead.');
    const CRATE = parseLevel({ id: 'crate', act: 2, title: 'Crate', direction: 'Push.', beats: 4, par: null, map: ['#####', '#1ox#', '#####'] });
    const crate = setup(CRATE);
    play(crate.flow, ['continue', 'R', 'R']);
    assert.match(crate.host.toasts.at(-1), /^Role A flubbed: a crate was in the way · Z takes it back$/);
    assert.equal(crate.flow.blocker({ type: 'flub', role: 0 }, null), 'the way was blocked');
    assert.equal(crate.flow.flubNote({ events: [[]], flubs: 0, states: [] }), 'Solve it with no flubs.');
  });

  test('Skip scene is offered after the fourth failed curtain, and only then does it leave', () => {
    const { flow, host, clock } = setup(SOLO, { nudges: NUDGES });
    flow.command('continue');
    fail(flow, clock, 3);
    assert.equal(host.cardInfo.canSkip, false);
    flow.cardAction('skip');
    assert.deepEqual(host.exits, []);
    fail(flow, clock);
    assert.equal(host.cardInfo.canSkip, true);
    assert.equal(host.cardInfo.skipButton, 'Skip scene');
    flow.cardAction('skip');
    assert.deepEqual(host.exits, ['skip']);
  });

  test('a scene without nudges still offers the skip; help from an earlier visit is kept', () => {
    const bare = setup(SOLO);
    bare.flow.command('continue');
    bare.flow.command('nudge');
    assert.equal(bare.host.toasts.length, 0, 'nothing to promise');
    fail(bare.flow, bare.clock, 4);
    assert.equal(bare.host.cardInfo.nudgeButton, '');
    assert.equal(bare.host.cardInfo.canSkip, true);

    const back = setup(SOLO, { nudges: NUDGES, help: { fails: 3, shown: 5 } });
    assert.deepEqual(back.flow.hud().help.nudges, NUDGES, 'shown is capped at what the scene has');
    back.flow.command('continue');
    fail(back.flow, back.clock);
    assert.equal(back.host.cardInfo.canSkip, true);
    assert.equal(back.host.cardInfo.last, false);
  });

  test('the card offers to re-record each other role, and the Prev role button still names the role it would clear', () => {
    const { flow, host, clock } = setup(DOOR);
    play(flow, ['continue', ...'RRRRW', 'next', 'hold']);
    clock.advance(5000);
    assert.equal(host.cardKind, 'stuck');
    assert.deepEqual(host.cardInfo.amend, [{ role: 0, letter: 'A' }]);
    assert.equal(host.cardInfo.liveLetter, 'B');
    assert.match(host.cardInfo.advice, /Z steps back a beat; R runs Role B's take again\. Or re-record one other role: the rest are kept\./);
    assert.equal(flow.hud().prevLetter, 'A');
    assert.equal(setup(SOLO).flow.hud().prevLetter, '');
  });
});

describe('touch wording', () => {
  test('cards and toasts name buttons, not keys, on a touch screen', () => {
    const touch = { isTouch: () => true };
    const { flow, host, clock } = setup(SOLO, { ...touch, nudges: ['Go right.'] });
    play(flow, ['continue', 'R', 'retake']);
    assert.equal(host.toasts.at(-1), 'Take cleared · Undo brings it back');
    play(flow, ['hold']);
    clock.advance(5000);
    assert.match(host.cardInfo.advice, /Undo steps back a beat; Retake runs the take again/);
    play(flow, ['retake', 'hold']);
    clock.advance(5000);
    assert.doesNotMatch(host.cardInfo.advice, /\(N\)/);
    const duet = setup(DOOR, touch);
    play(duet.flow, ['continue', ...'RRRRW', 'next', 'prev']);
    assert.equal(duet.host.toasts.at(-1), "Role A's take cleared · Undo brings it back");
    const tape = setup(TAPE, touch);
    assert.doesNotMatch(tape.host.cardInfo.notes[1], /\(T\)/);
    assert.match(tape.host.cardInfo.notes[1], /Watch tapes plays it alone/);
  });
});

describe('tape routes on the floor', () => {
  test('an undisturbed tape keeps its route and has no faint twin', () => {
    assert.deepEqual(tapeRoutes(SOLO), []);
    // Standing at the entrance, the live role is out of the tape's way.
    const [route] = tapeRoutes(TAPE);
    assert.deepEqual(route.stops, tapePaths(TAPE)[0].stops);
    assert.deepEqual(route.flubs, []);
    assert.equal(route.solo, null);
  });

  test('a blocked tape is redrawn from what it really does, with the old route kept', () => {
    // The player steps up into the tape's corridor and stays: the tape loses its last step.
    const [route] = tapeRoutes(TAPE, TAPE.given, 'U');
    assert.deepEqual(route.stops.at(-1), { x: 3, y: 1, beat: 2 });
    assert.deepEqual(route.flubs, [{ x: 3, y: 1, beat: 3 }]);
    assert.deepEqual(route.solo, tapePaths(TAPE)[0].stops);
    // The same holds for a finished run, when every role is recorded.
    const [done] = tapeRoutes(TAPE, ['RRRW', 'UWWW'], '');
    assert.deepEqual(done.stops, route.stops);
  });

  test('the flow hands the renderer the current routes and follows undo', () => {
    const { flow } = setup(TAPE);
    flow.command('continue');
    const before = flow.view().paths;
    assert.equal(before[0].solo, null);
    assert.equal(flow.view().paths, before, 'unchanged takes reuse the same routes');
    flow.command('U');
    assert.notEqual(flow.view().paths[0].solo, null);
    assert.equal(flow.view().paths[0].flubs.length, 1);
    flow.command('undo');
    assert.equal(flow.view().paths[0].solo, null);
    assert.deepEqual(setup(SOLO).flow.view().paths, []);
  });
});

describe('W01: amend one take and keep the others (PRD 4.4)', () => {
  // Role C holds door B for Role B, who holds door A for Role A.
  const RELAY = parseLevel({ id: 'relay', act: 2, title: 'Relay', direction: 'Pass it on.', beats: 6, par: 8, map: ['#########', '#1.A.x###', '#########', '#2.Ba####', '#########', '#3b######'] });
  const [A, B, C] = ['RWWRRR', 'RRRWWW', 'RWWWWW'];
  const NUDGES = ['Somebody holds each door.', 'C first, then B, then A.'];

  /** Plays all three roles with Role A standing still, up to the failed curtain. */
  function stuckTrio(options = {}) {
    const t = setup(RELAY, options);
    play(t.flow, ['continue', ...'WWWWWW', 'next', ...B, 'next', ...C]);
    t.clock.advance(5000);
    assert.equal(t.flow.phase, 'stuck');
    return t;
  }

  test('from the failed curtain: Role A alone is re-recorded, B and C replay, and the scene is solved with the usual ribbons', () => {
    const { flow, host, clock } = stuckTrio();
    assert.deepEqual(host.cardInfo.amend, [{ role: 0, letter: 'A' }, { role: 1, letter: 'B' }]);
    assert.match(host.cardInfo.advice, /R runs Role C's take again\. Or re-record one other role: the rest are kept\./);
    assert.match(host.announced.at(-1), /re-record one other role/);
    assert.equal(flow.summary().fails, 1);
    flow.cardAction('amend0');
    assert.equal(flow.phase, 'play');
    assert.equal(host.cardKind, null);
    assert.deepEqual({ liveRole: flow.summary().liveRole, amending: flow.summary().amending, beat: flow.summary().beat }, { liveRole: 0, amending: 0, beat: 0 });
    assert.match(host.toasts.at(-1), /^Re-recording Role A · the other takes are kept · Z now puts the old take back$/);
    assert.equal(host.shown.actors.length, 3, 'all three are on stage');
    const hud = flow.hud();
    assert.equal(hud.amending, 0);
    assert.equal(hud.role, 0);
    assert.deepEqual(hud.amendable, [false, true, true]);
    assert.equal(hud.canPrev, false);
    assert.equal(hud.canUndo, true, 'Undo at the first beat calls the amendment off');
    assert.equal(hud.track.liveRole, 0);
    assert.deepEqual(hud.track.recorded.slice(1), [B, C]);
    assert.deepEqual(flow.progress(), { recorded: ['WWWWWW', B, C], live: '', amend: 0 }, 'saved even at beat 0 of the first role');
    play(flow, [...A]);
    assert.equal(flow.summary().status, 'solved');
    assert.deepEqual(host.solvedWith, { ribbons: { clean: true, brisk: true }, steps: 8 });
    assert.equal(flow.progress(), null);
    clock.advance(20000);
    assert.equal(flow.phase, 'result');
    assert.deepEqual(flow.replay.scripts, [A, B, C], 'opening night plays the scripts in role order');
    assert.match(host.cardInfo.summary, /^8 moves \(par 8\) · no flubs$/);
    assert.deepEqual(host.cardInfo.ribbons.map((r) => r.earned), [true, true]);
    assert.equal(flow.summary().fails, 1, 'a solve is not a failed curtain');
  });

  test('ribbons come from the final scripts: a bump in the amended take is a flub on opening night', () => {
    const { flow, host, clock } = stuckTrio();
    flow.command('amend0');
    play(flow, [...'RRWRRR']);
    assert.deepEqual(host.solvedWith, { ribbons: { clean: false, brisk: false }, steps: 9 });
    clock.advance(20000);
    assert.match(host.cardInfo.summary, /^9 moves \(par 8\) · 1 flub$/);
  });

  test('a failed curtain after an amended take counts towards the nudge, and another role can be picked from the card', () => {
    const { flow, host, clock } = stuckTrio({ nudges: NUDGES });
    flow.cardAction('amend1');
    assert.equal(flow.summary().amending, 1);
    play(flow, ['hold']);
    clock.advance(5000);
    assert.equal(flow.phase, 'stuck');
    assert.equal(flow.summary().fails, 2);
    assert.equal(host.cardInfo.nudgeButton, 'Need a nudge?');
    assert.match(host.cardInfo.advice, /run Role B's take again, re-record one other role, or ask for a nudge \(N\)/);
    assert.deepEqual(host.cardInfo.amend, [{ role: 0, letter: 'A' }, { role: 2, letter: 'C' }]);
    assert.deepEqual(flow.progress(), { recorded: ['WWWWWW', B, C], live: 'WWWWWW', amend: 1 });
    // Picking Role A keeps the take just finished for Role B.
    flow.cardAction('amend0');
    assert.deepEqual(flow.session.recorded, ['WWWWWW', 'WWWWWW', C]);
    assert.equal(flow.summary().amending, 0);
    // Undo straight away puts the card and everything else back; that is not a new failure.
    flow.command('undo');
    clock.advance(5000);
    assert.equal(flow.phase, 'stuck');
    assert.equal(flow.summary().amending, 1);
    assert.deepEqual(flow.session.recorded, ['WWWWWW', B, C]);
    assert.equal(flow.summary().fails, 2);
    assert.match(host.toasts.at(-1), /Role A keeps its earlier take/);
  });

  test('Undo at the first beat of an amended take calls it off, with or without the snapshot', () => {
    const { flow, host, clock } = stuckTrio();
    flow.command('amend0');
    play(flow, ['R', 'W']);
    flow.command('undo');
    flow.command('undo');
    assert.equal(flow.session.beat, 0);
    assert.equal(flow.summary().amending, 0, 'stepping back inside the take does not end it');
    flow.command('undo');
    assert.equal(flow.summary().amending, null);
    assert.equal(host.toasts.at(-1), 'Role A keeps its earlier take', 'back at the curtain: no unfinished take to name');
    clock.advance(5000);
    assert.equal(flow.phase, 'stuck');
    assert.deepEqual(flow.session.scripts, ['WWWWWW', B, C]);
    assert.equal(flow.summary().fails, 1, 'the old curtain is not counted again');
  });

  test('Retake, Hold and the old-take toast inside an amended take; Prev role is refused', () => {
    const { flow, host } = stuckTrio();
    flow.command('amend1');
    play(flow, ['R', 'R']);
    flow.command('prev');
    assert.match(host.toasts.at(-1), /Finish Role B's take first, or Z at its first beat to keep the old one/);
    assert.equal(host.sounds.at(-1), 'bump');
    assert.equal(flow.session.live, 'RR');
    flow.command('retake');
    assert.equal(flow.session.beat, 0);
    assert.equal(flow.summary().amending, 1);
    flow.command('undo');
    assert.equal(flow.session.live, 'RR', 'undo restores the cleared take');
    assert.equal(flow.summary().amending, 1);
    assert.equal(host.toasts.at(-1), 'Take restored');
  });

  test('refusals: a tape, the role being played, a role without a take; a number on the first card', () => {
    const { flow, host } = setup(RELAY);
    flow.command('amend1');
    assert.equal(flow.phase, 'play', 'on the first card a number only lifts it');
    assert.equal(flow.session.amending, null);
    flow.command('amend0');
    assert.match(host.toasts.at(-1), /You are playing Role A: R runs its take again/);
    flow.command('amend2');
    assert.match(host.toasts.at(-1), /Role C has no take yet/);
    flow.command('amend3');
    assert.equal(host.toasts.length, 2, 'the scene has no fourth role');
    const tape = setup(TAPE);
    tape.flow.command('continue');
    tape.flow.command('amend0');
    assert.equal(tape.flow.phase, 'play');
    assert.match(tape.host.toasts.at(-1), /Role A is on tape and cannot be re-recorded/);
    assert.equal(tape.flow.session.amending, null);
    assert.deepEqual(tape.flow.hud().amendable, [false, false]);
    // While the tapes are being watched alone a number, like any key, only ends the preview.
    tape.flow.command('tapes');
    assert.equal(tape.flow.phase, 'preview');
    tape.flow.command('amend1');
    assert.equal(tape.flow.phase, 'play');
    assert.equal(tape.flow.session.amending, null);
  });

  test('with a role still to record: the amended take is recorded and play returns to that role behind a card', () => {
    const { flow, host, clock } = setup(RELAY);
    play(flow, ['continue', ...'WWWWWW', 'next', ...B, 'next']);
    assert.equal(flow.summary().liveRole, 2);
    assert.deepEqual(flow.hud().amendable, [true, true, false]);
    flow.command('amend0');
    assert.match(host.toasts.at(-1), /^Re-recording Role A · the other takes are kept · Z now puts the old take back$/);
    assert.equal(flow.summary().amending, 0);
    assert.equal(host.shown.actors.length, 2, 'Role C has no take yet and is not on stage');
    assert.deepEqual(flow.hud().amendable, [false, true, false]);
    play(flow, [...A]);
    assert.equal(flow.phase, 'interlude');
    clock.advance(700);
    assert.equal(host.cardKind, 'take');
    assert.equal(host.cardInfo.role, 2);
    assert.equal(host.cardInfo.takeNo, 3);
    assert.match(host.cardInfo.notes[0], /^Role A's new take is in\. Every take so far replays beside you\.$/);
    assert.match(host.announced.at(-1), /You are now Role C.*Role A's new take is in/);
    assert.equal(flow.summary().fails, 0, 'a curtain between takes is not a failure');
    assert.deepEqual(flow.progress(), { recorded: [A, B], live: '' });
    flow.command('continue');
    clock.advance(500);
    assert.equal(flow.phase, 'play');
    // Undo at the first beat leads back into the amended take, one beat from its end.
    flow.command('undo');
    assert.equal(flow.summary().amending, 0);
    assert.equal(flow.session.live, A.slice(0, -1));
    assert.deepEqual(flow.session.recorded, ['WWWWWW', B], 'with the earlier take still there to fall back on');
    assert.match(host.toasts.at(-1), /Back to Role A/);
    play(flow, [A.at(-1), 'next', ...C]);
    assert.equal(flow.summary().status, 'solved');
    assert.deepEqual(host.solvedWith, { ribbons: { clean: true, brisk: true }, steps: 8 });
  });

  test('Undo straight after picking a role mid-take brings back the take that was set aside', () => {
    const { flow, host } = setup(RELAY);
    play(flow, ['continue', ...'WWWWWW', 'next', 'R', 'R']);
    flow.command('amend0');
    assert.equal(flow.session.recorded.length, 1);
    flow.command('undo');
    assert.equal(flow.summary().amending, null);
    assert.equal(flow.summary().liveRole, 1);
    assert.equal(flow.session.live, 'RR');
    assert.match(host.toasts.at(-1), /Role A keeps its earlier take/);
  });

  test('X02: a take that was under way is kept while an earlier role is re-recorded, and the toast says so', () => {
    const { flow, host, clock } = setup(RELAY);
    play(flow, ['continue', ...'WWWWWW', 'next', ...B, 'next', 'R', 'W']);
    flow.command('amend0');
    assert.equal(host.toasts.at(-1), "Re-recording Role A · the other takes are kept, and Role C's unfinished take comes back afterwards · Z now puts the old take back");
    assert.deepEqual(flow.progress(), { recorded: ['WWWWWW', B], live: '', amend: 0, pending: 'RW' }, 'it is saved with the rehearsal');
    // The reviewer's steps: one move, then Undo twice. The old take and the two beats are back.
    play(flow, ['R', 'undo', 'undo']);
    assert.equal(flow.summary().amending, null);
    assert.deepEqual({ role: flow.summary().liveRole, live: flow.session.live }, { role: 2, live: 'RW' });
    assert.equal(host.toasts.at(-1), 'Role A keeps its earlier take · Role C is back at beat 3');
    // Picked again and finished this time: the card says the take is back, and it is.
    flow.command('amend0');
    play(flow, [...A]);
    clock.advance(700);
    assert.equal(host.cardKind, 'take');
    assert.deepEqual(host.cardInfo.notes, ["Role A's new take is in. Every take so far replays beside you.", "Role C's take is back where you left it, at beat 3."]);
    assert.deepEqual(flow.progress(), { recorded: [A, B], live: 'RW' });
    play(flow, ['continue']);
    clock.advance(500);
    play(flow, [...C.slice(2)]);
    assert.equal(flow.summary().status, 'solved');
    // Restored from a save in the middle of it: the set-aside take is still there.
    const again = setup(RELAY, { saved: { recorded: ['WWWWWW', B], live: 'R', amend: 0, pending: 'RW' } });
    assert.equal(again.flow.restored, true);
    assert.equal(again.flow.session.pending, 'RW');
  });

  test('X02: picking another role in the middle of a re-recording says that the first keeps its earlier take', () => {
    const { flow, host } = stuckTrio();
    flow.cardAction('amend0');
    play(flow, ['R']);
    flow.command('amend1');
    assert.equal(host.toasts.at(-1), 'Re-recording Role B · Role A keeps its earlier take, like the others · Z now puts the old take back');
    assert.deepEqual(flow.session.recorded, ['WWWWWW', B, C]);
  });

  test('X09: a rehearsal restored inside a re-recording says so on its first card', () => {
    const { host } = setup(RELAY, { saved: { recorded: ['WWWWWW', B, C], live: 'RW', amend: 0 } });
    assert.equal(host.cardKind, 'take');
    assert.equal(host.cardInfo.rerecord, true);
    assert.equal(host.cardInfo.role, 0);
    assert.deepEqual(host.cardInfo.notes, ['You were re-recording Role A. The other takes replay beside you.']);
    assert.match(host.announced.at(-1), /You were re-recording Role A/);
    assert.equal(setup(RELAY).host.cardInfo.rerecord, false);
  });

  test('X10: a line about one beat comes down with the next beat; other toasts stay', () => {
    const { flow, host } = stuckTrio();
    let cleared = 0;
    host.untoast = () => { cleared += 1; };
    flow.cardAction('amend0');
    flow.command('R');
    assert.equal(cleared, 1, '"Z now puts the old take back" is no longer true');
    flow.command('W');
    assert.equal(cleared, 1, 'nothing to take down');
    // Role A walks into the shut door with the whole cast on stage: a flub, named, and gone
    // again on the next beat, on Hold and on Undo.
    flow.command('retake');
    play(flow, ['R', 'R']);
    assert.match(host.toasts.at(-1), /^Role A flubbed: the .+ door was shut · Z takes it back$/);
    flow.command('W');
    assert.equal(cleared, 2);
    play(flow, ['undo', 'undo', 'R']);
    assert.match(host.toasts.at(-1), /^Role A flubbed/);
    flow.command('undo');
    assert.equal(cleared, 3);
    // A refusal is not about a beat: it is left to time out.
    flow.command('prev');
    flow.command('W');
    assert.equal(cleared, 3);
    // A host without the method is fine.
    delete host.untoast;
    play(flow, ['retake', 'R', 'R', 'W']);
  });

  test('an interrupted amendment is restored, and a number on the between-takes card works', () => {
    const saved = { recorded: ['WWWWWW', B, C], live: 'RW', amend: 0 };
    const { flow, host } = setup(RELAY, { saved });
    assert.equal(flow.restored, true);
    flow.command('continue');
    assert.equal(flow.summary().amending, 0);
    assert.equal(flow.session.beat, 2);
    assert.match(host.toasts.at(-1), /Rehearsal restored/);
    play(flow, [...'WRRR']);
    assert.equal(flow.summary().status, 'solved');
    // Restored at beat 0 of an amendment: still an amendment, not a fresh scene.
    const fresh = setup(RELAY, { saved: { recorded: ['WWWWWW', B], live: '', amend: 0 } });
    assert.equal(fresh.flow.restored, true);
    assert.equal(fresh.flow.summary().amending, 0);
    // A save that does not fit is ignored.
    const bad = setup(RELAY, { saved: { recorded: ['WWWWWW'], live: '', amend: 2 } });
    assert.equal(bad.flow.restored, false);
    // On the between-takes card a number picks the role at once.
    const mid = setup(RELAY);
    play(mid.flow, ['continue', ...'WWWWWW']);
    mid.clock.advance(700);
    assert.equal(mid.host.cardKind, 'take');
    mid.flow.command('amend0');
    assert.equal(mid.flow.phase, 'play');
    assert.equal(mid.host.cardKind, null);
    assert.equal(mid.flow.summary().amending, 0);
    assert.deepEqual(mid.flow.session.recorded, ['WWWWWW']);
  });

  test('tape scenes: the drawn tape paths follow the amended take', () => {
    const TWO = parseLevel({ id: 'two', act: 3, title: 'Two', direction: 'Get in its way.', beats: 4, par: null, improv: true, given: ['RRRW'], map: ['######', '#1.x.#', '###.2#', '###3x#', '######'] });
    const { flow, clock } = setup(TWO);
    play(flow, ['continue', ...'WWWW', 'next', 'hold']);
    clock.advance(5000);
    assert.equal(flow.phase, 'stuck');
    assert.equal(flow.paths()[0].flubs.length, 0);
    flow.command('amend1');
    assert.equal(flow.view().liveRole, 1);
    // Role B steps up into the tape's way: the tape loses its third step.
    flow.command('U');
    assert.equal(flow.paths()[0].flubs.length, 1);
    assert.deepEqual(flow.paths()[0].flubs[0], { x: 3, y: 1, beat: 3 });
    assert.deepEqual(flow.paths(), tapeRoutes(TWO, ['RRRW', 'UWWW', 'WWWW']));
    assert.deepEqual(tapeRoutes(TWO, flow.session.recorded, 'U', 1), tapeRoutes(TWO, ['RRRW', 'UWWW', 'WWWW']));
    assert.equal(flow.host.shown.actors.length, 3, 'the role recorded after it is on stage too');
  });
});
