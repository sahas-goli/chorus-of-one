import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { initialState, runTake, verifySolution } from '../src/core/sim.js';
import { computeRibbons, createSession, replayFrames } from '../src/core/session.js';
import { positions } from './helpers.js';
import { door, duet, relay, solo } from './fixtures/levels.js';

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

describe('amending one take (PRD 4.4)', () => {
  const relayLevel = parseLevel(relay);
  const [A, B, C] = relay.solution;
  const WRONG = 'WWWWWW';

  /** All three roles played, Role A wrong: the curtain has fallen on a scene that does not work. */
  function stuck() {
    const session = createSession(relayLevel);
    perform(session, WRONG);
    session.nextTake();
    perform(session, B);
    session.nextTake();
    perform(session, C);
    assert.equal(session.status, 'curtain');
    assert.equal(session.canAdvance, false);
    return session;
  }

  test('runTake can make an earlier role the live one: same moves, and its blocked move is a bump', () => {
    const scripts = ['RRWRRR', B, C];
    const last = runTake(relayLevel, scripts);
    const first = runTake(relayLevel, scripts, 0);
    assert.deepEqual(positions(first.states.at(-1).actors), positions(last.states.at(-1).actors));
    assert.equal(last.flubs, 1);
    assert.equal(first.flubs, 0);
    assert.equal(first.events[1].find((e) => e.role === 0).type, 'bump');
    assert.equal(last.events[1].find((e) => e.role === 0).type, 'flub');
    // A partial live script gives the take so far, with the later roles on stage.
    const part = runTake(relayLevel, ['RW', B, C], 0);
    assert.equal(part.states.length, 3);
    assert.equal(part.states[0].actors.length, 3);
    assert.throws(() => runTake(relayLevel, scripts, 3), /live must be 0\.\.2/);
    assert.throws(() => runTake(relayLevel, scripts, -1), /live must be/);
  });

  test('a session that is not amending reports so', () => {
    const session = createSession(relayLevel);
    assert.equal(session.amending, null);
    assert.deepEqual(session.scripts, ['']);
    assert.equal(session.canAmend(0), false, 'the role being played has no take to amend');
    assert.equal(session.amend(0), false);
    assert.equal(session.cancelAmend(), false);
  });

  test('from a failed curtain: one script is replaced, the others are kept and replay, and the scene is solved', () => {
    const session = stuck();
    assert.equal(session.canAmend(0), true);
    assert.equal(session.canAmend(1), true);
    assert.equal(session.canAmend(2), false, 'the role just played is retaken, not amended');
    assert.equal(session.canAmend(3), false);
    assert.equal(session.canAmend(-1), false);
    assert.equal(session.canAmend(0.5), false);
    assert.equal(session.amend(0), true);
    assert.equal(session.amending, 0);
    assert.equal(session.liveRole, 0);
    assert.equal(session.beat, 0);
    assert.equal(session.status, 'playing');
    assert.equal(session.state.actors.length, 3, 'the later roles are on stage');
    assert.deepEqual(session.state, initialState(relayLevel, 2));
    assert.deepEqual(session.recorded, [WRONG, B, C], 'the earlier take is kept until the new one is finished');
    assert.deepEqual(session.scripts, ['', B, C]);
    perform(session, 'RWW');
    assert.deepEqual(positions(session.state.actors), positions(runTake(relayLevel, [A, B, C]).states[3].actors));
    assert.equal(session.live, 'RWW');
    perform(session, 'RRR');
    assert.equal(session.status, 'solved');
    assert.deepEqual(session.scripts, [A, B, C]);
    assert.equal(session.steps, 8);
    assert.equal(session.flubs, 0);
    assert.deepEqual(session.ribbons, { clean: true, brisk: true });
    assert.deepEqual(session.ribbons, replayFrames(relayLevel, session.scripts).ribbons);
    assert.equal(session.canAdvance, false);
    assert.equal(session.nextTake(), false);
  });

  test('ribbons and moves are counted from the final scripts, whichever role was recorded last', () => {
    const session = stuck();
    session.amend(0);
    // The second step walks into the shut door. Every role is on stage, so this is the run
    // opening night will play and the blocked move is a flub at once (X05).
    perform(session, 'RRWRRR');
    assert.equal(session.status, 'solved');
    assert.equal(session.lastEvents.length > 0, true);
    assert.equal(session.wholeCast, true);
    assert.equal(session.events[1].find((e) => e.role === 0).type, 'flub');
    assert.equal(session.flubs, 1, 'the take counts what the result will count');
    const final = replayFrames(relayLevel, session.scripts);
    assert.equal(final.flubs, 1);
    assert.equal(session.steps, 9);
    assert.deepEqual(session.ribbons, { clean: false, brisk: false });
    assert.deepEqual(session.ribbons, final.ribbons);
    assert.deepEqual(verifySolution(relayLevel, session.scripts), { solved: true, flubs: 1, steps: 9 });
  });

  test('act, undo, hold and retake work on the amended take and leave the other scripts alone', () => {
    const session = stuck();
    session.amend(1);
    assert.equal(session.liveRole, 1);
    perform(session, 'RR');
    assert.equal(session.undo(), true);
    assert.equal(session.live, 'R');
    session.retake();
    assert.equal(session.beat, 0);
    assert.equal(session.amending, 1);
    assert.equal(session.undo(), false);
    session.hold();
    assert.equal(session.status, 'curtain');
    assert.equal(session.canAdvance, false, 'every role has a script: this is a failed curtain');
    assert.deepEqual(session.scripts, [WRONG, 'WWWWWW', C]);
    assert.deepEqual(session.recorded, [WRONG, B, C]);
    assert.equal(session.previousRole(), false, 'Previous role is refused while a role is being amended');
    assert.equal(session.amending, 1);
  });

  test('cancelAmend puts the earlier take back and returns to the curtain of the last role', () => {
    const session = stuck();
    session.amend(0);
    perform(session, 'RW');
    assert.equal(session.cancelAmend(), true);
    assert.equal(session.amending, null);
    assert.equal(session.liveRole, 2);
    assert.deepEqual(session.recorded, [WRONG, B]);
    assert.equal(session.live, C);
    assert.equal(session.status, 'curtain');
    assert.deepEqual(session.scripts, [WRONG, B, C]);
  });

  test('with a role still to record: the unfinished take is set aside, and play returns to that role afterwards', () => {
    const session = createSession(relayLevel);
    perform(session, WRONG);
    session.nextTake();
    perform(session, B);
    session.nextTake();
    perform(session, 'RW');
    assert.equal(session.liveRole, 2);
    assert.equal(session.amend(0), true);
    assert.equal(session.state.actors.length, 2, 'Role C has no take yet, so it is not on stage');
    assert.deepEqual(session.recorded, [WRONG, B]);
    assert.equal(session.canAmend(2), false, 'a role without a take cannot be amended');
    perform(session, A);
    assert.equal(session.status, 'curtain');
    assert.equal(session.ribbons, null);
    assert.equal(session.canAdvance, true);
    assert.equal(session.nextTake(), true);
    assert.equal(session.amending, null);
    assert.equal(session.liveRole, 2);
    assert.equal(session.live, 'RW', 'X02: the take that was set aside is back, beats and all');
    assert.equal(session.pending, '');
    assert.deepEqual(session.recorded, [A, B]);
    perform(session, C.slice(2));
    assert.equal(session.status, 'solved');
    assert.deepEqual(session.ribbons, { clean: true, brisk: true });
  });

  test('X02: calling off an amendment with a role still to record goes back to that role and its unfinished take', () => {
    const session = createSession(relayLevel);
    perform(session, WRONG);
    session.nextTake();
    perform(session, 'RR');
    session.amend(0);
    assert.equal(session.pending, 'RR');
    assert.equal(session.wholeCast, false);
    perform(session, 'RRR');
    assert.equal(session.cancelAmend(), true);
    assert.equal(session.liveRole, 1);
    assert.equal(session.live, 'RR');
    assert.equal(session.pending, '');
    assert.deepEqual(session.recorded, [WRONG]);
  });

  test('X02: the take set aside survives undo, retake, hold and a second pick, and is saved and restored', () => {
    const session = createSession(relayLevel);
    perform(session, WRONG);
    session.nextTake();
    perform(session, B);
    session.nextTake();
    perform(session, 'RW');
    session.amend(0);
    perform(session, 'RR');
    session.undo();
    session.retake();
    assert.equal(session.pending, 'RW');
    perform(session, 'R');
    // Picking another role in the middle of this one: Role A keeps its earlier take, and
    // Role C's beats stay set aside.
    assert.equal(session.amend(1), true);
    assert.equal(session.pending, 'RW');
    assert.deepEqual(session.recorded, [WRONG, B]);
    const again = createSession(relayLevel, { recorded: session.recorded, live: session.live, amend: session.amending, pending: session.pending });
    assert.equal(again.pending, 'RW');
    again.hold();
    assert.equal(again.nextTake(), true);
    assert.equal(again.liveRole, 2);
    assert.equal(again.live, 'RW');
    assert.deepEqual(again.recorded, [WRONG, 'WWWWWW']);
    // A take with no beats leaves nothing to set aside, and Previous role drops nothing new.
    const bare = createSession(relayLevel, { recorded: [WRONG], live: '' });
    bare.amend(0);
    assert.equal(bare.pending, '');
    bare.cancelAmend();
    assert.equal(bare.beat, 0);
  });

  test('X02: a finished take is recorded, not set aside; a saved set-aside take must fit', () => {
    const session = createSession(relayLevel);
    perform(session, WRONG);
    session.nextTake();
    perform(session, B);
    session.amend(0);
    assert.equal(session.pending, '', 'the curtain had fallen on Role B: it is a script now');
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG], live: '', pending: 'RR' }), /set aside/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B, C], live: '', amend: 0, pending: 'RR' }), /set aside/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG], live: '', amend: 0, pending: 'RRRRRR' }), /set aside/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG], live: '', amend: 0, pending: 'RQ' }), /set aside/);
  });

  test('X05: a blocked move is a free bump until the whole cast is on stage, then it is a flub for everyone', () => {
    const level = parseLevel({ id: 'pair', beats: 4, map: ['#####', '#1.x#', '#2.x#', '#####'] });
    const session = createSession(level);
    perform(session, 'WRRR');
    assert.equal(session.wholeCast, false);
    assert.equal(session.events[3][0].type, 'bump', 'Role A alone: the wall is a bump');
    assert.equal(session.flubs, 0);
    session.nextTake();
    assert.equal(session.wholeCast, true);
    perform(session, 'WRRR');
    assert.deepEqual(session.events[3].map((e) => e.type), ['flub', 'flub'], 'both roles walked into the wall');
    assert.equal(session.flubs, 2);
    assert.equal(session.status, 'solved');
    assert.deepEqual(session.ribbons, computeRibbons(level, 2, 6));
    assert.equal(replayFrames(level, session.scripts).flubs, 2, 'the result card counts the same');
    assert.equal(verifySolution(level, session.scripts).flubs, 2);
    session.undo();
    assert.equal(session.flubs, 0, 'undo takes the flubs back');
    session.act('W');
    assert.equal(session.flubs, 1, 'only Role A is blocked now');
  });

  test('a take whose curtain has fallen but which is not yet recorded is kept when an earlier role is amended', () => {
    const session = createSession(relayLevel);
    perform(session, WRONG);
    session.nextTake();
    perform(session, B);
    assert.equal(session.canAdvance, true);
    assert.equal(session.amend(0), true);
    assert.deepEqual(session.recorded, [WRONG, B]);
    assert.equal(session.state.actors.length, 2);
  });

  test('picking another role: a finished amendment is kept, an unfinished one is dropped', () => {
    const session = stuck();
    session.amend(0);
    perform(session, A);
    assert.equal(session.status, 'solved');
    session.undo();
    session.act('W');
    assert.equal(session.status, 'curtain');
    const kept = session.live;
    assert.equal(session.amend(0), false, 'the role being amended is retaken, not amended again');
    assert.equal(session.amend(1), true);
    assert.deepEqual(session.recorded, [kept, B, C], 'the finished take took its place');
    perform(session, 'RR');
    assert.equal(session.amend(0), true);
    assert.deepEqual(session.recorded, [kept, B, C], 'the unfinished one left no trace');
    assert.equal(session.live, '');
    assert.equal(session.amending, 0);
  });

  test('tapes cannot be amended', () => {
    const taped = parseLevel({ id: 'taped', beats: 5, map: ['#######', '#1.A.x#', '#2a####', '#3....#', '#######'], given: ['RRRRW'] });
    const session = createSession(taped);
    session.hold();
    session.nextTake();
    session.hold();
    assert.equal(session.status, 'curtain');
    assert.equal(session.canAmend(0), false);
    assert.equal(session.amend(0), false);
    assert.equal(session.amending, null);
    assert.equal(session.amend(1), true);
    assert.deepEqual(session.recorded, ['RRRRW', 'WWWWW', 'WWWWW']);
    assert.equal(session.canAmend(0), false);
    assert.throws(() => createSession(taped, { recorded: ['RRRRW', 'WWWWW'], live: '', amend: 0 }), /must be a recorded role that is not on tape/);
  });

  test('an interrupted amendment can be saved and restored', () => {
    const session = stuck();
    session.amend(0);
    perform(session, 'RWW');
    const saved = JSON.parse(JSON.stringify({ recorded: session.recorded, live: session.live, amend: session.amending }));
    const restored = createSession(relayLevel, saved);
    assert.equal(restored.amending, 0);
    assert.equal(restored.liveRole, 0);
    assert.equal(restored.beat, 3);
    assert.deepEqual(restored.state, session.state);
    assert.deepEqual(restored.recorded, session.recorded);
    assert.deepEqual(restored.scripts, session.scripts);
    perform(restored, 'RRR');
    assert.equal(restored.status, 'solved');
    // The earlier take is part of the save, so calling it off still works after a restore.
    const again = createSession(relayLevel, saved);
    again.cancelAmend();
    assert.deepEqual(again.scripts, [WRONG, B, C]);
    // With a role still to record.
    const mid = createSession(relayLevel, { recorded: [WRONG, B], live: 'R', amend: 1 });
    assert.equal(mid.liveRole, 1);
    assert.equal(mid.state.actors.length, 2);
  });

  test('restoring rejects an amendment that does not fit', () => {
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B, C], live: '' }), /Expected fewer than 3 recorded scripts/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B, C, C], live: '', amend: 0 }), /Expected at most 3 recorded scripts/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B], live: '', amend: 2 }), /must be a recorded role/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B], live: '', amend: -1 }), /must be a recorded role/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B], live: '', amend: '0' }), /must be a recorded role/);
    assert.throws(() => createSession(relayLevel, { recorded: [], live: '', amend: 0 }), /must be a recorded role/);
    assert.throws(() => createSession(relayLevel, { recorded: [WRONG, B], live: 'RRRRRRR', amend: 0 }), /Live script/);
  });
});
