import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseLevel } from '../src/core/level.js';
import { verifySolution } from '../src/core/sim.js';
import { solve } from '../tools/solver.mjs';
import { crateDoor, door, duet, relay, solo, walledOff } from './fixtures/levels.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/levels.js', import.meta.url));
const SEARCH = fileURLToPath(new URL('../tools/search.mjs', import.meta.url));

/** Solves a fixture and checks the answer against the simulation itself. */
function solveChecked(def, options) {
  const level = parseLevel(def);
  const result = solve(level, options);
  if (result.solved) {
    const { solved, flubs, steps } = verifySolution(level, result.scripts);
    assert.deepEqual({ solved, flubs, steps }, { solved: true, flubs: result.flubs, steps: result.steps });
  }
  return result;
}

describe('solve', () => {
  test('finds the shortest walk for a single role', () => {
    const result = solveChecked(solo, { minSteps: true });
    assert.deepEqual(result.scripts, ['RRWW']);
    assert.equal(result.steps, 2);
    assert.equal(result.flubs, 0);
    assert.equal(result.exhaustive, true);
    assert.equal(result.endings, 1);
  });

  test('solves a scene that needs a plate held for a door', () => {
    const result = solveChecked(door, { minSteps: true });
    assert.equal(result.solved, true);
    assert.deepEqual(result.scripts, door.solution);
    assert.equal(result.steps, 5);
    assert.equal(result.flubs, 0);
  });

  test('solves a scene where a crate holds the plate', () => {
    const result = solveChecked(crateDoor);
    assert.deepEqual(result.scripts, crateDoor.solution);
    assert.equal(result.steps, 6);
  });

  test('solves a two-role scene and counts its distinct endings', () => {
    const result = solveChecked(duet);
    assert.deepEqual(result.scripts, duet.solution);
    assert.equal(result.endings, 2);
    assert.equal(solveChecked(duet, { count: 1 }).endings, 1);
  });

  test('solves a three-role relay', () => {
    const result = solveChecked(relay, { minSteps: true });
    assert.deepEqual(result.scripts, relay.solution);
    assert.equal(result.steps, 8);
    assert.equal(result.exhaustive, true);
  });

  test('can require or forbid a flub', () => {
    const withFlub = solveChecked(duet, { flub: 'require' });
    assert.equal(withFlub.solved, true);
    assert.equal(withFlub.flubs, 1);
    assert.equal(withFlub.steps, 5);
    const clean = solveChecked(duet, { flub: 'forbid' });
    assert.equal(clean.flubs, 0);
    assert.deepEqual(clean.scripts, duet.solution);
  });

  test('proves a scene unsolvable when the search is exhaustive', () => {
    const result = solveChecked(walledOff);
    assert.deepEqual(
      { solved: result.solved, scripts: result.scripts, endings: result.endings, exhaustive: result.exhaustive },
      { solved: false, scripts: null, endings: 0, exhaustive: true },
    );
  });

  test('reports when the node budget made the search incomplete', () => {
    const result = solveChecked(relay, { maxNodes: 2000 });
    assert.equal(result.exhaustive, false);
    assert.ok(result.nodes <= 2000);
  });

  test('is deterministic', () => {
    assert.deepEqual(solve(parseLevel(relay)), solve(parseLevel(relay)));
  });
});

describe('search command', () => {
  const run = (...args) => spawnSync(process.execPath, [SEARCH, ...args], { encoding: 'utf8' });

  test('prints scripts, flubs and steps for a scene', () => {
    const { status, stdout } = run(FIXTURES, 'door', '--min-steps', '--count', '50');
    assert.equal(status, 0);
    const lines = stdout.trimEnd().split('\n');
    assert.deepEqual(lines.slice(0, 5), [
      'Scene door: 2 role(s), 5 beats',
      '  role 1: RRRRW',
      '  role 2: RWWWW',
      '  flubs: 0  steps: 5  verified: true',
      '  distinct solved endings: 10',
    ]);
    assert.match(lines[5], /^ {2}nodes: \d+ \(exhaustive\)$/);
  });

  test('accepts flub and budget options', () => {
    assert.match(run(FIXTURES, 'duet', '--require-flub').stdout, /flubs: 1 {2}steps: 5/);
    assert.match(run(FIXTURES, 'duet', '--forbid-flub').stdout, /flubs: 0 {2}steps: 4/);
    assert.match(run(FIXTURES, 'relay', '--max-nodes', '2000').stdout, /budget hit, not exhaustive/);
  });

  test('exits 1 when no solution is found', () => {
    const { status, stdout } = run(FIXTURES, 'walled-off');
    assert.equal(status, 1);
    assert.match(stdout, /no solution found/);
  });

  test('exits 2 with a message on bad input', () => {
    assert.match(run().stderr, /^Usage: /);
    assert.equal(run().status, 2);
    assert.match(run(FIXTURES, 'nope').stderr, /Scene nope not found\. Scenes in file: .*door/);
    assert.match(run(FIXTURES).stderr, /Scene \(none given\) not found/);
    assert.match(run(FIXTURES, 'solo', '--bogus').stderr, /Unknown option --bogus/);
    assert.match(run(FIXTURES, 'solo', '--count', 'x').stderr, /--count needs a positive integer/);
    assert.match(run(FIXTURES, 'solo', '--max-nodes').stderr, /--max-nodes needs a positive integer/);
  });
});
