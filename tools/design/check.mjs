#!/usr/bin/env node
/**
 * Designer's report for scenes:  node tools/design/check.mjs <levels-file> [id ...] [--trace] [--quick]
 * Prints, per scene: stored-solution check, free search (any / min-steps / endings) and,
 * for scenes with `given` scripts, the same with those scripts locked plus the no-flub proof.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseLevel } from '../../src/core/level.js';
import { runTake, verifySolution } from '../../src/core/sim.js'; // runTake: given-take dry run
import { trace } from './trace.mjs';
import { dsolve } from './dsolve.mjs';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [file, ...ids] = args.filter((a) => !a.startsWith('--'));
const module = await import(pathToFileURL(resolve(file)).href);
const defs = Object.values(module).flat().filter((v) => v && typeof v === 'object' && Array.isArray(v.map));

const fmt = (r) =>
  r.solved
    ? `${r.scripts.join(' | ')}  flubs ${r.flubs} steps ${r.steps} endings ${r.endings} nodes ${r.nodes}${r.exhaustive ? '' : ' NOT-EXH'}`
    : `NO SOLUTION nodes ${r.nodes}${r.exhaustive ? '' : ' NOT-EXH'}`;

for (const def of defs) {
  if (ids.length && !ids.includes(def.id)) continue;
  const level = parseLevel(def);
  console.log(`\n== ${def.id} "${def.title}" roles ${level.roles} beats ${level.beats} par ${def.par} ${level.width}x${level.height}${def.improv ? ' IMPROV' : ''}`);
  console.log(def.map.join('\n'));
  if (def.solution) {
    const v = verifySolution(level, def.solution);
    console.log(`stored: solved ${v.solved} flubs ${v.flubs} steps ${v.steps}`);
    if (flags.has('--trace')) console.log(trace(level, def.solution));
  }
  if (flags.has('--quick')) continue;
  const t = Date.now();
  if (!flags.has('--given-only')) {
    console.log('free any   :', fmt(dsolve(level, {})));
    const fm = dsolve(level, { minSteps: true });
    console.log('free min   :', fmt(fm));
    if (flags.has('--endings')) fm.all.forEach((e) => console.log('     ending:', e.scripts.join(' | '), 'flubs', e.flubs, 'steps', e.steps));
  }
  if (def.given) {
    const fixed = def.given;
    const solo = runTake(level, fixed);
    console.log(`given solo flubs: ${solo.flubs}`);
    console.log('given any  :', fmt(dsolve(level, { fixed })));
    const gm = dsolve(level, { fixed, minSteps: true });
    console.log('given min  :', fmt(gm));
    if (flags.has('--endings')) gm.all.forEach((e) => console.log('     ending:', e.scripts.join(' | '), 'flubs', e.flubs, 'steps', e.steps));
    console.log('given clean:', fmt(dsolve(level, { fixed, flub: 'forbid' })));
  }
  console.log(`(${Date.now() - t} ms)`);
}
