import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { initialState, runTake } from '../src/core/sim.js';
import { computeRibbons, createSession, replayFrames } from '../src/core/session.js';
import { positions } from './helpers.js';
import { door, duet, solo } from './fixtures/levels.js';

const doorLevel = parseLevel(door);

/** Feeds a string of actions to the session, one beat each. */
function perform(session, script) {
  for (const action of script) session.act(action);
}

/** A door session with role 1 recorded and role 2 live at beat 0. */
function secondTake() {
  const session = createSession(doorLevel);
  perform(session, 'RRRRW');
  session.nextTake();
  return session;
}

describe('a new session', () => {
  test('starts with the first role live at beat 0', () => {
    const session = createSession(doorLevel);
    assert.equal(session.level, doorLevel);
    assert.equal(session.liveRole, 0);
    assert.equal(session.beat, 0);
    assert.equal(session.status, 'playing');
    assert.deepEqual(session.state, initialState(doorLevel, 0));
    assert.deepEqual(session.recorded, []);
    assert.equal(session.live, '');
    assert.deepEqual(session.events, []);
    assert.deepEqual(session.lastEvents, []);
    assert.equal(session.flubs, 0);
    assert.equal(session.steps, 0);
    assert.equal(session.ribbons, null);
    assert.equal(session.canAdvance, false);
  });
});

describe('act', () => {
  test('plays one beat and returns its events', () => {
    const session = createSession(doorLevel);
    const events = session.act('R');
    assert.deepEqual(events, [{ type: 'move', role: 0, action: 'R', from: [1, 1], to: [2, 1] }]);
    assert.equal(session.beat, 1);
    assert.equal(session.live, 'R');
    assert.deepEqual(session.lastEvents, events);
    assert.deepEqual(positions(session.state.actors), [[2, 1]]);
  });

  test('records the attempted action when the live role bumps, without a flub', () => {
    const session = createSession(doorLevel);
    perform(session, 'RR');
    assert.equal(session.lastEvents[0].type, 'bump');
    assert.equal(session.live, 'RR');
    assert.equal(session.flubs, 0);
    assert.equal(session.steps, 2);
  });

  test('applies the recorded roles\' scripted actions on the same beat', () => {
    const session = secondTake();
    const events = session.act('R');
    assert.deepEqual(events.map((event) => [event.type, event.role]), [
      ['move', 0],
      ['move', 1],
      ['door', undefined],
    ]);
    assert.deepEqual(positions(session.state.actors), [[2, 1], [2, 2]]);
    session.act('W');
    assert.deepEqual(positions(session.state.actors), [[3, 1], [2, 2]]);
  });

  test('rejects unknown actions and ignores input after the last beat', () => {
    const session = createSession(doorLevel);
    assert.throws(() => session.act('X'), /Unknown action "X"/);
    assert.throws(() => session.act('RR'), /Unknown action/);
    perform(session, 'WWWWW');
    assert.equal(session.act('R'), null);
    assert.equal(session.beat, 5);
    assert.equal(session.live, 'WWWWW');
  });

  test('exposes the states and events of the take so far', () => {
    const session = createSession(doorLevel);
    perform(session, 'RRW');
    assert.equal(session.states.length, 4);
    assert.equal(session.events.length, 3);
    assert.deepEqual(session.events[2], []);
    assert.deepEqual(session.states, runTake(doorLevel, ['RRW']).states);
  });
});

