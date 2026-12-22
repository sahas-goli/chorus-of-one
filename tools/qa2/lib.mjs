// Second-review scratch helpers (not part of the game).
import { loadPlaywright } from '../qa/pw.mjs';
const { chromium } = await loadPlaywright();
export const PORT = 8792;
export const BASE = `http://localhost:${PORT}/index.html`;
export const OUT = new URL('./shots/', import.meta.url).pathname;
export const KEYS = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight', W: 'Space' };
export async function open(opts = {}, url = BASE, init = null) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...opts });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`console ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()}`));
  if (url) await page.goto(url);
  await page.waitForSelector('#screen-title:not([hidden])');
  return { browser, context, page, problems };
}
export const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });
export const hud = (page) => page.evaluate(() => ({
  screen: document.body.dataset.screen,
  take: document.getElementById('take-status')?.textContent,
  beat: document.getElementById('beat-status')?.textContent,
  title: document.getElementById('scene-title')?.textContent,
  no: document.getElementById('scene-no')?.textContent,
  card: document.querySelector('#stage-overlay .card')?.className ?? null,
  cardText: document.querySelector('#stage-overlay .card')?.innerText?.replace(/\s+/g, ' ') ?? null,
  toast: document.getElementById('toast')?.hidden ? null : document.getElementById('toast')?.textContent,
  live: document.getElementById('live')?.textContent,
  st: globalThis.__chorus ? globalThis.__chorus.state() : null,
}));
export async function press(page, script, delay = 60) {
  for (const a of script) { await page.keyboard.press(KEYS[a] ?? a); if (delay) await page.waitForTimeout(delay); }
}
export const sleep = (page, ms) => page.waitForTimeout(ms);
export const waitCard = (page, cls, timeout = 30000) => page.waitForSelector(`#stage-overlay .${cls}`, { timeout });
export const noCard = (page, timeout = 30000) => page.waitForFunction(() => !document.querySelector('#stage-overlay .card'), null, { timeout });
// Enable unlock-all through the real settings dialog.
export async function unlockAll(page) {
  await page.click('#btn-settings');
  await page.check('#set-unlock');
  await page.click('#dlg-settings button[value=close]');
}
// Open a scene by index from the Scenes screen with real clicks.
export async function openScene(page, index) {
  const scr = await page.evaluate(() => document.body.dataset.screen);
  if (scr !== 'select') {
    if (scr === 'play') { await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value=scenes]'); }
    else await page.click('#btn-scenes');
  }
  await page.click(`.scene-card[data-index="${index}"]`);
  await waitCard(page, 'card-take');
}
