import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_HEIGHT, MAX_ROLES, MAX_WIDTH, parseLevel } from '../src/core/level.js';
import { WAIT, countSteps, runTake, verifySolution } from '../src/core/sim.js';
import { LEVELS } from '../src/levels.js';
import { dsolve } from '../tools/design/dsolve.mjs';
import { solve } from '../tools/solver.mjs';

const ACT_SIZES = [6, 6, 8];
const bare = (def, changes = {}) => parseLevel({ ...def, given: undefined, solution: undefined, ...changes });
const scenes = LEVELS.map((def) => ({ def, level: bare(def), tapes: def.given ?? [] }));
const taped = scenes.filter(({ def }) => def.improv);
const scripted = scenes.filter(({ def }) => !def.improv);
const scene = (id) => scenes.find(({ def }) => def.id === id);
const playerSteps = (def) => countSteps(def.solution.slice((def.given ?? []).length));

/** The stored solution with every blocked move of a replaying role rewritten as a wait. */
function flubsAsWaits(level, scripts) {
  const { events } = runTake(level, scripts);
  const rewritten = scripts.map((script) => [...script]);
  events.forEach((beat, i) => {
    for (const event of beat) if (event.type === 'flub') rewritten[event.role][i] = WAIT;
  });
  return rewritten.map((actions) => actions.join(''));
}

/** Every distinct solved ending of a scene (tapes locked), as final states. */
function endings(id) {
  const { level, tapes } = scene(id);
  const result = dsolve(level, { fixed: tapes });
  assert.equal(result.exhaustive, true, id);
  return result.all.map(({ scripts }) => runTake(level, scripts).states.at(-1));
}

const fails = (id, scripts) => assert.equal(verifySolution(scene(id).level, scripts).solved, false, id);

describe('scene list', () => {
  test('three acts in play order, ids match positions', () => {
    assert.equal(LEVELS.length, ACT_SIZES.reduce((sum, size) => sum + size, 0));
    assert.equal(new Set(LEVELS.map((def) => def.id)).size, LEVELS.length);
    let index = 0;
    ACT_SIZES.forEach((size, a) => {
      for (let s = 1; s <= size; s += 1) {
        assert.equal(LEVELS[index].act, a + 1);
        assert.equal(LEVELS[index].id, `a${a + 1}s${s}`);
        index += 1;
      }
    });
  });

  test('the shipped definitions parse as they are, tapes included', () => {
    for (const def of LEVELS) assert.doesNotThrow(() => parseLevel(def), def.id);
  });

  test('titles, directions and hints are present and short enough to show', () => {
    for (const def of LEVELS) {
      assert.ok(def.title.length > 0 && def.title.length <= 28, `${def.id} title`);
      assert.ok(def.direction.length > 20 && def.direction.length <= 190, `${def.id} direction`);
      if (def.hint !== undefined) assert.ok(def.hint.length > 20 && def.hint.length <= 190, `${def.id} hint`);
      assert.ok(def.par === null || (Number.isInteger(def.par) && def.par > 0), `${def.id} par`);
    }
  });

  test('wording: marks are never "tape marks", crates are crates, roles have no gender', () => {
    for (const def of LEVELS) {
      const text = `${def.title} ${def.direction} ${def.hint ?? ''}`;
      assert.doesNotMatch(text, /tape mark|trunk|\b(he|she|him|her|his|hers)\b/i, def.id);
      if (def.act < 3) assert.doesNotMatch(text, /\btapes?\b/i, `${def.id} mentions tape before Act III`);
    }
  });

  test('stages fit, have at most four roles and no ragged rows', () => {
    for (const { def, level } of scenes) {
      assert.ok(level.width <= MAX_WIDTH && level.height <= MAX_HEIGHT, `${def.id} size`);
      assert.ok(level.roles >= 1 && level.roles <= MAX_ROLES, `${def.id} roles`);
      assert.ok(def.map.every((row) => row.length === level.width), `${def.id} has ragged rows`);
    }
  });

  test('the second screen already has two roles; the finale has four', () => {
    assert.equal(scenes[0].level.roles, 1);
    assert.equal(scenes[1].level.roles, 2);
    assert.equal(scenes.at(-1).level.roles, 4);
    assert.ok(scenes.slice(0, 11).every(({ level }) => level.roles <= 2));
  });

  test('a perfect run asks for well over two hundred key presses', () => {
    const total = LEVELS.reduce((sum, def) => sum + playerSteps(def), 0);
    assert.ok(total >= 215, `only ${total}`);
  });
});