describe('curtain and solved', () => {
  test('the last beat brings the curtain down when roles remain', () => {
    const session = createSession(doorLevel);
    perform(session, 'RRRR');
    assert.equal(session.status, 'playing');
    session.act('W');
    assert.equal(session.status, 'curtain');
    assert.equal(session.canAdvance, true);
    assert.equal(session.ribbons, null);
  });

  test('covering every mark is not solved until every role is on stage', () => {
    const level = parseLevel({ id: 'early', beats: 4, map: ['1x2'] });
    const session = createSession(level);
    perform(session, 'RWWW');
    assert.deepEqual(positions(session.state.actors), [[1, 0]]);
    assert.equal(session.status, 'curtain');
  });

  test('solved when the last role is live and every mark is covered at the last beat', () => {
    const session = secondTake();
    perform(session, 'RWWW');
    assert.equal(session.status, 'playing', 'marks covered before the last beat do not end the take');
    session.act('W');
    assert.equal(session.status, 'solved');
    assert.equal(session.canAdvance, false);
    assert.equal(session.nextTake(), false);
    assert.equal(session.act('W'), null);
    assert.deepEqual(session.ribbons, { clean: true, brisk: true });
    assert.equal(session.flubs, 0);
    assert.equal(session.steps, 5);
  });

  test('the last role failing ends at curtain with no further take', () => {
    const session = secondTake();
    session.hold();
    assert.equal(session.status, 'curtain');
    assert.equal(session.canAdvance, false);
    assert.equal(session.nextTake(), false);
    assert.equal(session.liveRole, 1);
    assert.equal(session.flubs, 3);
    assert.equal(session.ribbons, null);
  });

  test('a single-role scene is solved in its only take', () => {
    const session = createSession(parseLevel(solo));
    perform(session, solo.solution[0]);
    assert.equal(session.status, 'solved');
    assert.deepEqual(session.ribbons, { clean: true, brisk: true });
  });
});

describe('hold', () => {
  test('fills the rest of the take with waits and returns the added beats', () => {
    const session = secondTake();
    session.act('R');
    const added = session.hold();
    assert.equal(added.length, 4);
    assert.equal(added[0][0].type, 'move');
    assert.equal(session.live, 'RWWWW');
    assert.equal(session.beat, 5);
    assert.equal(session.status, 'solved');
  });

  test('does nothing at curtain', () => {
    const session = createSession(doorLevel);
    session.hold();
    assert.deepEqual(session.hold(), []);
    assert.equal(session.live, 'WWWWW');
  });
});

describe('undo', () => {
  test('steps back one beat, restoring recorded roles too', () => {
    const session = secondTake();
    perform(session, 'RW');
    assert.equal(session.undo(), true);
    assert.equal(session.beat, 1);
    assert.equal(session.live, 'R');
    assert.deepEqual(positions(session.state.actors), [[2, 1], [2, 2]]);
    assert.equal(session.events.length, 1);
  });

  test('returns false at the start of a take and never crosses into the previous take', () => {
    const session = secondTake();
    assert.equal(session.undo(), false);
    assert.equal(session.liveRole, 1);
    assert.deepEqual(session.recorded, ['RRRRW']);
  });

  test('reopens a take from curtain and from solved', () => {
    const session = createSession(doorLevel);
    session.hold();
    assert.equal(session.undo(), true);
    assert.equal(session.status, 'playing');
    assert.equal(session.beat, 4);
    const solved = secondTake();
    perform(solved, 'RWWWW');
    solved.undo();
    assert.equal(solved.status, 'playing');
    assert.equal(solved.ribbons, null);
  });

  test('undoes flubs along with the beat', () => {
    const session = secondTake();
    perform(session, 'WW');
    assert.equal(session.flubs, 1);
    session.undo();
    assert.equal(session.flubs, 0);
  });
});

describe('retake', () => {
  test('restarts the current role and keeps earlier recordings', () => {
    const session = secondTake();
    perform(session, 'WWW');
    session.retake();
    assert.equal(session.liveRole, 1);
    assert.equal(session.beat, 0);
    assert.equal(session.live, '');
    assert.equal(session.flubs, 0);
    assert.deepEqual(session.recorded, ['RRRRW']);
    assert.deepEqual(session.state, initialState(doorLevel, 1));
  });

  test('works from curtain and from solved', () => {
    const session = secondTake();
    perform(session, 'RWWWW');
    session.retake();
    assert.equal(session.status, 'playing');
    assert.equal(session.beat, 0);
  });
});

