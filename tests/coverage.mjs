#!/usr/bin/env node
/**
 * `npm run coverage`: runs the unit tests with Node's built-in coverage over ALL of src/
 * and saves the report table to docs/coverage/coverage.txt.
 *
 * Node only lists files that the tests load. Files that need a real DOM are therefore
 * absent from its table; this script lists them underneath with their line counts, so the
 * report says plainly what the unit tests do not reach (see docs/coverage/README.md).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'docs', 'coverage', 'coverage.txt');

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.js') ? [path] : [];
  });
}

const tests = readdirSync(join(ROOT, 'tests')).filter((name) => name.endsWith('.test.js')).map((name) => join('tests', name));
const run = spawnSync(
  process.execPath,
  ['--test', '--experimental-test-coverage', '--test-coverage-include=src/**/*.js', '--test-reporter=tap', ...tests],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const output = run.stdout ?? '';
const start = output.indexOf('# start of coverage report');
const end = output.indexOf('# end of coverage report');
const summary = output.split('\n').filter((line) => /^# (tests|suites|pass|fail|cancelled|skipped|todo) /.test(line));
if (start < 0 || end < 0) {
  process.stdout.write(output);
  process.stderr.write(run.stderr ?? '');
  console.error('No coverage report was produced.');
  process.exit(run.status || 1);
}
const table = output.slice(start, end + '# end of coverage report'.length);
const all = sourceFiles(join(ROOT, 'src')).map((path) => relative(ROOT, path).split('\\').join('/')).sort();
const listed = new Set();
const stack = [];
for (const line of table.split('\n')) {
  const match = /^# ( *)([^ |]+) +\|/.exec(line);
  if (!match || match[2] === 'file' || match[2] === 'all') continue;
  stack.length = match[1].length;
  stack[match[1].length] = match[2];
  if (match[2].endsWith('.js')) listed.add(stack.filter(Boolean).join('/'));
}
const missing = all.filter((path) => !listed.has(path));
const lines = (path) => readFileSync(join(ROOT, path), 'utf8').split('\n').length;
const measured = all.filter((path) => listed.has(path)).reduce((sum, path) => sum + lines(path), 0);
const unmeasured = missing.reduce((sum, path) => sum + lines(path), 0);
const report = [
  'Chorus of One: unit-test coverage of src/ (node --test, built-in coverage)',
  'Command: npm run coverage',
  '',
  ...summary,
  '',
  table,
  '',
  `Files in src/: ${all.length}. Measured above: ${listed.size} (${measured} lines).`,
  missing.length
    ? `NOT loaded by any unit test, so NOT in the table and NOT in its totals (${unmeasured} lines, 0% unit coverage):`
    : 'Every file in src/ is loaded by the unit tests.',
  ...missing.map((path) => `  ${path}  (${lines(path)} lines; needs a browser DOM; exercised by tests/e2e/smoke.mjs)`),
  '',
].join('\n');
mkdirSync(join(ROOT, 'docs', 'coverage'), { recursive: true });
writeFileSync(OUT, report);
process.stdout.write(`${report}\nSaved to docs/coverage/coverage.txt\n`);
process.exit(run.status ?? 1);