describe('stored solutions', () => {
  test('every stored solution solves its scene', () => {
    for (const { def, level } of scenes) assert.equal(verifySolution(level, def.solution).solved, true, def.id);
  });

  test('scripted scenes are stored clean; tape scenes are stored with a flub', () => {
    for (const { def, level } of scripted) assert.equal(verifySolution(level, def.solution).flubs, 0, def.id);
    for (const { def, level } of taped) assert.ok(verifySolution(level, def.solution).flubs >= 1, def.id);
  });
});

describe('par', () => {
  test('Acts I and II: par is the exhaustive minimum of non-wait actions (stock solver)', () => {
    for (const { def, level } of scripted) {
      const best = solve(level, { minSteps: true });
      assert.equal(best.exhaustive, true, def.id);
      assert.equal(best.steps, def.par, def.id);
      assert.equal(best.flubs, 0, `${def.id}: the brisk solution is also clean`);
    }
  });

  test('Act III: par is the exhaustive minimum with the tapes locked, tapes counted', () => {
    for (const { def, level, tapes } of taped) {
      const best = dsolve(level, { fixed: tapes, minSteps: true });
      assert.equal(best.exhaustive, true, def.id);
      assert.equal(best.steps, def.par, def.id);
    }
  });

  test('par is kept only where a slower solve exists: the par line has a spare beat', () => {
    for (const { def } of scenes) {
      const mine = def.solution.slice((def.given ?? []).length).join('');
      assert.equal(def.par !== null, mine.includes(WAIT), def.id);
      if (def.par !== null) assert.equal(countSteps(def.solution), def.par, `${def.id}: stored solution is the par line`);
    }
  });
});

describe('tape scenes (Act III)', () => {
  test('all of Act III and nothing else has tapes', () => {
    for (const { def } of scenes) {
      assert.equal(Boolean(def.improv), def.act === 3, def.id);
      assert.equal(Array.isArray(def.given), def.act === 3, def.id);
    }
  });

  test('tapes are the leading roles of the stored solution and leave a role to play', () => {
    for (const { def, level, tapes } of taped) {
      assert.ok(tapes.length >= 1 && tapes.length < level.roles, def.id);
      assert.deepEqual(def.solution.slice(0, tapes.length), tapes, def.id);
    }
  });

  // a3s5's tape was "recorded with the doors propped open": alone it bumps at its shut door.
  test('a tape replays cleanly on its own, except the one taped with the doors open', () => {
    for (const { def, level, tapes } of taped) {
      const blocked = runTake(level, tapes).events.flat().filter((e) => e.type === 'flub' || e.type === 'bump');
      if (def.id === 'a3s5') assert.ok(blocked.length > 0, def.id);
      else assert.deepEqual(blocked, [], def.id);
    }
  });

  test('left alone, the tapes do not finish the scene for you', () => {
    for (const { def, level, tapes } of taped) {
      const idle = [...tapes, ...Array(level.roles - tapes.length).fill(WAIT.repeat(level.beats))];
      assert.equal(verifySolution(level, idle).solved, false, def.id);
    }
  });

  test('with the tapes locked, no scene can be solved without a flub (exhaustive)', () => {
    for (const { def, level, tapes } of taped) {
      const clean = dsolve(level, { fixed: tapes, flub: 'forbid' });
      assert.equal(clean.exhaustive, true, def.id);
      assert.equal(clean.solved, false, def.id);
    }
  });

  test('after the introduction the player records two roles in most scenes and presses at least six keys', () => {
    const later = taped.slice(1);
    const twoRoles = later.filter(({ level, tapes }) => level.roles - tapes.length >= 2);
    assert.ok(twoRoles.length >= later.length - 1);
    assert.ok(playerSteps(taped[0].def) <= 4);
    for (const { def } of later) assert.ok(playerSteps(def) >= 6 && playerSteps(def) <= 16, `${def.id}: ${playerSteps(def)}`);
  });

  test('every tape scene has a spare beat', () => {
    for (const { def, tapes } of taped) {
      const shorter = bare(def, { beats: def.beats - 1 });
      assert.ok(tapes.every((tape) => tape.endsWith(WAIT)), def.id);
      const result = dsolve(shorter, { fixed: tapes.map((tape) => tape.slice(0, -1)) });
      assert.equal(result.solved, true, def.id);
    }
  });

  // PRD 4.5: a blocked move is a wait, so without the lock no flub is ever required.
  test('without the lock, blocked moves rewrite as waits and the scene is solved clean', () => {
    for (const { def, level } of taped) {
      const rewritten = flubsAsWaits(level, def.solution);
      const check = verifySolution(level, rewritten);
      assert.equal(check.solved && check.flubs === 0, true, def.id);
    }
  });
});

