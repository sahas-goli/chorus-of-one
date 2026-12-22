// Break-it tests (desktop). Uses ?test=1 only to READ state; all input is real keys/clicks.
import { open, shot, hud, press, waitPlayable, waitCard, BASE, OUT } from './lib.mjs';
import { LEVELS } from '../../src/levels.js';
const T = BASE + '?test=1';
const st = (page) => page.evaluate(() => window.__chorus.state());
const log = (...a) => console.log(...a);
const sol = (id) => LEVELS.find((d) => d.id === id).solution;
const { browser, context, page, problems } = await open({}, T);
await page.waitForSelector('#screen-title:not([hidden])');
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('chorus-of-one:save') || '{"version":1,"solved":{},"settings":{}}'); s.settings.unlockAll = true; localStorage.setItem('chorus-of-one:save', JSON.stringify(s)); });
await page.reload(); await page.waitForSelector('#screen-title:not([hidden])');
const goto = async (id) => { await page.evaluate((i) => { document.activeElement?.blur(); window.__chorus.loadScene(i); }, id); };
const ready = () => page.waitForFunction(() => window.__chorus.state().phase === 'play', null, { timeout: 15000 });

log('--- 1 mash during intro card');
await goto('a1s3');
for (const k of ['z', 'p', 'r', 'h', 'Enter', 'ArrowRight', 'z', 'z', 'p', 'Space', 'h', 'z', 'r', 'p']) await page.keyboard.press(k);
log(JSON.stringify(await st(page)));

log('--- 2 undo at beat 0 / hold at beat 0 / hold at last beat');
await goto('a1s1'); await ready();
await page.keyboard.press('z'); log('undo@0', JSON.stringify(await st(page)));
await page.keyboard.press('h'); await page.waitForTimeout(100); log('hold@0', JSON.stringify(await st(page)));
await waitCard(page, 'card-stuck'); log('stuck card', (await hud(page)).cardText);
await shot(page, 'b1-stuck');
// click the stage outside the card while stuck
await page.mouse.click(120, 300); await page.waitForTimeout(150); log('click stage while stuck ->', JSON.stringify(await st(page)));
await press(page, 'RRD'); await page.keyboard.press('h'); await page.waitForTimeout(100); log('hold@3 (last beat, off mark)', JSON.stringify(await st(page)));
await page.keyboard.press('z'); await page.keyboard.press('ArrowRight'); log('solve', (await st(page)).status);
await page.keyboard.press('h'); log('hold when solved', JSON.stringify(await st(page)));

log('--- 3 retake / prev / undo at every phase');
for (const op of ['r', 'p', 'z']) {
  for (const phase of ['solved-intro', 'opening', 'result']) {
    await goto('a1s3'); await ready();
    await press(page, sol('a1s3')[0]); await page.waitForFunction(() => window.__chorus.state().liveRole === 1 && window.__chorus.state().phase === 'play');
    await press(page, sol('a1s3')[1]);
    await page.waitForFunction((p) => window.__chorus.state().phase === p, phase, { timeout: 20000 });
    await page.keyboard.press(op); await page.waitForTimeout(120);
    const s = await st(page); const h = await hud(page);
    log(op, 'at', phase, '->', s.phase, 'role', s.liveRole, 'beat', s.beat, s.status, 'curtain', s.curtain.toFixed(2), 'card', h.card, 'toast', h.toast);
  }
  // interlude (before and after nextTake)
  await goto('a1s3'); await ready();
  await press(page, sol('a1s3')[0]); await page.keyboard.press(op); await page.waitForTimeout(100);
  let s = await st(page); log(op, 'at interlude(early) ->', s.phase, 'role', s.liveRole, 'beat', s.beat);
  await goto('a1s3'); await ready();
  await press(page, sol('a1s3')[0]); await waitCard(page, 'card-take'); await page.keyboard.press(op); await page.waitForTimeout(100);
  s = await st(page); log(op, 'at interlude(take card) ->', s.phase, 'role', s.liveRole, 'beat', s.beat, 'toast', (await hud(page)).toast);
}

