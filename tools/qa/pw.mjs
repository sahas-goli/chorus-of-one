// QA scratch helper: loads playwright (local or global install).
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
export async function loadPlaywright() {
  try { return await import('playwright'); } catch {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(join(globalRoot, 'noop.js'))('playwright');
  }
}
