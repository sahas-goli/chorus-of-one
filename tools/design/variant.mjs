#!/usr/bin/env node
/** node tools/design/variant.mjs <beats> <row/row/...> [given,given]  — search an ad-hoc map and trace the result */
import { parseLevel } from '../../src/core/level.js';
import { dsolve } from './dsolve.mjs';
import { trace } from './trace.mjs';

const [beats, rows, given] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const level = parseLevel({ id: 'variant', beats: Number(beats), map: rows.split('/') });
const fixed = given ? given.split(',') : [];
const result = dsolve(level, { fixed, minSteps: true });
console.log(result.solved ? result.all.map((e) => `${e.scripts.join(' | ')} flubs ${e.flubs} steps ${e.steps}`).join('\n') : 'no solution', `(nodes ${result.nodes})`);
if (fixed.length) console.log('clean with given locked:', dsolve(level, { fixed, flub: 'forbid' }).solved);
if (result.solved && !process.argv.includes('--quiet')) console.log(trace(level, result.scripts));
