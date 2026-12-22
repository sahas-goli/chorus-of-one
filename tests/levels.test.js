import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_HEIGHT, MAX_ROLES, MAX_WIDTH, parseLevel } from '../src/core/level.js';
import { WAIT, countSteps, runTake, verifySolution } from '../src/core/sim.js';
import { replayFrames } from '../src/core/session.js';
import { LEVELS } from '../src/levels.js';
import { dsolve } from '../tools/design/dsolve.mjs';
import { solve } from '../tools/solver.mjs';

const ACT_SIZES = [6, 8, 10];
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

  test('a perfect run asks for three hundred moves (waits not counted: see tests/outside-review.test.js)', () => {
    const total = LEVELS.reduce((sum, def) => sum + playerSteps(def), 0);
    assert.ok(total >= 300, `only ${total}`);
  });

  test('the four scenes added last are longer for the player than the scene before each of them', () => {
    for (const [id, before] of [['a2s7', 'a2s6'], ['a2s8', 'a2s7'], ['a3s8', 'a3s7'], ['a3s9', 'a3s8']]) {
      assert.ok(playerSteps(scene(id).def) > playerSteps(scene(before).def), `${id}: ${playerSteps(scene(id).def)}`);
      assert.equal(scene(id).level.roles - scene(id).tapes.length, 3, `${id}: three roles to record`);
    }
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

  test('Act III: the stored solution is the exhaustive minimum with the tapes locked, tapes counted', () => {
    for (const { def, level, tapes } of taped) {
      const best = dsolve(level, { fixed: tapes, minSteps: true });
      assert.equal(best.exhaustive, true, def.id);
      assert.equal(best.steps, countSteps(def.solution), def.id);
      if (def.par !== null) assert.equal(best.steps, def.par, def.id);
    }
  });

  test('Acts I and II keep par where a slower solve exists: the par line has a spare beat', () => {
    for (const { def } of scripted) {
      assert.equal(def.par !== null, def.solution.join('').includes(WAIT), def.id);
      if (def.par !== null) assert.equal(countSteps(def.solution), def.par, `${def.id}: stored solution is the par line`);
    }
  });

  test('F13, Act III: par (and so Brisk) is kept only where some solved ending costs more moves', () => {
    const offered = [];
    for (const { def, level, tapes } of taped) {
      const result = dsolve(level, { fixed: tapes, minSteps: true });
      assert.equal(result.exhaustive, true, def.id);
      const spread = result.all.some((ending) => ending.steps > result.steps);
      assert.equal(def.par !== null, spread, `${def.id}: endings cost ${result.all.map((e) => e.steps).join(', ')}`);
      if (spread) offered.push(def.id);
    }
    // Two scenes have slower endings and so offer Brisk in Act III: a3s8 (who goes through
    // which door) and the finale.
    assert.deepEqual(offered, ['a3s8', 'a3s10']);
  });

  test('ribbons on offer: two where there is a par, one elsewhere', () => {
    const total = LEVELS.reduce((sum, def) => sum + (def.par === null ? 1 : 2), 0);
    assert.equal(total, 40);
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
    for (const { def } of later) assert.ok(playerSteps(def) >= 6 && playerSteps(def) <= 20, `${def.id}: ${playerSteps(def)}`);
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

  test('a2s7: the crate cannot stay on a plate, and opening the last door at the first chance shuts the Fool out', () => {
    const { level } = scene('a2s7');
    const all = endings('a2s7');
    assert.equal(all.length, 1);
    for (const final of all) {
      assert.ok(!level.plates.some(([x, y]) => final.crates[0].x === x && final.crates[0].y === y), 'the crate ends off every plate');
    }
    fails('a2s7', ['LWWWLLWWLLLWWW', 'WWWWWWRRRRWWWW', 'LLDDUURRRRRRRW']); // everybody as early as possible
    fails('a2s7', ['LWWWLLWWWWWWWW', 'WWWWWWRRRRWWWW', 'LLDDUURRRRRRRW']); // the crate left on the plate as a doorstop
  });

  test('a2s8: one ending, in billing order; a Fool who pushes the crate on through shuts the Lead out', () => {
    const { level, def } = scene('a2s8');
    const all = endings('a2s8');
    assert.equal(all.length, 1);
    const [lead, rival, fool] = all[0].actors;
    assert.ok(lead.x < rival.x && rival.x < fool.x && lead.y === fool.y);
    // The Fool wedges the crate and goes straight on; The Rival lets The Lead out; the door is shut by then.
    fails('a2s8', ['WWUDWWWDDLLLLL', 'DWDWDLDWWWWWWW', 'WWLLLLLLWWWWWW']);
    // Without the crate there is no way at all: nobody else can reach the dressing-room plate.
    const noCrate = solve(bare(def, { map: def.map.map((row) => row.replace('o', '.')) }));
    assert.deepEqual([noCrate.solved, noCrate.exhaustive], [false, true]);
    assert.equal(level.roles, 3);
  });

  test('a3s8: the tape wedges the crate in both endings; racing for the door without stopping the tape fails', () => {
    const { level, def } = scene('a3s8');
    const all = endings('a3s8');
    assert.equal(all.length, 2, 'The Rival and The Queen can change places');
    const [bx, by] = level.plates.find(([, , colour]) => colour === 'b');
    const [cx, cy] = level.crates[0];
    for (const final of all) {
      assert.deepEqual([final.crates[0].x, final.crates[0].y], [bx, by], 'the crate ends on the far plate');
      assert.deepEqual([final.actors[0].x, final.actors[0].y], [cx, cy], 'the tape ends where the crate stood');
      assert.equal(final.actors[0].flubs, 1);
    }
    fails('a3s8', [...def.given, 'LLLLLLLLWWWWW', 'WWWWWWRWRRRRW', 'WWWWWWWWWWRRR']);
  });

  test('a3s9: whoever stands at the front has to be the highest-numbered role left, and takes the side passage', () => {
    const { def } = scene('a3s9');
    assert.equal(endings('a3s9').length, 1);
    // The Rival runs the errand and The Queen, still at the front, goes in when the door opens: nobody can follow.
    fails('a3s9', [...def.given, 'LUUWDDWLLLLL', 'WLWWWWWWLLLL', 'WWWWWWWLLLLW']);
    const swapped = (from, to) => bare(def, { map: def.map.map((row) => row.replace(from, to)) });
    const solvable = (level) => dsolve(level, { fixed: def.given }).solved;
    assert.equal(solvable(swapped('4.23', '3.24')), true, 'The Fool at the front: The Fool takes the passage');
    assert.equal(solvable(swapped('4.23', '4.32')), false, 'The Fool ahead of The Rival: no way to change places');
    assert.equal(solvable(swapped('4.23', '3.42')), false, 'The Rival at the back: two would have to stand aside');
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

  test('a3s10: several ways to take the bow, and every one needs both tapes to flub', () => {
    const { level, tapes } = scene('a3s10');
    const result = dsolve(level, { fixed: tapes });
    assert.ok(result.all.length > 1, 'more than one way to take the bow');
    for (const ending of result.all) {
      const final = runTake(level, ending.scripts).states.at(-1);
      assert.ok(final.actors[0].flubs >= 1 && final.actors[1].flubs >= 1);
    }
  });
});

describe('nudges (PRD 4.7)', () => {
  const run = (id) => {
    const { def, level } = scene(id);
    const { states, events } = runTake(level, def.solution);
    const at = (beat, role) => [states[beat].actors[role].x, states[beat].actors[role].y];
    const on = (beat, role, [x, y]) => states[beat].actors[role].x === x && states[beat].actors[role].y === y;
    const end = (role) => at(level.beats, role);
    const crate = (beat = level.beats) => [states[beat].crates[0].x, states[beat].crates[0].y];
    /** Beats (1-based) on which a role flubbed. */
    const flubs = (role) => events.flatMap((beat, i) => (beat.some((e) => e.type === 'flub' && e.role === role) ? [i + 1] : []));
    /** First beat after which the role stands on the tile, or -1. */
    const arrives = (role, tile) => states.findIndex((_, beat) => on(beat, role, tile));
    /** First beat after `from` on which the role is no longer on the tile. */
    const leaves = (role, tile, from) => states.findIndex((_, beat) => beat > from && !on(beat, role, tile));
    const plate = (colour, n = 0) => level.plates.filter((p) => p[2] === colour)[n].slice(0, 2);
    const door = (colour, n = 0) => level.doors.filter((d) => d[2] === colour)[n].slice(0, 2);
    return { def, level, states, events, at, on, end, crate, flubs, arrives, leaves, plate, door };
  };

  test('every scene has a nudge and a stronger one, short enough to show, in the house wording', () => {
    for (const def of LEVELS) {
      for (const key of ['nudge', 'nudge2']) {
        const text = def[key];
        assert.equal(typeof text, 'string', `${def.id} ${key}`);
        assert.ok(text.length > 30 && text.length <= 215, `${def.id} ${key} is ${text.length} characters`);
        assert.doesNotMatch(text, /tape mark|trunk|\b(he|she|him|her|his|hers)\b/i, `${def.id} ${key}`);
        if (def.act < 3) assert.doesNotMatch(text, /\btapes?\b/i, `${def.id} ${key} mentions tape before Act III`);
        // Nudges are read on touch screens too: they never name a key.
        assert.doesNotMatch(text, /\b(arrow keys?|WASD|Space|Enter|press [A-Z]\b)/, `${def.id} ${key} names a key`);
        assert.notEqual(text, def.hint);
        assert.notEqual(text, def.direction);
      }
      assert.notEqual(def.nudge, def.nudge2, def.id);
    }
  });

  test('from Act II on the first nudge points at the idea and names no role; the second is the explicit one', () => {
    const names = /\bThe (Lead|Rival|Fool|Queen)\b/;
    for (const def of LEVELS.filter((d) => d.act > 1)) {
      assert.doesNotMatch(def.nudge, names, `${def.id}: the first nudge says who does what`);
      // Scenes with more than one role to record name the roles in the second nudge.
      if (def.solution.length - (def.given?.length ?? 0) > 1) assert.match(def.nudge2, names, `${def.id}: the second nudge should say who does what`);
    }
  });

  test('no em dashes in any text the player reads', () => {
    for (const def of LEVELS) {
      for (const key of ['title', 'direction', 'hint', 'hintTouch', 'nudge', 'nudge2']) {
        if (def[key] !== undefined) assert.doesNotMatch(def[key], /\u2014/, `${def.id} ${key}`);
      }
    }
  });

  test('a hint that names keys has a touch twin that does not', () => {
    const keys = /Arrow keys|WASD|\bSpace\b|\b[A-Z] (goes|holds|takes|waits|undoes)\b|\b[Pp]ress (its number|\d)/;
    for (const def of LEVELS) {
      if (def.hint && keys.test(def.hint)) {
        assert.equal(typeof def.hintTouch, 'string', `${def.id} needs hintTouch`);
        assert.doesNotMatch(def.hintTouch, keys, def.id);
        assert.ok(def.hintTouch.length <= 190, def.id);
      } else assert.equal(def.hintTouch, undefined, `${def.id} has a touch hint it does not need`);
    }
  });

  // Each nudge makes claims about its scene. These check the claims against the stored
  // solution (and, where a nudge says something cannot work, against the rules).
  test('a1s1: six steps one way and eight the other; the right-hand way is as the nudge spells it', () => {
    const { level } = scene('a1s1');
    assert.equal(verifySolution(level, ['RRDDLLW']).solved, true);
    fails('a1s1', ['LLDDDRR']);
    assert.equal(verifySolution(bare(scene('a1s1').def, { beats: 8 }), ['LLDDDRRU']).solved, true, 'the long way is eight steps');
  });

  test('a1s2: The Lead waits one beat on the plate, leaves it, and ends on the left mark two steps away', () => {
    const s = run('a1s2');
    const plate = s.plate('a');
    const on = s.arrives(0, plate);
    assert.equal(s.leaves(0, plate, on) - on, 2, 'on the plate for the beat it arrives and one more');
    assert.deepEqual(s.end(0), [plate[0] - 2, plate[1]]);
    assert.ok(s.on(on + 1, 1, s.door('a')), 'The Rival steps into the doorway while The Lead waits');
  });

  test('a1s3: The Lead is first in and takes the lower mark; six steps for The Rival, five for The Lead', () => {
    const s = run('a1s3');
    assert.ok(s.end(0)[1] > s.end(1)[1]);
    assert.deepEqual([countSteps([s.def.solution[0]]), countSteps([s.def.solution[1]])], [5, 6]);
    assert.equal(s.level.beats, 7);
  });

  test('a1s4: The Lead steps into the doorway on the beat after The Rival steps onto the plate', () => {
    const s = run('a1s4');
    const onPlate = s.arrives(1, s.plate('a'));
    assert.equal(s.arrives(0, s.door('a')), onPlate + 1);
    const [px, py] = s.plate('a');
    assert.deepEqual(s.at(0, 1), [px + 1, py], 'the plate is one step from the entrance');
    assert.deepEqual(s.end(1), [px - 1, py], 'and the mark one step beyond');
  });

  test('a1s5: The Rival waits in the first doorway until The Lead is on the second plate, three steps on', () => {
    const s = run('a1s5');
    const [first, second] = [s.plate('a'), s.plate('b')];
    assert.equal(second[0] - first[0], 3);
    const inFirst = s.arrives(1, s.door('a'));
    assert.ok(s.on(inFirst - 1, 0, first), 'The Rival steps in while The Lead is on the first plate');
    const onSecond = s.arrives(0, second);
    assert.ok(s.on(onSecond, 1, s.door('a')), 'still in the first doorway when The Lead arrives');
    assert.equal(s.arrives(1, s.door('b')), onSecond + 1, 'then straight into the second');
  });

  test('a1s6: The Lead never waits; The Rival is first in and leaves the inside plate as The Lead steps into the doorway', () => {
    const s = run('a1s6');
    assert.doesNotMatch(s.def.solution[0], /W/);
    const [outside, inside] = [s.plate('a', 0), s.plate('a', 1)];
    assert.equal(s.arrives(0, outside), 2, 'two steps to the outside plate');
    const leadIn = s.arrives(0, s.door('a'));
    assert.ok(s.arrives(1, s.door('a')) < leadIn);
    assert.equal(s.leaves(1, inside, s.arrives(1, inside)), leadIn);
    assert.ok(s.end(1)[1] > s.end(0)[1], 'The Rival takes the lower mark');
  });

  test('a2s1: The Lead brings the crate to the junction, The Rival pushes it down twice and stops on the lower mark', () => {
    const s = run('a2s1');
    const pushes = (role) => s.events.flat().filter((e) => e.type === 'push' && e.role === role);
    assert.ok(pushes(0).every((e) => e.action === 'R') && pushes(0).length > 0);
    assert.deepEqual(pushes(1).map((e) => e.action), ['D', 'D']);
    const lower = s.level.marks.find(([, y]) => y === Math.max(...s.level.marks.map((m) => m[1])));
    assert.deepEqual(s.end(1), lower);
    assert.deepEqual(s.crate(), [lower[0], lower[1] + 1]);
  });

  test('a2s2: three pushes left put the crate on the lower plate; The Lead holds the upper one and goes in last', () => {
    const s = run('a2s2');
    const pushes = s.events.flat().filter((e) => e.type === 'push');
    assert.deepEqual(pushes.map((e) => `${e.role}${e.action}`), ['1L', '1L', '1L']);
    const [upper, lower] = [s.plate('a', 0), s.plate('a', 1)];
    assert.deepEqual(s.crate(), lower);
    const firstPush = s.events.findIndex((beat) => beat.some((e) => e.type === 'push'));
    assert.ok(s.on(firstPush, 0, upper), 'The Lead is on the upper plate when the crate goes through');
    const through = (role) => s.states.findLastIndex((_, beat) => s.on(beat, role, s.door('a')));
    assert.ok(through(0) > through(1));
  });

  test('a2s3: both roles use the left-hand door, so the crate is on the blue circle plate and The Lead holds the green triangle', () => {
    const s = run('a2s3');
    const [left, second] = [s.door('a'), s.door('b')];
    assert.ok(left[0] < second[0]);
    assert.ok(s.arrives(0, left) > 0 && s.arrives(1, left) > 0, 'both pass the left-hand door');
    assert.equal(s.arrives(0, second), -1, 'only The Rival passes the second');
    assert.deepEqual(s.crate(), s.plate('a'));
    const held = s.arrives(0, s.plate('b'));
    assert.equal(s.leaves(0, s.plate('b'), held), s.arrives(1, second), 'The Lead leaves as The Rival steps into the second doorway');
  });

  test('a2s4: The Lead waits in the doorway and steps out on the beat The Rival, beside the door, steps in', () => {
    const s = run('a2s4');
    const d = s.door('a');
    const leadIn = s.arrives(0, d);
    const leadOut = s.leaves(0, d, leadIn);
    assert.ok(leadOut - leadIn >= 2, 'The Lead waits there');
    assert.deepEqual(s.at(leadOut - 1, 1), [d[0] - 1, d[1]]);
    assert.equal(s.arrives(1, d), leadOut);
  });

  test('a2s5: The Lead does not wait on the plate; The Rival wedges the crate and never goes through', () => {
    const s = run('a2s5');
    const p = s.plate('a');
    const on = s.arrives(0, p);
    assert.equal(s.leaves(0, p, on), on + 1);
    const d = s.door('a');
    assert.ok(s.states.some((state) => state.crates[0].x === d[0] && state.crates[0].y === d[1]), 'the crate stands in the doorway');
    assert.equal(s.arrives(1, d), -1);
    const lower = s.end(0);
    assert.deepEqual(s.crate(), [lower[0] - 1, lower[1]], 'pushed on past the lower mark');
    assert.deepEqual(s.end(1), [s.at(0, 1)[0] - 1, s.at(0, 1)[1]], 'The Rival ends beside the Rival\'s entrance');
  });

  test('a2s6: The Lead steps off the plate on the beat the crate is pushed onto it; The Rival is in first', () => {
    const s = run('a2s6');
    const p = s.plate('a');
    const off = s.leaves(0, p, s.arrives(0, p));
    assert.deepEqual(s.crate(off), p);
    assert.notDeepEqual(s.crate(off - 1), p);
    const through = (role) => s.arrives(role, s.door('a'));
    assert.ok(through(1) < through(0) && through(1) < through(2));
    assert.ok(s.arrives(1, s.plate('b')) <= s.events.findIndex((beat) => beat.some((e) => e.type === 'push')), 'The Rival is on the inside plate before the crate first moves');
    assert.ok(s.end(1)[0] < s.end(0)[0] && s.end(0)[0] < s.end(2)[0], 'The Rival moved along the marks');
  });

  test('a2s7: the crate waits on the plate; The Rival goes in late and reaches the inner plate as The Fool reaches the door', () => {
    const s = run('a2s7');
    const [a, b, c] = ['a', 'b', 'c'].map((colour) => s.plate(colour));
    const crateOn = ([x, y]) => s.states.flatMap((state, beat) => (state.crates[0].x === x && state.crates[0].y === y ? [beat] : []));
    const gate = s.door('a');
    assert.ok(s.on(crateOn(gate)[0] - 1, 2, a), 'The Fool is on the cellar plate when the crate goes through the first door');
    const waits = crateOn(b);
    assert.ok(waits.length >= 5, `the crate stands on the plate for ${waits.length} beats`);
    const rivalIn = s.arrives(1, s.door('b'));
    assert.ok(rivalIn > waits[0] + 1, 'The Rival does not go in at the first chance');
    const onInner = s.arrives(1, c);
    const [dx, dy] = s.door('b');
    assert.deepEqual(s.at(onInner, 2), [dx - 1, dy], 'The Fool is beside the door when The Rival steps onto the inner plate');
    const foolIn = s.arrives(2, s.door('b'));
    assert.ok(s.states[foolIn - 1].openDoors.b, 'the plate is still held down as The Fool steps in');
    assert.equal(s.arrives(0, s.door('c')), s.arrives(1, c) + 2, 'the crate goes through the last door first, The Lead behind it');
    const pocket = [s.end(0)[0] - 1, s.end(0)[1]];
    assert.deepEqual(s.crate(), pocket);
    assert.ok(s.end(1)[0] > s.end(2)[0], 'The Rival, first in, takes the far mark');
  });

  test('W03: a2s7 has a second par solution (the crate in the last doorway, The Lead on the plate), and the nudges allow for it', () => {
    const s = run('a2s7');
    // The sixth review's solution: The Rival goes in early and The Lead holds the plate.
    const other = ['LWWWLLWWLWWWLL', 'WWWWWWRRWWWRRW', 'LLDDWUURRRRRRR'];
    const result = verifySolution(s.level, other);
    assert.deepEqual(result, { solved: true, flubs: 0, steps: s.def.par });
    const { states } = runTake(s.level, other);
    const b = s.plate('b');
    const foolIn = states.findIndex((state) => state.actors[2].x === s.door('b')[0] && state.actors[2].y === s.door('b')[1]);
    assert.deepEqual([states[foolIn - 1].actors[0].x, states[foolIn - 1].actors[0].y], b, 'The Lead, not the crate, holds the plate as The Fool steps in');
    assert.match(s.def.nudge, /the crate, or its pusher/);
    assert.match(s.def.nudge2, /^One way: /);
  });

  test('W06: no text the player reads calls a role lower-numbered or higher-numbered', () => {
    for (const def of LEVELS) {
      for (const key of ['direction', 'hint', 'hintTouch', 'nudge', 'nudge2']) {
        if (def[key] !== undefined) assert.doesNotMatch(def[key], /numbered|ascending/, `${def.id} ${key}`);
      }
    }
  });

  test('X01: Act I teaches re-recording one role as the way to fix an earlier role, with P as the fallback', () => {
    const third = scene('a1s3').def;
    assert.match(third.hint, /To fix an earlier role, press its number \(1 for Role A\) or click it in the role list: only that role is recorded again\. P goes back too, but clears takes\./);
    assert.match(third.hintTouch, /To fix an earlier role, tap it in the role list: only that role is recorded again\. Prev role goes back too, but clears takes\./);
    const fifth = scene('a1s5').def;
    assert.match(fifth.hint, /Press 1 or 2 to record just that role again/);
    assert.match(fifth.hintTouch, /Tap a role in the role list to record just that role again/);
    // No hint teaches the clearing key first any more.
    for (const def of LEVELS) assert.doesNotMatch(`${def.hint ?? ''} ${def.hintTouch ?? ''}`, /clears its take so you can record it again/, def.id);
  });

  test('X05: the scene that has the player walk into a shut door says when a blocked move is a flub, and no stored solution has one that is not on tape', () => {
    assert.match(scene('a1s4').def.hint, /A move still blocked with everyone on stage is a flub\./);
    for (const { def, level, tapes } of scenes) {
      const { events } = replayFrames(level, def.solution);
      const own = events.flat().filter((e) => e.type === 'flub' && e.role >= tapes.length);
      assert.deepEqual(own, [], `${def.id}: nobody the player records is blocked on opening night`);
      assert.equal(events.flat().some((e) => e.type === 'bump'), false, `${def.id}: opening night has no free bumps`);
    }
  });

  test('W09: the scene that teaches coat-tails says that the order of the roles decides who can follow whom', () => {
    const { def } = scene('a2s4');
    assert.match(def.hint, /A later role can step .* as an earlier role steps off it\. Never the other way round\./);
    assert.ok(LEVELS.indexOf(def) < LEVELS.findIndex((d) => d.id === 'a2s8'));
  });

  test('a2s8: two pushers bring the crate to the doorway, The Fool lets The Lead out, and they go through in order', () => {
    const s = run('a2s8');
    const pushes = s.events.flat().filter((e) => e.type === 'push');
    assert.deepEqual([...new Set(pushes.map((e) => `${e.role}${e.action}`))], ['1D', '2L', '0L'], 'down, into the doorway, through');
    const d = s.door('a');
    const wedged = s.states.findIndex((state) => state.crates[0].x === d[0] && state.crates[0].y === d[1]);
    assert.ok(s.on(wedged - 1, 0, s.plate('a')), 'the stage door is open because The Lead is on the plate');
    const leadOut = s.arrives(0, s.door('b'));
    assert.ok(leadOut > wedged && s.on(leadOut - 1, 2, s.plate('b')), 'The Fool is on the plate as The Lead leaves the dressing room');
    const through = [0, 1, 2].map((role) => s.arrives(role, d));
    assert.equal(s.leaves(0, d, through[0]), through[1], 'The Rival steps in as The Lead steps out');
    assert.equal(s.leaves(1, d, through[1]), through[2], 'The Fool steps in as The Rival steps out');
    assert.ok(s.end(0)[0] < s.end(1)[0] && s.end(1)[0] < s.end(2)[0]);
    assert.deepEqual(s.crate(), [s.end(0)[0] - 1, s.end(0)[1]]);
  });

  test('a3s1: up into the corridor on the first beat, the tape loses its next step and stops one tile short', () => {
    const s = run('a3s1');
    assert.equal(s.def.solution[1][0], 'U');
    assert.deepEqual(s.flubs(0), [2]);
    const solo = runTake(s.level, s.def.given).states.at(-1).actors[0];
    assert.deepEqual(s.end(0), [solo.x - 1, solo.y]);
  });

  test('a3s2: the tape loses one step in the top corridor, at the corner, and passes the door while The Fool holds the plate', () => {
    const s = run('a3s2');
    const [beat] = s.flubs(0);
    assert.equal(s.flubs(0).length, 1);
    assert.equal(s.at(beat, 0)[1], s.at(0, 0)[1], 'still in the top corridor');
    const solo = runTake(s.level, s.def.given).states;
    assert.deepEqual(s.at(beat, 1), [solo[beat].actors[0].x, solo[beat].actors[0].y], 'The Rival stands where the tape would have turned');
    const inDoor = s.arrives(0, s.door('a'));
    assert.ok(inDoor > 0 && s.on(inDoor - 1, 2, s.plate('a')));
    assert.equal(s.def.solution[1].at(-1), 'R', 'The Rival steps on to the mark at the end');
  });

  test('a3s3: the tape\'s one lost step is its last along the top, pushing the crate at the wall; the crate ends on the plate', () => {
    const s = run('a3s3');
    const lastRight = s.def.given[0].lastIndexOf('R') + 1;
    assert.deepEqual(s.flubs(0), [lastRight]);
    assert.deepEqual(s.crate(), s.plate('a'));
    const pushers = new Set(s.events.flat().filter((e) => e.type === 'push').map((e) => e.role));
    assert.deepEqual([...pushers].sort(), [0, 1], 'The Rival brings the crate up, the tape carries it');
    assert.ok(s.arrives(2, s.plate('b')) < s.arrives(1, s.door('b')), 'The Fool\'s plate opens The Rival\'s door');
  });

  test('a3s4: one stumble by the lower tape makes the upper tape stumble at the door; then coat-tails', () => {
    const s = run('a3s4');
    assert.equal(s.flubs(1).length, 1);
    assert.equal(s.flubs(0).length, 1);
    assert.ok(s.flubs(1)[0] < s.flubs(0)[0]);
    const d = s.door('a');
    const order = [0, 2, 3].map((role) => s.arrives(role, d));
    assert.ok(order[0] < order[1] && order[1] < order[2], 'the tape, The Fool, The Queen');
    assert.equal(s.leaves(0, d, order[0]), order[1], 'The Fool steps in as the tape steps out');
    assert.equal(s.leaves(2, d, order[1]), order[2], 'The Queen steps in as The Fool steps out');
    assert.ok(s.level.marks.some(([x, y]) => x === s.end(1)[0] && y === s.end(1)[1]), 'the lower tape stops on its mark');
  });

  test('a3s5: the tape finds its door shut once, on its third beat; The Rival is on, off and on the plate', () => {
    const s = run('a3s5');
    assert.deepEqual(s.flubs(0), [3]);
    const p = s.plate('a');
    assert.deepEqual([1, 2, 3].map((beat) => s.on(beat, 1, p)), [true, false, true]);
    assert.ok(s.arrives(2, s.plate('b')) < s.arrives(1, s.door('b')), 'The Fool holds the far plate for The Rival');
  });

  test('a3s6: the tape walks into The Rival on the plate; the second door opens the beat after the tape treads on it', () => {
    const s = run('a3s6');
    const p = s.plate('a');
    const [beat] = s.flubs(0);
    assert.equal(s.flubs(0).length, 1);
    assert.ok(s.on(beat - 1, 1, p), 'The Rival is on the plate when the tape arrives');
    assert.ok(s.on(s.arrives(2, s.door('a', 0)) - 1, 1, p), 'first door: while The Rival is on the plate');
    assert.equal(s.arrives(2, s.door('a', 1)), s.arrives(0, p) + 1, 'second door: the beat after the tape treads on it');
    assert.ok(s.arrives(2, s.plate('b')) < s.arrives(1, s.door('b')));
  });

  test('a3s7: the tape is blocked on its step after the plate and stays there; The Fool is first through and takes the far mark', () => {
    const s = run('a3s7');
    const p = s.plate('a');
    const onPlate = s.arrives(0, p);
    assert.equal(s.flubs(0)[0], onPlate + 1);
    assert.deepEqual(s.end(0), p);
    assert.ok(s.arrives(2, s.door('a', 0)) < s.arrives(1, s.door('a', 0)));
    assert.ok(s.end(2)[0] > s.end(1)[0]);
  });

  test('a3s8: The Queen stops the tape on the plate, the tape wedges the crate, and each door is opened for the next role', () => {
    const s = run('a3s8');
    const [beat] = s.flubs(0);
    assert.equal(s.flubs(0).length, 1);
    assert.ok(s.on(beat - 1, 0, s.plate('a')), 'the tape is standing on the plate when it is stopped');
    const flub = s.events[beat - 1].find((e) => e.type === 'flub');
    assert.ok(s.on(beat - 1, 3, flub.to), 'The Queen is at the corner');
    const pushes = s.events.flat().filter((e) => e.type === 'push');
    assert.deepEqual(pushes.map((e) => `${e.role}${e.action}`), ['0D', '1L', '1L', '1L', '1L']);
    assert.deepEqual(pushes[0].to, s.door('a'), 'the tape pushes the crate into the doorway');
    assert.deepEqual(s.crate(), s.plate('b'));
    const crateDown = s.states.findIndex((state) => state.crates[0].x === s.plate('b')[0] && state.crates[0].y === s.plate('b')[1]);
    assert.ok(s.arrives(2, s.door('b')) > crateDown, 'The Fool goes through once the crate is on the far plate');
    const queenIn = s.arrives(3, s.door('c'));
    assert.ok(s.on(queenIn - 1, 2, s.plate('c')), 'The Fool is on the plate as The Queen steps into the doorway');
  });

  test('a3s9: The Queen stops the tape for one beat, the door opens a beat late, and they go in on one another\'s coat-tails', () => {
    const s = run('a3s9');
    const [beat] = s.flubs(0);
    assert.equal(s.flubs(0).length, 1);
    const flub = s.events[beat - 1].find((e) => e.type === 'flub');
    assert.ok(s.on(beat - 1, 3, flub.to), 'The Queen is the one in the way');
    assert.ok(!s.on(beat + 1, 3, flub.to), 'and for one beat only');
    const solo = runTake(s.level, s.def.given).states;
    const p = s.plate('a');
    const untouched = solo.findIndex((state) => state.actors[0].x === p[0] && state.actors[0].y === p[1]);
    assert.equal(s.arrives(0, p), untouched + 1, 'the tape treads on the plate a beat late');
    const d = s.door('a');
    const order = [1, 2, 3].map((role) => s.arrives(role, d));
    assert.equal(order[0], s.arrives(0, p) + 1, 'The Rival goes in on the one beat the door is open');
    assert.equal(s.leaves(1, d, order[0]), order[1], 'The Fool steps in as The Rival steps out');
    assert.equal(s.leaves(2, d, order[1]), order[2], 'The Queen steps in as The Fool steps out');
    assert.ok(s.level.marks.some(([x, y]) => x === s.end(0)[0] && y === s.end(0)[1]), 'the tape stops on its mark');
    const alone = runTake(s.level, [...s.def.given, s.def.solution[1]]).events.flat();
    assert.ok(alone.some((e) => e.type === 'bump' && e.role === 1), 'recorded alone, The Rival walks into a shut door');
  });

  test('a3s10: one cut-in makes both tapes stumble; The Fool holds the orange plate for The Queen; the crate ends on the pit plate', () => {
    const s = run('a3s10');
    assert.equal(s.flubs(0).length, 1);
    assert.equal(s.flubs(1).length, 1);
    assert.ok(s.flubs(0)[0] < s.flubs(1)[0]);
    const queenIn = s.arrives(3, s.door('c'));
    assert.ok(s.on(queenIn - 1, 2, s.plate('c')), 'The Fool is on the plate as The Queen steps into the doorway');
    assert.deepEqual(s.crate(), s.plate('a'));
    const pushers = s.events.flat().filter((e) => e.type === 'push').map((e) => e.role);
    assert.equal(pushers[0], 2, 'The Fool pushes the crate into the lane');
    assert.ok(pushers.slice(1).every((role) => role === 3), 'The Queen pushes it down');
    assert.ok(s.arrives(2, s.door('a')) > 0, 'and that opens The Fool\'s door');
  });
});