describe('nextTake', () => {
  test('records the live script and starts the next role from the initial layout', () => {
    const session = createSession(doorLevel);
    perform(session, 'RRRRW');
    assert.equal(session.nextTake(), true);
    assert.equal(session.liveRole, 1);
    assert.equal(session.beat, 0);
    assert.equal(session.status, 'playing');
    assert.deepEqual(session.recorded, ['RRRRW']);
    assert.deepEqual(session.state, initialState(doorLevel, 1));
    assert.equal(session.steps, 4);
  });

  test('is refused before the curtain', () => {
    const session = createSession(doorLevel);
    perform(session, 'RR');
    assert.equal(session.nextTake(), false);
    assert.equal(session.liveRole, 0);
    assert.equal(session.beat, 2);
  });
});

describe('previousRole', () => {
  test('discards the current take and the previous recording', () => {
    const session = secondTake();
    perform(session, 'RW');
    assert.equal(session.previousRole(), true);
    assert.equal(session.liveRole, 0);
    assert.equal(session.beat, 0);
    assert.deepEqual(session.recorded, []);
    assert.equal(session.live, '');
    assert.deepEqual(session.state, initialState(doorLevel, 0));
  });

  test('returns false when the first role is live, leaving the take alone', () => {
    const session = createSession(doorLevel);
    perform(session, 'RR');
    assert.equal(session.previousRole(), false);
    assert.equal(session.beat, 2);
  });

  test('works after the scene is solved', () => {
    const session = secondTake();
    perform(session, 'RWWWW');
    assert.equal(session.previousRole(), true);
    assert.equal(session.status, 'playing');
    assert.equal(session.liveRole, 0);
  });
});

describe('ribbons', () => {
  test('clean needs no flubs; brisk needs steps at or under par', () => {
    assert.deepEqual(computeRibbons(doorLevel, 0, 5), { clean: true, brisk: true });
    assert.deepEqual(computeRibbons(doorLevel, 1, 5), { clean: false, brisk: true });
    assert.deepEqual(computeRibbons(doorLevel, 0, 6), { clean: true, brisk: false });
  });

  test('improv scenes award improv in place of clean', () => {
    const improv = parseLevel({ ...door, improv: true });
    assert.deepEqual(computeRibbons(improv, 3, 5), { improv: true, brisk: true });
    assert.deepEqual(computeRibbons(improv, 0, 9), { improv: true, brisk: false });
  });

  test('a scene without a par never awards brisk', () => {
    const noPar = parseLevel({ ...door, par: undefined });
    assert.deepEqual(computeRibbons(noPar, 0, 0), { clean: true, brisk: false });
  });

  test('a solved run with a flub and extra steps earns neither ribbon', () => {
    const session = createSession(doorLevel);
    perform(session, 'RRRRR');
    session.nextTake();
    perform(session, 'RWWWW');
    assert.equal(session.status, 'solved');
    assert.equal(session.flubs, 1);
    assert.equal(session.steps, 6);
    assert.deepEqual(session.ribbons, { clean: false, brisk: false });
  });
});