log('--- 4 undo across takes then redo and solve');
await goto('a1s4'); await ready();
await press(page, sol('a1s4')[0]); await page.waitForFunction(() => window.__chorus.state().liveRole === 1 && window.__chorus.state().phase === 'play');
await press(page, 'RR'); await page.keyboard.press('z'); await page.keyboard.press('z'); await page.keyboard.press('z');
log('after 3 undos', JSON.stringify(await st(page)), JSON.stringify((await hud(page)).take));
await shot(page, 'b1-undo-across');
await page.keyboard.press(' '); // re-do last beat of role A (W)
await page.waitForFunction(() => window.__chorus.state().liveRole === 1 && window.__chorus.state().phase === 'play');
await press(page, sol('a1s4')[1]); log('solved?', (await st(page)).status);

log('--- 5 Esc mid-animation');
await goto('a1s4'); await ready();
await press(page, sol('a1s4')[0]); await page.keyboard.press('Escape'); await page.waitForTimeout(2500);
log('menu open during interlude; state behind:', JSON.stringify(await st(page)), 'dlg', await page.evaluate(() => document.getElementById('dlg-menu').open));
await press(page, 'RR'); log('keys while menu open ->', (await st(page)).beat);
await shot(page, 'b1-menu');
await page.keyboard.press('Escape'); await page.waitForTimeout(100);
log('after esc close', JSON.stringify(await st(page)), (await hud(page)).focus);
await press(page, sol('a1s4')[1]); await page.waitForFunction(() => window.__chorus.state().phase === 'opening');
await page.keyboard.press('Escape'); await page.waitForTimeout(4000);
log('menu during opening; behind:', (await st(page)).phase, 'focus', (await hud(page)).focus);
await page.click('#dlg-menu button[value="restart"]'); await page.waitForTimeout(200);
log('restart ->', JSON.stringify(await st(page)));
// quit to title mid-intro and re-enter
await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value="title"]'); await page.waitForTimeout(100);
log('title', (await st(page)).screen, (await st(page)).phase);
await page.keyboard.press('Enter'); await page.waitForTimeout(200); log('re-enter', JSON.stringify(await st(page)));

log('--- 6 click stage during result card (mouse)');
await goto('a1s1'); await ready(); await press(page, sol('a1s1')[0]);
await waitCard(page, 'card-result'); await page.waitForTimeout(300);
await page.mouse.click(120, 300); await page.waitForTimeout(300);
log('after stage click on result ->', JSON.stringify(await st(page)));

log('--- 7 resize mid-animation');
await goto('a2s6'); await ready();
await press(page, 'UDR');
for (const [w, h] of [[500, 900], [1600, 500], [360, 640], [1280, 800]]) { await page.setViewportSize({ width: w, height: h }); await page.keyboard.press('z'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(120);
  const c = await page.evaluate(() => { const c = document.getElementById('stage'); const r = c.getBoundingClientRect(); return { cw: c.width, ch: c.height, rw: r.width, rh: r.height, sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }; });
  log('resize', w, h, JSON.stringify(c)); await shot(page, `b1-resize-${w}x${h}`); }

log('--- 8 fast scene switching + random mash (2000 keys)');
const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'z', 'r', 'p', 'h', 'Enter', 'w', 'a', 's', 'd', 'Backspace'];
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (let i = 0; i < 2000; i += 1) {
  if (i % 100 === 0) await goto(LEVELS[Math.floor(rnd() * 18)].id);
  await page.keyboard.press(keys[Math.floor(rnd() * keys.length)]);
  if (i % 37 === 0) await page.waitForTimeout(Math.floor(rnd() * 400));
}
const s8 = await st(page); log('after mash', JSON.stringify(s8));

log('--- 9 reload mid-scene');
await goto('a1s3'); await ready(); await press(page, sol('a1s3')[0]);
await page.waitForFunction(() => window.__chorus.state().liveRole === 1 && window.__chorus.state().phase === 'play'); await press(page, 'RR');
await page.reload(); await page.waitForSelector('#screen-title:not([hidden])');
log('after reload', JSON.stringify(await st(page)), 'play button:', await page.textContent('#btn-play'));

log('problems', problems);
await browser.close();
