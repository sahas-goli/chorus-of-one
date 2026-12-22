// Limbo state after P at a failed curtain; storage edge cases; settings persistence.
import { open, shot, hud, press, waitPlayable, waitCard, BASE, OUT } from './lib.mjs';
import { LEVELS } from '../../src/levels.js';
const T = BASE + '?test=1';
const st = (page) => page.evaluate(() => window.__chorus.state());
const log = (...a) => console.log(...a);
{
  const { browser, page, problems } = await open({}, T);
  await page.waitForSelector('#screen-title:not([hidden])');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__chorus.state().phase === 'play');
  await page.keyboard.press('h'); await waitCard(page, 'card-stuck');
  await page.keyboard.press('p'); await page.waitForTimeout(600);
  const s = await st(page); const h = await hud(page);
  log('P at stuck (role A):', s.phase, s.status, 'beat', s.beat, 'card', h.card, 'toast', h.toast);
  await shot(page, 'b2-limbo');
  await press(page, 'RRDR'); await page.keyboard.press('Enter'); await page.keyboard.press('h'); await page.waitForTimeout(300);
  log('after moves+Enter+H in limbo:', JSON.stringify(await st(page)), 'buttons', await page.evaluate(() => [...document.querySelectorAll('.controls button')].map((b) => b.id + (b.disabled ? ':off' : ':on')).join(' ')));
  await page.keyboard.press('z'); log('z recovers ->', (await st(page)).beat);
  // Act III variant
  await page.evaluate(() => { document.activeElement?.blur(); window.__chorus.loadScene('a3s1'); });
  await page.waitForFunction(() => window.__chorus.state().phase === 'play');
  await page.keyboard.press('p'); await page.waitForTimeout(100); log('P at play in a3s1 toast:', (await hud(page)).toast);
  await page.keyboard.press('h'); await waitCard(page, 'card-stuck'); log('a3s1 stuck card:', (await hud(page)).cardText);
  await page.keyboard.press('p'); await page.waitForTimeout(500);
  const s2 = await st(page); log('P at stuck (a3s1):', s2.phase, s2.status, 'card', (await hud(page)).card);
  log('problems', problems); await browser.close();
}
// storage cases
const cases = {
  disabled: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); },
  throwsOnSet: () => { Storage.prototype.setItem = function () { throw new DOMException('quota', 'QuotaExceededError'); }; },
  corrupt: () => { try { localStorage.setItem('chorus-of-one:save', '{not json'); } catch {} },
  wrongTypes: () => { localStorage.setItem('chorus-of-one:save', JSON.stringify({ version: 1, solved: ['a1s1'], settings: 'x' })); },
  oldSchema: () => { localStorage.setItem('chorus-of-one:save', JSON.stringify({ version: 0, solved: { a1s1: true, a1s2: { clean: 'yes', steps: -3 }, zz9: { clean: true } }, settings: { muted: 'yes', reducedMotion: 1 } })); },
  nullJson: () => { localStorage.setItem('chorus-of-one:save', 'null'); },
  futureVersion: () => { localStorage.setItem('chorus-of-one:save', JSON.stringify({ version: 99, solved: { a1s1: { clean: true, brisk: true, improv: false, steps: 4 } }, settings: { muted: true, reducedMotion: true, unlockAll: true, seenControls: true } })); },
  proto: () => { localStorage.setItem('chorus-of-one:save', '{"version":1,"solved":{"__proto__":{"clean":true},"constructor":{"clean":true}},"settings":{}}'); },
};
for (const [name, init] of Object.entries(cases)) {
  const { browser, context, page, problems } = await open({}, null);
  await page.addInitScript(init);
  await page.goto(T);
  try {
    await page.waitForSelector('#screen-title:not([hidden])', { timeout: 5000 });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__chorus.state().phase === 'play', null, { timeout: 8000 });
    const s0 = await st(page);
    await press(page, LEVELS.find((d) => d.id === s0.sceneId).solution[0]);
    await page.waitForTimeout(300);
    const s = await st(page);
    await page.keyboard.press('Escape').catch(() => {});
    log(name, '-> started', s0.sceneId, 'status', s.status, 'solved', s.solved, 'play label ok; html motion', await page.evaluate(() => document.documentElement.dataset.motion), 'muted', await page.getAttribute('#btn-mute', 'aria-pressed'), 'problems', problems);
  } catch (e) { log(name, 'FAILED', e.message.split('\n')[0], problems); await shot(page, `b2-storage-${name}`); }
  await browser.close();
}
// settings persistence
{
  const { browser, page, problems } = await open({}, T);
  await page.waitForSelector('#screen-title:not([hidden])');
  await page.keyboard.press('m'); log('mute via M:', await page.getAttribute('#btn-mute', 'aria-pressed'), await page.getAttribute('#btn-mute', 'aria-label'));
  await page.click('#btn-settings'); await page.check('#set-motion'); await page.check('#set-unlock'); await page.keyboard.press('Escape');
  await page.reload(); await page.waitForSelector('#screen-title:not([hidden])');
  log('after reload: mute', await page.getAttribute('#btn-mute', 'aria-pressed'), 'motion', await page.evaluate(() => document.documentElement.dataset.motion), 'save', await page.evaluate(() => localStorage.getItem('chorus-of-one:save')));
  await page.click('#btn-scenes'); log('unlocked cards', await page.locator('.scene-card:not([disabled])').count());
  // solve one then reset
  await page.click('.scene-card[data-index="0"]'); await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await press(page, 'RRDR'); await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value="settings"]'); await page.waitForTimeout(100);
  await page.click('#btn-reset'); log('reset armed note:', await page.textContent('#reset-note')); await page.click('#btn-reset'); log('reset note:', await page.textContent('#reset-note'));
  log('save after reset', await page.evaluate(() => localStorage.getItem('chorus-of-one:save')));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  log('after settings close: menu open?', await page.evaluate(() => document.getElementById('dlg-menu').open), JSON.stringify(await st(page)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(3500);
  log('state after reset while in solved scene', JSON.stringify(await st(page)));
  // reduced motion timing: tween
  log('problems', problems); await browser.close();
}
