import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import {
  ACTIONS,
  countSteps,
  initialState,
  isDoorOpen,
  isSolved,
  runTake,
  step,
  totalFlubs,
  verifySolution,
} from '../src/core/sim.js';
import { deepFreeze, play, positions, stage } from './helpers.js';
import { crateDoor, door, duet, solo } from './fixtures/levels.js';

describe('initialState', () => {
  const level = stage(['#####', '#1o2#', '#3ax#', '#####']);

  test('puts roles 0..liveRole on their entrances', () => {
    assert.deepEqual(initialState(level, 0), {
      beat: 0,
      actors: [{ x: 1, y: 1, flubs: 0 }],
      crates: [{ x: 2, y: 1 }],
      openDoors: { a: false, b: false, c: false },
    });
    assert.deepEqual(positions(initialState(level, 2).actors), [[1, 1], [3, 1], [1, 2]]);
  });

  test('rejects a live role the scene does not have', () => {
    assert.throws(() => initialState(level, 3), /liveRole must be 0\.\.2, got 3/);
    assert.throws(() => initialState(level, -1), /liveRole/);
    assert.throws(() => initialState(level, 0.5), /liveRole/);
  });
});

describe('movement', () => {
  test('an actor moves in each direction onto floor', () => {
    const level = stage(['.....', '..1..', '....x']);
    const moved = (action) => positions(play(level, [action]).state.actors)[0];
    assert.deepEqual(moved('U'), [2, 0]);
    assert.deepEqual(moved('D'), [2, 2]);
    assert.deepEqual(moved('L'), [1, 1]);
    assert.deepEqual(moved('R'), [3, 1]);
    assert.deepEqual(moved('W'), [2, 1]);
  });

  test('a move reports where it went', () => {
    const level = stage(['1.x']);
    const { events } = play(level, ['R']);
    assert.deepEqual(events, [[{ type: 'move', role: 0, action: 'R', from: [0, 0], to: [1, 0] }]]);
  });

  test('plates and marks can be walked onto', () => {
    const level = stage(['1ax']);
    assert.deepEqual(positions(play(level, ['R']).state.actors), [[1, 0]]);
    assert.deepEqual(positions(play(level, ['R', 'R']).state.actors), [[2, 0]]);
  });

  test('a wall, outside space and each edge of the stage stop the actor', () => {
    const level = stage(['1# ', ' x.']);
    for (const action of ['U', 'L', 'R', 'D']) {
      const { state, events } = play(level, [action]);
      assert.deepEqual(positions(state.actors), [[0, 0]], action);
      assert.equal(events[0][0].type, 'bump', action);
    }
    const bottomRight = stage(['x..', '..1']);
    assert.deepEqual(positions(play(bottomRight, ['R', 'D']).state.actors), [[2, 1]]);
  });

  test('the live role bumping is not a flub and reports the tile it tried', () => {
    const level = stage(['1#x']);
    const { state, events } = play(level, ['R']);
    assert.equal(state.actors[0].flubs, 0);
    assert.deepEqual(events[0], [{ type: 'bump', role: 0, action: 'R', from: [0, 0], to: [1, 0] }]);
  });

  test('a wait does nothing and reports nothing', () => {
    const level = stage(['1.x']);
    const { state, events } = play(level, ['W']);
    assert.deepEqual(positions(state.actors), [[0, 0]]);
    assert.deepEqual(events, [[]]);
    assert.equal(state.beat, 1);
  });

  test('step validates its actions', () => {
    const level = stage(['12x']);
    const start = initialState(level, 1);
    assert.throws(() => step(level, start, 'R'), /Expected 2 action\(s\), got 1/);
    assert.throws(() => step(level, start, 'RRR'), /Expected 2/);
    assert.throws(() => step(level, start, 'RX'), /Unknown action "X"/);
    assert.deepEqual(step(level, start, ['W', 'W']).state.beat, 1);
  });
});

