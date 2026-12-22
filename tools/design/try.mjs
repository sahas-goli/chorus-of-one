#!/usr/bin/env node
/** node tools/design/try.mjs <id> [beats=N] [script1,script2,...]  — search or trace a scene from src/levels.js */
import { parseLevel } from '../../src/core/level.js';
import { verifySolution } from '../../src/core/sim.js';
import { LEVELS } from '../../src/levels.js';
import { dsolve } from './dsolve.mjs';
import { trace } from './trace.mjs';

const [id, ...rest] = process.argv.slice(2);
const def = { ...LEVELS.find((l) => l.id === id) };
let scripts = null;
for (const arg of rest) {
  if (arg.startsWith('beats=')) def.beats = Number(arg.slice(6));
  else scripts = arg.split(',');
}
def.solution = undefined;
const tapes = def.given ?? [];
def.given = undefined;
const level = parseLevel(def);
if (!scripts) {
  const fixed = tapes.map((s) => s.slice(0, def.beats).padEnd(def.beats, 'W'));
  const result = dsolve(level, { fixed, minSteps: true });
  console.log(result.solved ? result.all.map((e) => `${e.scripts.join(' | ')} flubs ${e.flubs} steps ${e.steps}`).join('\n') : 'no solution');
  scripts = result.scripts;
}
if (scripts) {
  console.log(verifySolution(level, scripts));
  console.log(trace(level, scripts));
}
