import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_HEIGHT, MAX_ROLES, MAX_WIDTH, parseLevel } from '../src/core/level.js';
import { WAIT, countSteps, runTake, verifySolution } from '../src/core/sim.js';
import { LEVELS } from '../src/levels.js';
import { dsolve } from '../tools/design/dsolve.mjs';
import { solve } from '../tools/solver.mjs';

const scenes = LEVELS.map((def) => ({ def, level: parseLevel(def) }));
const improv = scenes.filter(({ def }) => def.improv);
const scripted = scenes.filter(({ def }) => !def.improv);
const byId = (id) => scenes.find(({ def }) => def.id === id).level;

/** The stored solution with every blocked move of a replaying role rewritten as a wait. */
function flubsAsWaits(level, scripts) {
  const { events } = runTake(level, scripts);
  const rewritten = scripts.map((script) => [...script]);
  events.forEach((beat, i) => {
    for (const event of beat) if (event.type === 'flub') rewritten[event.role][i] = WAIT;
  });
  return rewritten.map((actions) => actions.join(''));
}

describe('scene list', () => {
  test('eighteen scenes with unique ids, three acts of six, in play order', () => {
    assert.equal(LEVELS.length, 18);
    assert.equal(new Set(LEVELS.map((def) => def.id)).size, 18);
    LEVELS.forEach((def, index) => {
      const act = Math.floor(index / 6) + 1;
      assert.equal(def.act, act, def.id);
      assert.equal(def.id, `a${act}s${(index % 6) + 1}`);
    });
  });

  test('every scene has a title, a one-sentence direction and well-formed optional fields', () => {
    for (const def of LEVELS) {
      assert.ok(def.title.length > 0 && def.title.length <= 28, `${def.id} title`);
      assert.ok(def.direction.length > 20 && def.direction.length <= 170, `${def.id} direction`);
      if (def.hint !== undefined) assert.ok(def.hint.length > 20 && def.hint.length <= 190, `${def.id} hint`);
      assert.ok(Number.isInteger(def.par) && def.par > 0, `${def.id} par`);
    }
  });

  test('every scene parses, fits the stage and has at most four roles', () => {
    for (const { def, level } of scenes) {
      assert.ok(level.width <= MAX_WIDTH && level.height <= MAX_HEIGHT, `${def.id} size`);
      assert.ok(level.roles >= 1 && level.roles <= MAX_ROLES, `${def.id} roles`);
      assert.ok(def.map.every((row) => row.length === level.width), `${def.id} has ragged rows`);
    }
  });

  test('most stages are small and three and four roles arrive late', () => {
    const small = scenes.filter(({ level }) => level.width <= 8 && level.height <= 6);
    assert.ok(small.length > scenes.length / 2, `only ${small.length} scenes fit 8x6`);
    assert.ok(scenes.slice(0, 11).every(({ level }) => level.roles <= 2));
    assert.equal(byId('a2s6').roles, 3);
    assert.equal(byId('a3s6').roles, 4);
  });
});

describe('stored solutions', () => {
  test('every stored solution solves its scene', () => {
    for (const { def, level } of scenes) {
      assert.equal(verifySolution(level, def.solution).solved, true, def.id);
    }
  });

  test('scripted scenes are stored clean; improv scenes are stored with a flub', () => {
    for (const { def, level } of scripted) assert.equal(verifySolution(level, def.solution).flubs, 0, def.id);
    for (const { def, level } of improv) assert.ok(verifySolution(level, def.solution).flubs >= 1, def.id);
  });

  test('par never exceeds the stored solution, so the Brisk ribbon is reachable', () => {
    for (const { def } of scenes) assert.ok(def.par <= countSteps(def.solution), def.id);
  });
});

describe('par', () => {
  test('scripted scenes: par is the exhaustive minimum of non-wait actions', () => {
    for (const { def, level } of scripted) {
      const best = solve(level, { minSteps: true });
      assert.equal(best.exhaustive, true, def.id);
      assert.equal(best.steps, def.par, def.id);
      assert.equal(best.flubs, 0, `${def.id}: the brisk solution is also clean`);
    }
  });

  test('improv scenes: par is the exhaustive minimum with the given takes locked', () => {
    for (const { def, level } of improv) {
      const best = dsolve(level, { fixed: def.given, minSteps: true });
      assert.equal(best.exhaustive, true, def.id);
      assert.equal(best.steps, def.par, def.id);
    }
  });
});