describe('the ideas hold', () => {
  const crateOnPlate = (id, colour) => {
    const { level } = scene(id);
    const plates = level.plates.filter(([, , c]) => c === colour);
    for (const final of endings(id)) {
      assert.ok(final.crates.some((crate) => plates.some(([x, y]) => crate.x === x && crate.y === y)), id);
    }
  };

  test('a1s2: a butler who never leaves the plate misses the mark', () => {
    fails('a1s2', ['RWWWW', 'RRRRW']);
  });

  test('a1s3: taking the near mark first shuts the second role out', () => {
    fails('a1s3', ['RRRDWWW', 'RRRRRDD']);
  });

  test('a1s4: one ending only, and a second role that will not hold the plate shuts the first out', () => {
    assert.equal(endings('a1s4').length, 1);
    fails('a1s4', ['RRRRW', 'LLWWW']);
  });

  test('a1s5: the walker has to wait in the first doorway; with a tile between the doors it would not', () => {
    assert.equal(endings('a1s5').length, 1);
    const { level, def } = scene('a1s5');
    const { states } = runTake(level, def.solution);
    const [ax, ay] = level.doors.find(([, , colour]) => colour === 'a');
    const beatsInDoorway = states.filter((state) => state.actors[1].x === ax && state.actors[1].y === ay).length;
    assert.ok(beatsInDoorway >= 2);
  });

  test('a1s6: unsolvable without the inner plate', () => {
    const def = LEVELS.find((d) => d.id === 'a1s6');
    assert.equal(solve(bare(def, { map: def.map.map((row) => row.replace('Aa', 'A.')) })).solved, false);
  });

  test('a2s1: pushing the crate straight through parks it on a mark', () => {
    fails('a2s1', ['RRRWWWW', 'DDDWWWW']);
  });

  test('a2s2, a2s3 and a2s6: every solved ending has the crate on the a plate', () => {
    crateOnPlate('a2s2', 'a');
    crateOnPlate('a2s3', 'a');
    crateOnPlate('a2s6', 'a');
  });

  test('a2s4: only tailgating works, and only behind the lower-numbered role', () => {
    const { level, def } = scene('a2s4');
    assert.equal(endings('a2s4').length, 2, 'who takes which mark');
    fails('a2s4', ['RRRRRWWWW', 'RWRRRRRDW']); // the leader walks straight through
    fails('a2s4', ['RRRWWRRWW', 'RRRRRRRRR']); // the holder leaves the plate a beat early
    assert.equal(solve(bare(def, { map: def.map.map((row) => row.replace('2a1', '1a2')) })).solved, false);
    assert.equal(level.roles, 2);
  });

  test('a2s5: without the wedge, or with a mistimed one, the door is shut on arrival', () => {
    fails('a2s5', ['LLLLLLW', 'WWWWWWW']);
    fails('a2s5', ['LLLLLLW', 'WDULWWW']);
    assert.equal(endings('a2s5').length, 1);
  });

  test('a3s1: following the tape instead of cutting in front of it changes nothing', () => {
    fails('a3s1', ['RRRRRRW', 'WWURRUW']);
    fails('a3s1', ['RRRRRRW', 'UWRRUWW']);
  });

  test('a3s4: both of you need the stumble; crossing behind fixes neither tape', () => {
    const { def } = scene('a3s4');
    fails('a3s4', [...def.given, 'WWUUURWRUU', 'WWWUUUUWRR']);
  });

  test('a3s7: the tape ends the scene standing on the plate', () => {
    const { level } = scene('a3s7');
    const [px, py] = level.plates[0];
    for (const final of endings('a3s7')) assert.deepEqual([final.actors[0].x, final.actors[0].y], [px, py]);
  });

  test('a3s8: several ways to take the bow, and every one needs both tapes to flub', () => {
    const { level, tapes } = scene('a3s8');
    const result = dsolve(level, { fixed: tapes });
    assert.ok(result.all.length > 1, 'more than one way to take the bow');
    for (const ending of result.all) {
      const final = runTake(level, ending.scripts).states.at(-1);
      assert.ok(final.actors[0].flubs >= 1 && final.actors[1].flubs >= 1);
    }
  });
});
