#!/usr/bin/env node
/**
 * Solver evidence for docs/SCENES.md:  node tools/design/evidence.mjs [--json]
 * Free search uses the stock solver (tools/solver.mjs); "locked" rows use dsolve with the
 * scene's given scripts held fixed.
 */
import { parseLevel } from '../../src/core/level.js';
import { verifySolution } from '../../src/core/sim.js';
import { LEVELS } from '../../src/levels.js';
import { solve } from '../solver.mjs';
import { dsolve } from './dsolve.mjs';

const rows = [];
for (const def of LEVELS) {
  const level = parseLevel(def);
  const t = Date.now();
  const stored = verifySolution(level, def.solution);
  const free = solve(level, { minSteps: true, count: 200 });
  const clean = solve(level, { flub: 'forbid' });
  const row = {
    id: def.id, roles: level.roles, beats: level.beats, par: def.par,
    stored: `${stored.solved ? 'ok' : 'FAIL'} f${stored.flubs} s${stored.steps}`,
    freeMin: free.solved ? free.steps : '-', freeEndings: free.endings, freeNodes: free.nodes, freeExh: free.exhaustive,
    freeClean: clean.solved ? 'solvable' : 'unsolvable', cleanExh: clean.exhaustive,
  };
  if (def.given) {
    const fixed = def.given;
    const locked = dsolve(level, { fixed, minSteps: true });
    const lockedClean = dsolve(level, { fixed, flub: 'forbid' });
    Object.assign(row, {
      lockedMin: locked.solved ? locked.steps : '-', lockedFlubs: locked.flubs, lockedEndings: locked.endings,
      lockedNodes: locked.nodes, lockedExh: locked.exhaustive,
      lockedClean: lockedClean.solved ? 'solvable' : 'unsolvable', lockedCleanNodes: lockedClean.nodes, lockedCleanExh: lockedClean.exhaustive,
    });
  }
  row.ms = Date.now() - t;
  rows.push(row);
  console.error(JSON.stringify(row));
}
if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 1));
