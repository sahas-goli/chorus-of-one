#!/usr/bin/env node
/** For each scene: the fewest beats at which it is still solvable (given scripts locked). */
import { parseLevel } from '../../src/core/level.js';
import { LEVELS } from '../../src/levels.js';
import { dsolve } from './dsolve.mjs';

const only = process.argv.slice(2);
for (const def of LEVELS) {
  if (only.length && !only.includes(def.id)) continue;
  let min = def.beats;
  for (let beats = def.beats; beats >= 4; beats -= 1) {
    const fixed = (def.given ?? []).map((s) => s.slice(0, beats));
    if ((def.given ?? []).some((s) => /[^W]/.test(s.slice(beats)))) break;
    const level = parseLevel({ ...def, beats, given: undefined, solution: undefined });
    if (!dsolve(level, { fixed }).solved) break;
    min = beats;
  }
  console.log(`${def.id} beats ${def.beats} min ${min} slack ${def.beats - min}`);
}
