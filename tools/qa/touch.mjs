// Touch emulation and viewport checks.
import { open, shot, hud, press, BASE } from './lib.mjs';
import { LEVELS } from '../../src/levels.js';
const T = BASE + '?test=1';
const st = (page) => page.evaluate(() => window.__chorus.state());
const log = (...a) => console.log(...a);
const layout = (page) => page.evaluate(() => {
  const out = { sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight, clipped: [], small: [], tiny: [] };
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden]'); };
  for (const el of document.querySelectorAll('button, #stage, .track-panel, .scene-heading, #hints, .card, h1, h2, .premise')) {
    if (!vis(el)) continue; const r = el.getBoundingClientRect();
    if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > Math.max(innerHeight, document.documentElement.scrollHeight) + 0.5) out.clipped.push(`${el.tagName}#${el.id}.${String(el.className).slice(0, 30)} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`);
    if (el.tagName === 'BUTTON' && (r.width < 44 || r.height < 44)) out.small.push(`${el.id || el.textContent.trim().slice(0, 14)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const seen = new Set();
  for (const el of document.querySelectorAll('p, span, small, kbd, b, li, dd, dt, button, h2, h3')) {
    if (!vis(el) || !el.textContent.trim() || el.children.length) continue; const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 12) { const k = `${el.className || el.tagName}:${fs}`; if (!seen.has(k)) { seen.add(k); out.tiny.push(k); } }
  }
  const c = document.getElementById('stage'); const r = c.getBoundingClientRect(); out.stage = `${Math.round(r.width)}x${Math.round(r.height)} px buf ${c.width}x${c.height}`;
  return out;
});
async function swipe(cdp, x, y, dx, dy) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 4; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 4, y: y + (dy * i) / 4 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
for (const vp of [{ w: 360, h: 640, dpr: 2 }, { w: 740, h: 360, dpr: 2 }, { w: 320, h: 568, dpr: 2 }, { w: 390, h: 844, dpr: 3 }]) {
  const { browser, context, page, problems } = await open({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: true }, T);
  const tag = `t-${vp.w}x${vp.h}`;
  const cdp = await context.newCDPSession(page);
  await page.waitForSelector('#screen-title:not([hidden])'); await page.waitForTimeout(400);
  await shot(page, `${tag}-title`); log(tag, 'title', JSON.stringify(await layout(page)));
  await page.tap('#btn-settings'); await page.waitForTimeout(200); await shot(page, `${tag}-settings`); log(tag, 'settings', JSON.stringify(await layout(page)));
  await page.tap('#set-unlock'); await page.tap('#dlg-settings button[value="close"]');
  await page.tap('#btn-credits'); await page.waitForTimeout(200); await page.screenshot({ path: (await import('./lib.mjs')).OUT + `/${tag}-credits.png`, fullPage: true }); log(tag, 'credits', JSON.stringify(await layout(page)));
  await page.tap('#screen-credits .icon-btn');
  await page.tap('#btn-scenes'); await page.waitForTimeout(300); await shot(page, `${tag}-select`); log(tag, 'select', JSON.stringify(await layout(page)));
  await page.tap('.scene-card[data-index="0"]'); await page.waitForTimeout(500); await shot(page, `${tag}-a1s1-card`);
  await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.waitForTimeout(600);
  log(tag, 'a1s1 play', JSON.stringify(await layout(page)), 'control hint:', (await hud(page)).control);
  await shot(page, `${tag}-a1s1`);
  const box = await page.locator('#stage').boundingBox(); const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  await swipe(cdp, cx, cy, 60, 0); log(tag, 'swipe right -> beat', (await st(page)).beat, 'steps', (await st(page)).steps);
  await page.touchscreen.tap(cx, cy); log(tag, 'tap -> beat', (await st(page)).beat, 'steps', (await st(page)).steps);
  await swipe(cdp, cx, cy, 12, 3); log(tag, 'short drag (12px) -> beat', (await st(page)).beat);
  await page.tap('#btn-undo'); await page.tap('#btn-undo'); log(tag, 'undo x2 -> beat', (await st(page)).beat);
  await swipe(cdp, cx, cy, 60, 0); await swipe(cdp, cx, cy, 60, 0); await swipe(cdp, cx, cy, 0, 60); await swipe(cdp, cx, cy, 60, 0);
  log(tag, 'swiped solution ->', (await st(page)).status);
  await page.waitForSelector('.card-result', { timeout: 20000 }); await page.waitForTimeout(1200); await shot(page, `${tag}-a1s1-result`);
  log(tag, 'result', JSON.stringify(await layout(page)));
  // biggest scene
  for (const id of ['a3s6', 'a2s6', 'a3s1']) {
    await page.evaluate((i) => { document.activeElement?.blur(); window.__chorus.loadScene(i); }, id);
    await page.waitForTimeout(450); await shot(page, `${tag}-${id}-card`);
    const cardBox = await page.evaluate(() => { const c = document.querySelector('.card'); const r = c.getBoundingClientRect(); const w = document.getElementById('stage-wrap').getBoundingClientRect(); return { card: [r.left, r.top, r.right, r.bottom].map(Math.round), wrap: [w.left, w.top, w.right, w.bottom].map(Math.round), sh: c.scrollHeight, ch: c.clientHeight }; });
    log(tag, id, 'take card box', JSON.stringify(cardBox));
    await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.waitForTimeout(700);
    await shot(page, `${tag}-${id}`); log(tag, id, JSON.stringify(await layout(page)));
  }
  // stuck card on small screen
  await page.tap('#btn-hold'); await page.waitForSelector('.card-stuck'); await page.waitForTimeout(300); await shot(page, `${tag}-stuck`);
  log(tag, 'stuck', JSON.stringify(await layout(page)));
  await page.tap('#btn-menu'); await page.waitForTimeout(200); await shot(page, `${tag}-menu`);
  log(tag, 'problems', problems);
  await browser.close();
}
