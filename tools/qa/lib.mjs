// QA scratch helpers (not part of the game).
import { loadPlaywright } from './pw.mjs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export const BASE = 'http://localhost:8791/index.html';
export const OUT = process.env.QA_OUT || join(tmpdir(), 'chorus-qa');
mkdirSync(OUT, { recursive: true });
export const KEYS = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight', W: 'Space' };
export async function open(opts = {}, url = BASE) {
  const pw = await loadPlaywright();
  const browser = await pw.chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...opts });
  const page = await context.newPage();
  const problems = [];
  const requests = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
  page.on('request', (r) => requests.push(r.url()));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  if (url) await page.goto(url);
  return { browser, context, page, problems, requests };
}
export const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
export const hud = (page) => page.evaluate(() => ({
  screen: document.body.dataset.screen,
  take: document.getElementById('take-status')?.textContent,
  beat: document.getElementById('beat-status')?.textContent,
  title: document.getElementById('scene-title')?.textContent,
  no: document.getElementById('scene-no')?.textContent,
  card: document.querySelector('#stage-overlay .card')?.className ?? null,
  cardText: document.querySelector('#stage-overlay .card')?.innerText?.replace(/\s+/g, ' ') ?? null,
  hint: document.getElementById('hint-line')?.hidden ? null : document.getElementById('hint-line')?.textContent,
  control: document.getElementById('control-hint')?.hidden ? null : document.getElementById('control-hint')?.textContent,
  toast: document.getElementById('toast')?.hidden ? null : document.getElementById('toast')?.textContent,
  live: document.getElementById('live')?.textContent,
  focus: document.activeElement ? `${document.activeElement.tagName}#${document.activeElement.id}.${document.activeElement.className}` : null,
}));
export async function press(page, script, delay = 0) {
  for (const a of script) { await page.keyboard.press(KEYS[a]); if (delay) await page.waitForTimeout(delay); }
}
export const waitPlayable = (page, timeout = 15000) => page.waitForFunction(() => !document.getElementById('btn-wait').disabled, null, { timeout });
export const waitCard = (page, cls, timeout = 20000) => page.waitForSelector(`#stage-overlay .${cls}`, { timeout });