describe('doors and plates', () => {
  const corridor = stage(['#######', '#1aA.x#', '#######']);

  test('a closed door stops the actor', () => {
    const level = stage(['1A.x']);
    const { state, events } = play(level, ['R']);
    assert.deepEqual(positions(state.actors), [[0, 0]]);
    assert.equal(events[0][0].type, 'bump');
  });

  test('stepping on a plate opens its doors from the next beat', () => {
    const { state, events } = play(corridor, ['R']);
    assert.deepEqual(state.openDoors, { a: true, b: false, c: false });
    assert.deepEqual(events[0][1], { type: 'door', colour: 'a', open: true });
    assert.ok(isDoorOpen(corridor, state, 3, 1));
    assert.deepEqual(positions(play(corridor, ['R', 'R']).state.actors), [[3, 1]]);
  });

  test('a door is not open during the beat in which its plate is pressed', () => {
    const level = stage(['#####', '#1a.#', '#2Ax#', '#####']);
    const first = play(level, ['RR']);
    assert.deepEqual(positions(first.state.actors), [[2, 1], [1, 2]]);
    assert.equal(first.events[0].find((event) => event.role === 1).type, 'bump');
    const second = play(level, ['RR', 'WR']);
    assert.deepEqual(positions(second.state.actors), [[2, 1], [2, 2]]);
  });

  test('a door stays open for the beat in which its plate is released', () => {
    const level = stage(['#####', '#1a.#', '#2Ax#', '#####']);
    const { state, events } = play(level, ['RW', 'RR']);
    assert.deepEqual(positions(state.actors), [[3, 1], [2, 2]]);
    assert.equal(state.openDoors.a, false);
    assert.deepEqual(events[1].at(-1), { type: 'door', colour: 'a', open: false });
  });

  test('an actor in the doorway holds the door open after the plate is released', () => {
    const inDoorway = play(corridor, ['R', 'R']);
    assert.equal(inDoorway.state.openDoors.a, false);
    assert.ok(isDoorOpen(corridor, inDoorway.state, 3, 1));
    const waited = play(corridor, ['R', 'R', 'W', 'W']);
    assert.ok(isDoorOpen(corridor, waited.state, 3, 1));
    const through = play(corridor, ['R', 'R', 'W', 'R']);
    assert.deepEqual(positions(through.state.actors), [[4, 1]]);
    assert.ok(!isDoorOpen(corridor, through.state, 3, 1));
    const back = play(corridor, ['R', 'R', 'W', 'R', 'L']);
    assert.deepEqual(positions(back.state.actors), [[4, 1]]);
    assert.equal(back.events[4][0].type, 'bump');
  });

  test('a held door is open for the whole beat in which its holder leaves', () => {
    const level = stage(['#######', '#1a..x#', '#32A..#', '#######'], 8);
    const beats = ['RWW', 'WRR', 'LWW'];
    const held = play(level, beats);
    assert.deepEqual(positions(held.state.actors), [[1, 1], [3, 2], [2, 2]]);
    assert.equal(held.state.openDoors.a, false);
    const handOff = play(level, [...beats, 'WRR']);
    assert.deepEqual(positions(handOff.state.actors), [[1, 1], [4, 2], [3, 2]]);
    const closed = play(level, [...beats, 'WRR', 'WWL', 'WLW']);
    assert.deepEqual(positions(closed.state.actors), [[1, 1], [4, 2], [2, 2]]);
    assert.equal(closed.events[5][0].type, 'flub');
  });

  test('colours are independent and every door of a colour opens together', () => {
    const level = stage(['#######', '#1aA.x#', '#.bBA.#', '#######']);
    const { state } = play(level, ['R']);
    assert.ok(isDoorOpen(level, state, 3, 1));
    assert.ok(isDoorOpen(level, state, 4, 2));
    assert.ok(!isDoorOpen(level, state, 3, 2));
    assert.ok(!isDoorOpen(level, state, 1, 1), 'floor is not a door');
  });

  test('door events fire only when a colour changes', () => {
    const level = stage(['1aa.x']);
    const { events } = play(level, ['R', 'R', 'R']);
    assert.deepEqual(events.map((list) => list.filter((event) => event.type === 'door')), [
      [{ type: 'door', colour: 'a', open: true }],
      [],
      [{ type: 'door', colour: 'a', open: false }],
    ]);
  });
});