describe('restoring and replaying', () => {
  test('a session can be restored from saved scripts', () => {
    const session = createSession(doorLevel, { recorded: ['RRRRW'], live: 'R' });
    assert.equal(session.liveRole, 1);
    assert.equal(session.beat, 1);
    assert.deepEqual(positions(session.state.actors), [[2, 1], [2, 2]]);
    session.hold();
    assert.equal(session.status, 'solved');
    assert.equal(createSession(doorLevel, { recorded: ['RRRRW'] }).beat, 0);
  });

  test('restoring rejects scripts that do not fit the scene', () => {
    assert.throws(() => createSession(doorLevel, { recorded: ['RRRRW', 'RWWWW'] }), /fewer than 2 recorded/);
    assert.throws(() => createSession(doorLevel, { recorded: 'RRRRW' }), /fewer than 2 recorded/);
    assert.throws(() => createSession(doorLevel, { recorded: ['RR'] }), /Recorded scripts must be 5 actions/);
    assert.throws(() => createSession(doorLevel, { recorded: ['RRRR?'] }), /Recorded scripts/);
    assert.throws(() => createSession(doorLevel, { live: 'RRRRRR' }), /Live script must be at most 5/);
    assert.throws(() => createSession(doorLevel, { live: 'x' }), /Live script/);
  });

  test('replayFrames gives every state and event list of the full run', () => {
    const frames = replayFrames(doorLevel, door.solution);
    assert.equal(frames.states.length, 6);
    assert.equal(frames.events.length, 5);
    assert.equal(frames.states[0].actors.length, 2);
    assert.deepEqual(frames, {
      ...runTake(doorLevel, door.solution),
      steps: 5,
      solved: true,
      ribbons: { clean: true, brisk: true },
    });
  });

  test('replayFrames matches what the session saw in its final take', () => {
    const session = secondTake();
    perform(session, 'RWWWW');
    const frames = replayFrames(doorLevel, [...session.recorded, session.live]);
    assert.deepEqual(frames.states, session.states);
    assert.deepEqual(frames.events, session.events);
    assert.equal(frames.flubs, session.flubs);
    assert.deepEqual(frames.ribbons, session.ribbons);
  });

  test('replayFrames reports an unsolved run and rejects incomplete scripts', () => {
    const frames = replayFrames(doorLevel, ['RRRRW', 'WWWWW']);
    assert.equal(frames.solved, false);
    assert.equal(frames.ribbons, null);
    assert.equal(frames.flubs, 3);
    assert.throws(() => replayFrames(doorLevel, ['RRRRW']), /Replay needs 2 scripts of 5 actions/);
    assert.throws(() => replayFrames(doorLevel, ['RRRRW', 'RW']), /Replay needs/);
    assert.throws(() => replayFrames(doorLevel, null), /Replay needs/);
  });
});

describe('session determinism and isolation', () => {
  test('the same inputs give deep-equal sessions', () => {
    const run = () => {
      const session = createSession(parseLevel(duet));
      perform(session, 'RRWW');
      session.nextTake();
      perform(session, 'RUR');
      session.undo();
      session.hold();
      return { state: session.state, events: session.events, status: session.status, ribbons: session.ribbons };
    };
    assert.deepEqual(run(), run());
  });

  test('read-only views are copies', () => {
    const session = secondTake();
    session.recorded.push('junk');
    session.states.length = 0;
    session.events.push([]);
    assert.deepEqual(session.recorded, ['RRRRW']);
    assert.equal(session.states.length, 1);
    assert.deepEqual(session.events, []);
  });

  test('restoring does not keep a reference to the saved array', () => {
    const saved = { recorded: ['RRRRW'], live: '' };
    const session = createSession(doorLevel, saved);
    saved.recorded.push('WWWWW');
    assert.deepEqual(session.recorded, ['RRRRW']);
  });
});

describe('tapes (given scripts)', () => {
  const taped = parseLevel({ id: 'taped', beats: 5, map: ['#######', '#1.A.x#', '#2a####', '#3....#', '#######'], given: ['RRRRW'] });

  test('a scene with tapes starts at the first role without one, and reports the lock', () => {
    const session = createSession(taped);
    assert.equal(session.locked, 1);
    assert.equal(session.liveRole, 1);
    assert.deepEqual(session.recorded, ['RRRRW']);
    assert.equal(createSession(doorLevel).locked, 0);
  });

  test('previousRole stops at the lock but still discards the player\'s own takes', () => {
    const session = createSession(taped);
    assert.equal(session.previousRole(), false);
    session.hold();
    assert.equal(session.nextTake(), true);
    assert.equal(session.liveRole, 2);
    assert.equal(session.previousRole(), true);
    assert.equal(session.liveRole, 1);
    assert.equal(session.previousRole(), false);
    assert.deepEqual(session.recorded, ['RRRRW']);
  });

  test('restoring must keep the tapes as the leading scripts', () => {
    const restored = createSession(taped, { recorded: ['RRRRW', 'RWWWW'], live: 'R' });
    assert.equal(restored.liveRole, 2);
    assert.throws(() => createSession(taped, { recorded: [] }), /must begin with the scene's 1 taped script/);
    assert.throws(() => createSession(taped, { recorded: ['WWWWW'] }), /must begin with the scene's 1 taped/);
  });
});
