// Large viewports, DPR, idle frame cost, memory growth, dialog scroll in landscape.
import { open, shot, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const wrapRaf = () => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__frames = [];
  window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); cb(t); window.__frames.push(performance.now() - a); });
};
const stats = async (page, ms = 2000) => {
  await page.evaluate(() => { window.__frames.length = 0; }); await page.waitForTimeout(ms);
  return page.evaluate(() => { const f = window.__frames.slice().sort((a, b) => a - b); const sum = f.reduce((a, b) => a + b, 0); return { n: f.length, avg: +(sum / f.length).toFixed(2), p95: +f[Math.floor(f.length * 0.95)].toFixed(2), max: +f[f.length - 1].toFixed(2) }; });
};
for (const vp of [{ w: 1280, h: 800, dpr: 1 }, { w: 1920, h: 1080, dpr: 1 }, { w: 2560, h: 1440, dpr: 1 }, { w: 1280, h: 800, dpr: 3 }, { w: 360, h: 640, dpr: 3 }]) {
  const { browser, context, page, problems } = await open({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr }, null);
  await page.addInitScript(wrapRaf); await page.goto(T);
  const tag = `v-${vp.w}x${vp.h}@${vp.dpr}`;
  await page.waitForSelector('#screen-title:not([hidden])'); await page.waitForTimeout(500);
  await shot(page, `${tag}-title`);
  log(tag, 'title frames', JSON.stringify(await stats(page)));
  await page.click('#btn-scenes'); await page.waitForTimeout(300); await shot(page, `${tag}-select`); log(tag, 'select frames (idle loop)', JSON.stringify(await stats(page, 1000)));
  await page.evaluate(() => { document.activeElement?.blur(); window.__chorus.loadScene('a3s6'); });
  await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.waitForTimeout(900);
  log(tag, 'play idle frames a3s6', JSON.stringify(await stats(page)), await page.evaluate(() => { const c = document.getElementById('stage'); const r = c.getBoundingClientRect(); return `canvas ${c.width}x${c.height} css ${Math.round(r.width)}x${Math.round(r.height)}`; }));
  await shot(page, `${tag}-a3s6`);
  await page.evaluate(() => { window.__chorus.loadScene('a1s1'); }); await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.waitForTimeout(700);
  await shot(page, `${tag}-a1s1`);
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight']) await page.keyboard.press(k);
  await page.waitForSelector('.card-result'); log(tag, 'result+confetti frames', JSON.stringify(await stats(page, 1500)));
  await shot(page, `${tag}-result`);
  log(tag, 'problems', problems);
  await browser.close();
}
// memory growth
{
  const { browser, context, page, problems } = await open({}, T);
  const cdp = await context.newCDPSession(page);
  await page.waitForSelector('#screen-title:not([hidden])');
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const m = await cdp.send('Performance.getMetrics'); const g = (n) => m.metrics.find((x) => x.name === n).value; return { heapMB: +(g('JSHeapUsedSize') / 1048576).toFixed(2), nodes: g('Nodes'), listeners: g('JSEventListeners') }; };
  await cdp.send('Performance.enable');
  await page.evaluate(() => { document.activeElement?.blur(); window.__chorus.loadScene('a1s1'); }); await page.waitForTimeout(500);
  log('mem start', JSON.stringify(await heap()));
  for (let round = 0; round < 3; round += 1) {
    await page.evaluate(async () => { const ids = window.__chorus.levels.map((l) => l.id); for (let i = 0; i < 180; i += 1) { const def = window.__chorus.levels[i % 18]; window.__chorus.loadScene(def.id); window.__chorus.solveWith(def.solution); window.__chorus.skip(); await new Promise((r) => setTimeout(r, 12)); } });
    await page.waitForTimeout(400);
    log('mem after', (round + 1) * 180, 'loads+solves', JSON.stringify(await heap()));
  }
  // select screen rebuilt many times
  for (let i = 0; i < 40; i += 1) { await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value="scenes"]'); await page.click('.scene-card[data-index="0"]'); }
  log('mem after 40 select rebuilds', JSON.stringify(await heap()));
  log('problems', problems); await browser.close();
}
// landscape dialog scroll
{
  const { browser, page } = await open({ viewport: { width: 740, height: 360 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, T);
  await page.waitForSelector('#screen-title:not([hidden])');
  await page.tap('#btn-settings'); await page.waitForTimeout(200);
  log('settings dialog 740x360', JSON.stringify(await page.evaluate(() => { const d = document.getElementById('dlg-settings'); const r = d.getBoundingClientRect(); const b = d.querySelector('button[value=close]').getBoundingClientRect(); return { dlg: [r.top, r.bottom].map(Math.round), scrollH: d.scrollHeight, clientH: d.clientHeight, overflowY: getComputedStyle(d).overflowY, done: [b.top, b.bottom].map(Math.round), ih: innerHeight }; })));
  await page.locator('#dlg-settings button[value=close]').scrollIntoViewIfNeeded(); await shot(page, 'v-landscape-settings-scrolled');
  await page.tap('#dlg-settings button[value=close]'); log('done tapped ok; open?', await page.evaluate(() => document.getElementById('dlg-settings').open));
  log('title 740x360 scroll', JSON.stringify(await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, bodyOverflow: getComputedStyle(document.body).overflowY }))));
  await browser.close();
}