describe('improv scenes (Act III)', () => {
  test('all of Act III and nothing else is improv, and only improv scenes have given takes', () => {
    for (const { def } of scenes) {
      assert.equal(Boolean(def.improv), def.act === 3, def.id);
      assert.equal(Array.isArray(def.given), def.act === 3, def.id);
    }
  });

  test('given takes are the leading roles of the stored solution and leave a role to play', () => {
    for (const { def, level } of improv) {
      assert.ok(def.given.length >= 1 && def.given.length < level.roles, def.id);
      assert.deepEqual(def.solution.slice(0, def.given.length), def.given, def.id);
    }
  });

  // a3s5's tape was "recorded with the doors propped open": alone it bumps at its shut door.
  test('a given take replays cleanly on its own, except the one taped with the doors open', () => {
    for (const { def, level } of improv) {
      const { events } = runTake(level, def.given);
      const blocked = events.flat().filter((event) => event.type === 'flub' || event.type === 'bump');
      if (def.id === 'a3s5') assert.ok(blocked.length > 0, def.id);
      else assert.deepEqual(blocked, [], def.id);
    }
  });

  test('s2 to s6 ask for six to fourteen actions from the player; s1 stays short', () => {
    for (const { def } of improv) {
      const mine = countSteps(def.solution.slice(def.given.length));
      if (def.id === 'a3s1') assert.ok(mine <= 3, def.id);
      else assert.ok(mine >= 6 && mine <= 14, `${def.id}: ${mine}`);
    }
  });

  test('left alone, the given takes do not finish the scene for you', () => {
    for (const { def, level } of improv) {
      const idle = [...def.given, ...Array(level.roles - def.given.length).fill(WAIT.repeat(level.beats))];
      assert.equal(verifySolution(level, idle).solved, false, def.id);
    }
  });

  test('with the given takes locked, no scene can be solved without a flub (exhaustive)', () => {
    for (const { def, level } of improv) {
      const clean = dsolve(level, { fixed: def.given, flub: 'forbid' });
      assert.equal(clean.exhaustive, true, def.id);
      assert.equal(clean.solved, false, def.id);
    }
  });

  test('with the given takes locked, each scene has one solved ending', () => {
    for (const { def, level } of improv) {
      assert.equal(dsolve(level, { fixed: def.given }).endings, 1, def.id);
    }
  });

  /*
   * Why the lock is needed. A blocked move changes nothing, so in the final run it is the
   * same as a wait. If the player may re-record every role, any solution with flubs can be
   * rewritten as one without, and no scene can "require" a flub under the rules of PRD 4.
   */
  test('without the lock a flub is never required: blocked moves rewrite as waits', () => {
    for (const { def, level } of improv) {
      const rewritten = flubsAsWaits(level, def.solution);
      assert.deepEqual(verifySolution(level, rewritten), {
        solved: true,
        flubs: 0,
        steps: countSteps(rewritten),
      }, def.id);
    }
  });
});

describe('the ideas hold: naive play fails', () => {
  const fails = (id, scripts) => assert.equal(verifySolution(byId(id), scripts).solved, false, id);

  test('a1s3: taking the near mark first shuts the second role out', () => {
    fails('a1s3', ['RRRDWWW', 'RRRRRDD']);
  });

  test('a1s4: a butler who never leaves the plate misses his mark', () => {
    fails('a1s4', ['RWWWW', 'RRRRW']);
  });

  test('a1s5: the lead cannot swap jobs, and a second role that will not hold the plate shuts her out', () => {
    const result = solve(byId('a1s5'), { count: 50 });
    assert.equal(result.exhaustive, true);
    assert.equal(result.endings, 1);
    assert.match(result.scripts[0], /^W*RRRRW*$/);
    fails('a1s5', ['RRRRW', 'LLWWW']);
  });

  test('a1s6 needs both plates', () => {
    const quick = solve(byId('a1s6'), { minSteps: true, count: 50 });
    assert.equal(quick.endings, 2, 'the two endings differ only in who takes which mark');
    const noInnerPlate = parseLevel({ ...LEVELS[5], map: LEVELS[5].map.map((row) => row.replace('Aa', 'A.')), solution: undefined });
    assert.equal(solve(noInnerPlate).solved, false);
  });

  test('a2s6: the crate is strictly required: every solved ending has it on the plate', () => {
    const room = byId('a2s6');
    const [px, py] = room.plates.find(([, , colour]) => colour === 'a');
    const result = dsolve(room, {});
    assert.equal(result.exhaustive, true);
    assert.ok(result.all.length >= 1);
    for (const ending of result.all) {
      const { states } = runTake(room, ending.scripts);
      const final = states[states.length - 1];
      assert.ok(final.crates.some((crate) => crate.x === px && crate.y === py));
    }
  });

  test('a2s2: pushing the crate straight through parks it on a mark', () => {
    fails('a2s2', ['RRRWWWW', 'DDDWWWW']);
  });

  test('a2s4: only tailgating works: the leader must pause in the doorway and the holder must hold', () => {
    const level = byId('a2s4');
    const result = solve(level, { count: 50 });
    assert.equal(result.exhaustive, true);
    assert.equal(result.endings, 2, 'who takes which mark');
    fails('a2s4', ['RRRRRWWWW', 'RWRRRRRDW']); // the leader walks straight through
    fails('a2s4', ['RRRWWRRWW', 'RRRRRRRRR']); // the holder leaves the plate a beat early
    const swapped = parseLevel({ ...LEVELS[9], map: LEVELS[9].map.map((row) => row.replace('2a1', '1a2')), solution: undefined });
    assert.equal(solve(swapped).solved, false, 'a higher-numbered leader cannot be tailgated');
  });

  test('a2s5: without the wedge the door is shut when she arrives', () => {
    fails('a2s5', ['LLLLLL', 'WWWWWW']);
    fails('a2s5', ['LLLLLL', 'WDULWW']);
  });

  test('a3s1: crossing behind the tape, or dawdling in front of it, is no good', () => {
    fails('a3s1', ['RRRRRD', 'WWUUWW']);
    fails('a3s1', ['RRRRRD', 'UWUWWW']);
  });

  test('a3s3: a crate that reaches the lane after the tape has passed is no use', () => {
    fails('a3s3', ['WWWWRRRRRRDW', 'RDRWWWWUUDDW', 'WWWWWWWWWRRW']);
  });

  test('a3s4: crossing behind the lower tape fixes neither, and the door never opens for you', () => {
    fails('a3s4', ['RRWRRRRW', 'RRRRRWWW', 'WWUUURRU']);
  });

  test('a3s5: a plate held without the blink lets the tape overshoot; no early hold strands the partner', () => {
    fails('a3s5', ['RRRRRRWW', 'RWWRWRRR', 'WRRRRWWR']);
    fails('a3s5', ['RRRRRRWW', 'WWRRWRRR', 'WRRRRWWR']);
  });
});
