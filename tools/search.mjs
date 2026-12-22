#!/usr/bin/env node
/**
 * Command-line solution finder for scene designers.
 *
 *   node tools/search.mjs <levels-file> [scene-id] [options]
 *
 * The file is an ES module exporting a level definition or an array of them (default or
 * named export). Options: --max-nodes N, --min-steps, --require-flub, --forbid-flub,
 * --count N.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseLevel } from '../src/core/level.js';
import { verifySolution } from '../src/core/sim.js';
import { solve } from './solver.mjs';

const USAGE = `Usage: node tools/search.mjs <levels-file> [scene-id] [options]
  --max-nodes N    budget of simulated beats (default 2000000)
  --min-steps      prefer the fewest non-wait actions (default: fewest flubs first)
  --require-flub   only accept solutions with at least one flub
  --forbid-flub    only accept solutions with no flub
  --count N        also count distinct solved endings, up to N`;

function parseArgs(argv) {
  const args = { positional: [], options: {}, showCount: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--min-steps') args.options.minSteps = true;
    else if (arg === '--require-flub') args.options.flub = 'require';
    else if (arg === '--forbid-flub') args.options.flub = 'forbid';
    else if (arg === '--max-nodes') args.options.maxNodes = positiveInt(arg, argv[(i += 1)]);
    else if (arg === '--count') {
      args.options.count = positiveInt(arg, argv[(i += 1)]);
      args.showCount = true;
    } else if (arg.startsWith('--')) throw new Error(`Unknown option ${arg}`);
    else args.positional.push(arg);
  }
  return args;
}

function positiveInt(name, value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} needs a positive integer`);
  return n;
}

async function loadDefs(file) {
  const module = await import(pathToFileURL(resolve(file)).href);
  return Object.values(module)
    .flat()
    .filter((value) => value && typeof value === 'object' && Array.isArray(value.map));
}

function pickDef(defs, id) {
  if (id === undefined && defs.length === 1) return defs[0];
  const def = defs.find((candidate) => candidate.id === id);
  if (!def) {
    const ids = defs.map((candidate) => candidate.id).join(', ');
    throw new Error(`Scene ${id ?? '(none given)'} not found. Scenes in file: ${ids}`);
  }
  return def;
}

function report(level, result, showCount) {
  const budget = result.exhaustive ? 'exhaustive' : 'budget hit, not exhaustive';
  const lines = [`Scene ${level.id}: ${level.roles} role(s), ${level.beats} beats`];
  if (result.solved) {
    const check = verifySolution(level, result.scripts);
    result.scripts.forEach((script, role) => lines.push(`  role ${role + 1}: ${script}`));
    lines.push(`  flubs: ${result.flubs}  steps: ${result.steps}  verified: ${check.solved}`);
  } else {
    lines.push('  no solution found');
  }
  if (showCount) lines.push(`  distinct solved endings: ${result.endings}`);
  lines.push(`  nodes: ${result.nodes} (${budget})`);
  return lines.join('\n');
}

async function main() {
  const { positional, options, showCount } = parseArgs(process.argv.slice(2));
  if (positional.length === 0) throw new Error(USAGE);
  const level = parseLevel(pickDef(await loadDefs(positional[0]), positional[1]));
  const result = solve(level, options);
  console.log(report(level, result, showCount));
  process.exitCode = result.solved ? 0 : 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