describe('crates', () => {
  test('a crate is pushed one tile and the actor follows', () => {
    const level = stage(['1o.x']);
    const { state, events } = play(level, ['R']);
    assert.deepEqual(positions(state.actors), [[1, 0]]);
    assert.deepEqual(positions(state.crates), [[2, 0]]);
    assert.deepEqual(events[0], [
      { type: 'push', role: 0, action: 'R', crate: 0, from: [1, 0], to: [2, 0] },
      { type: 'move', role: 0, action: 'R', from: [0, 0], to: [1, 0] },
    ]);
  });

  test('crates can be pushed in every direction, onto plates and marks', () => {
    const level = stage(['..x..', '..o..', '.o1o.', '..o..', '..a..']);
    const cratesAfter = (action) => positions(play(level, [action]).state.crates);
    assert.deepEqual(cratesAfter('U')[0], [2, 0]);
    assert.deepEqual(cratesAfter('L')[1], [0, 2]);
    assert.deepEqual(cratesAfter('R')[2], [4, 2]);
    assert.deepEqual(cratesAfter('D')[3], [2, 4]);
    assert.equal(play(level, ['D']).state.openDoors.a, true);
  });

  const blockedCases = [
    ['a wall', ['1o#x']],
    ['the edge of the stage', ['x..', '.1o']],
    ['another crate (no chain pushing)', ['1oo.x']],
    ['a closed door', ['1oA.x']],
  ];
  for (const [name, map] of blockedCases) {
    test(`a crate is not pushed into ${name}`, () => {
      const level = stage(map);
      const before = initialState(level, 0);
      const { state, events } = play(level, ['R']);
      assert.deepEqual(state.actors, before.actors);
      assert.deepEqual(state.crates, before.crates);
      assert.deepEqual(events[0].map((event) => event.type), ['bump']);
    });
  }

  test('a crate is not pushed into an actor, and a replaying pusher flubs', () => {
    const level = stage(['1o2.x']);
    const { state, events } = play(level, ['RW']);
    assert.deepEqual(positions(state.actors), [[0, 0], [2, 0]]);
    assert.deepEqual(positions(state.crates), [[1, 0]]);
    assert.deepEqual(events[0], [{ type: 'flub', role: 0, action: 'R', from: [0, 0], to: [1, 0] }]);
    assert.equal(state.actors[0].flubs, 1);
  });

  test('a crate on a plate opens the door and keeps it open', () => {
    const level = parseLevel(crateDoor);
    const { state } = play(level, ['R', 'R', 'D', 'W']);
    assert.deepEqual(positions(state.crates), [[4, 1]]);
    assert.equal(state.openDoors.a, true);
    assert.ok(isDoorOpen(level, state, 5, 2));
  });

  test('a crate goes through an open door, holds it open, and can be pushed out again', () => {
    const level = stage(['#######', '#1oA.x#', '#2a...#', '#######']);
    const inDoorway = play(level, ['WR', 'RW', 'WR']);
    assert.deepEqual(positions(inDoorway.state.crates), [[3, 1]]);
    assert.equal(inDoorway.state.openDoors.a, false);
    assert.ok(isDoorOpen(level, inDoorway.state, 3, 1));
    const pushedOut = play(level, ['WR', 'RW', 'WR', 'RW']);
    assert.deepEqual(positions(pushedOut.state.crates), [[4, 1]]);
    assert.deepEqual(positions(pushedOut.state.actors)[0], [3, 1]);
  });

  test('a crate on a mark does not cover it', () => {
    const level = stage(['1ox']);
    const { state } = play(level, ['R']);
    assert.deepEqual(positions(state.crates), [[2, 0]]);
    assert.equal(isSolved(level, state, 1), false);
  });

  test('a crate pushed earlier in the beat is in the way of later roles', () => {
    const level = stage(['1o.x', '..2.']);
    const { state, events } = play(level, ['RU']);
    assert.deepEqual(positions(state.crates), [[2, 0]]);
    assert.deepEqual(positions(state.actors), [[1, 0], [2, 1]]);
    assert.equal(events[0].at(-1).type, 'bump');
  });
});

describe('role order', () => {
  test('two actors aiming at the same tile: the earlier role gets it', () => {
    const level = stage(['1.2', '.x.']);
    const live = play(level, ['RL']);
    assert.deepEqual(positions(live.state.actors), [[1, 0], [2, 0]]);
    assert.deepEqual(live.events[0].map((event) => event.type), ['move', 'bump']);
    const replaying = play(level, ['RL'], -1);
    assert.deepEqual(replaying.events[0].map((event) => event.type), ['move', 'flub']);
    assert.equal(replaying.state.actors[1].flubs, 1);
  });

  test('two actors trying to swap places both stay put', () => {
    const level = stage(['12.x']);
    const { state, events } = play(level, ['RL']);
    assert.deepEqual(positions(state.actors), [[0, 0], [1, 0]]);
    assert.deepEqual(events[0].map((event) => [event.type, event.role]), [['flub', 0], ['bump', 1]]);
  });

  test('an earlier role cannot follow into a tile a later role is about to leave', () => {
    const level = stage(['12.x']);
    const { state } = play(level, ['RR']);
    assert.deepEqual(positions(state.actors), [[0, 0], [2, 0]]);
    assert.equal(state.actors[0].flubs, 1);
  });

  test('a later role can follow into a tile an earlier role has just left', () => {
    const level = stage(['21.x']);
    const { state } = play(level, ['RR']);
    assert.deepEqual(positions(state.actors), [[2, 0], [1, 0]]);
    assert.equal(totalFlubs(state), 0);
  });
});

describe('flubs', () => {
  const level = stage(['#1.2..x#'], 4);

  test('a blocked replaying role flubs and carries on with its script from where it is', () => {
    const { states, events, flubs } = runTake(level, ['RRRR', 'WWRR']);
    assert.deepEqual(states.map((state) => positions(state.actors)[0]), [
      [1, 0], [2, 0], [2, 0], [2, 0], [3, 0],
    ]);
    assert.deepEqual(positions(states[4].actors), [[3, 0], [5, 0]]);
    assert.deepEqual(events[1], [{ type: 'flub', role: 0, action: 'R', from: [2, 0], to: [3, 0] }]);
    assert.equal(states[4].actors[0].flubs, 2);
    assert.equal(states[4].actors[1].flubs, 0);
    assert.equal(flubs, 2);
  });

  test('waits are never flubs, even when boxed in', () => {
    const boxed = stage(['#1#x', '####']);
    assert.equal(play(boxed, ['W', 'W'], -1).state.actors[0].flubs, 0);
  });

  test('the same bump is a flub only for a replaying role', () => {
    const wall = stage(['1#x']);
    assert.equal(play(wall, ['R']).state.actors[0].flubs, 0);
    assert.equal(play(wall, ['R'], -1).state.actors[0].flubs, 1);
  });
});

describe('runTake', () => {
  const level = parseLevel(door);

  test('returns one state per beat plus the initial one, and events per beat', () => {
    const { states, events, flubs } = runTake(level, door.solution);
    assert.equal(states.length, 6);
    assert.equal(events.length, 5);
    assert.deepEqual(states.map((state) => state.beat), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(states[0], initialState(level, 1));
    assert.equal(flubs, 0);
  });

  test('roles after the live one are not on stage', () => {
    const { states } = runTake(level, ['RRRRW']);
    assert.equal(states[0].actors.length, 1);
    assert.deepEqual(positions(states[5].actors), [[2, 1]]);
  });

  test('a partial live script gives the take so far', () => {
    assert.equal(runTake(level, ['RRRRW', '']).states.length, 1);
    const { states, events } = runTake(level, ['RRRRW', 'RW']);
    assert.equal(states.length, 3);
    assert.equal(events.length, 2);
    assert.deepEqual(positions(states[2].actors), [[3, 1], [2, 2]]);
  });

  test('a replaying script that runs out waits', () => {
    const { states } = runTake(level, ['R', 'RWW']);
    assert.deepEqual(positions(states[3].actors), [[2, 1], [2, 2]]);
  });

  test('rejects malformed scripts', () => {
    assert.throws(() => runTake(level, []), /Expected 1\.\.2 scripts/);
    assert.throws(() => runTake(level, ['W', 'W', 'W']), /Expected 1\.\.2 scripts/);
    assert.throws(() => runTake(level, 'RRRRW'), /Expected 1\.\.2 scripts/);
    assert.throws(() => runTake(level, ['RRXRW']), /Script 1 may only contain/);
    assert.throws(() => runTake(level, ['RRRRW', 'WWWWWW']), /Script 2 is longer than 5 beats/);
  });
});

describe('isSolved and verifySolution', () => {
  test('solved needs every mark covered and every role on stage', () => {
    const level = parseLevel(duet);
    const done = play(level, ['RR', 'RR']).state;
    assert.equal(isSolved(level, done, 2), true);
    assert.equal(isSolved(level, play(level, ['RR', 'RW']).state, 2), false);
    const oneRole = stage(['1x2']);
    const covered = step(oneRole, initialState(oneRole, 0), 'R').state;
    assert.equal(isSolved(oneRole, covered, 1), false);
  });

  test('extra roles need not stand on marks', () => {
    const level = parseLevel(door);
    const { states } = runTake(level, door.solution);
    assert.equal(isSolved(level, states[5], 2), true);
  });

  test('verifySolution replays stored solutions', () => {
    assert.deepEqual(verifySolution(parseLevel(solo), solo.solution), { solved: true, flubs: 0, steps: 2 });
    assert.deepEqual(verifySolution(parseLevel(duet), duet.solution), { solved: true, flubs: 0, steps: 4 });
    assert.deepEqual(verifySolution(parseLevel(door), door.solution), { solved: true, flubs: 0, steps: 5 });
    assert.deepEqual(verifySolution(parseLevel(crateDoor), crateDoor.solution), { solved: true, flubs: 0, steps: 6 });
  });

  test('verifySolution reports flubs and failures', () => {
    const level = parseLevel(door);
    assert.deepEqual(verifySolution(level, ['RRRRW', 'WWWWW']), { solved: false, flubs: 3, steps: 4 });
    assert.deepEqual(verifySolution(level, ['RRRRR', 'RWWWW']), { solved: true, flubs: 1, steps: 6 });
  });

  test('verifySolution is unsolved for incomplete or malformed scripts', () => {
    const level = parseLevel(door);
    const unsolved = { solved: false, flubs: 0, steps: 0 };
    assert.deepEqual(verifySolution(level, ['RRRRW']), unsolved);
    assert.deepEqual(verifySolution(level, ['RRRRW', 'RW']), unsolved);
    assert.deepEqual(verifySolution(level, ['RRRRW', 'RWWW?']), unsolved);
    assert.deepEqual(verifySolution(level, null), unsolved);
  });

  test('countSteps counts non-wait actions', () => {
    assert.equal(countSteps(['RRWW', 'WWWW', 'UDLR']), 6);
    assert.equal(countSteps([]), 0);
    assert.deepEqual([...ACTIONS], ['U', 'D', 'L', 'R', 'W']);
  });
});

describe('determinism and immutability', () => {
  const level = stage(['#######', '#1oA.x#', '#2a...#', '#######']);

  test('step does not mutate its input state', () => {
    const start = deepFreeze(play(level, ['WR']).state);
    const snapshot = structuredClone(start);
    const { state } = step(level, start, 'RL');
    assert.deepEqual(start, snapshot);
    assert.notEqual(state, start);
    assert.notEqual(state.actors, start.actors);
    assert.notEqual(state.crates, start.crates);
    assert.notEqual(state.openDoors, start.openDoors);
  });

  test('a blocked beat still returns a fresh state', () => {
    const start = deepFreeze(initialState(level, 1));
    const { state } = step(level, start, 'LL');
    assert.equal(start.actors[0].flubs, 0);
    assert.equal(state.actors[0].flubs, 1);
  });

  test('the same inputs give deep-equal outputs', () => {
    const scripts = ['RRRRLLUD', 'RWWRLWUD'];
    assert.deepEqual(runTake(level, scripts), runTake(level, scripts));
    const start = initialState(level, 1);
    assert.deepEqual(step(level, start, 'RR'), step(level, start, 'RR'));
  });

  test('runTake does not mutate its scripts', () => {
    const scripts = deepFreeze(['RRRR', 'RWWW']);
    runTake(level, scripts);
    assert.deepEqual(scripts, ['RRRR', 'RWWW']);
  });
});
