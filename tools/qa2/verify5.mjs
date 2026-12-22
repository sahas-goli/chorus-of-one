import { open, shot, hud, waitCard, press, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const mkSeed = (settings) => `if (!sessionStorage.getItem('seeded')) { localStorage.setItem('chorus-of-one:save', JSON.stringify({version:1,solved:{},progress:null,settings:${JSON.stringify({ muted: true, reducedMotion: null, unlockAll: true, seenControls: true, ...settings })}})); sessionStorage.setItem('seeded','1'); }`;
// count canvas draws + time by wrapping drawImage/clearRect per canvas id, and measure rAF frame gaps
const instrument = `(() => {
  const C = CanvasRenderingContext2D.prototype; const orig = C.clearRect;
  globalThis.__draws = {}; 
  C.clearRect = function (...a) { const id = this.canvas.id || 'layer'; globalThis.__draws[id] = (globalThis.__draws[id] || 0) + 1; return orig.apply(this, a); };
  const origSave = C.setTransform; 
  globalThis.__gaps = []; let last = 0;
  const tick = (t) => { if (last) globalThis.__gaps.push(t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})();`;
const sample = async (page, ms = 3000) => {
  await page.evaluate(() => { globalThis.__draws = {}; globalThis.__gaps = []; });
  await page.waitForTimeout(ms);
  return page.evaluate((ms) => { const g = globalThis.__gaps.slice().sort((a, b) => a - b); const avg = g.reduce((a, b) => a + b, 0) / (g.length || 1); return { drawsPerSec: Object.fromEntries(Object.entries(globalThis.__draws).map(([k, v]) => [k, +(v / (ms / 1000)).toFixed(1)])), fps: +(1000 / avg).toFixed(1), p95gap: +(g[Math.floor(g.length * 0.95)] || 0).toFixed(1), maxgap: +(g[g.length - 1] || 0).toFixed(1) }; }, ms);
};
for (const [name, vp, dsf, settings] of [['1280x800@1', { width: 1280, height: 800 }, 1, {}], ['1280x800@3', { width: 1280, height: 800 }, 3, {}], ['2560x1440@1', { width: 2560, height: 1440 }, 1, {}], ['2560x1440@2', { width: 2560, height: 1440 }, 2, {}], ['360x640@3', { width: 360, height: 640 }, 3, {}], ['1280x800@1 reduced', { width: 1280, height: 800 }, 1, { reducedMotion: true }]]) {
  const { browser, page, problems } = await open({ viewport: vp, deviceScaleFactor: dsf }, T, mkSeed(settings) + instrument);
  const cdp = await page.context().newCDPSession(page);
  log(`=== ${name}`);
  log(' canvases:', await page.evaluate(() => ['title-canvas', 'attract-canvas'].map((id) => { const c = document.getElementById(id); return `${id} ${c.width}x${c.height}=${(c.width * c.height / 1e6).toFixed(2)}MP css ${c.clientWidth}x${c.clientHeight}`; })));
  log(' title:', JSON.stringify(await sample(page, 4000)));
  // CPU cost: use Performance metrics TaskDuration delta
  await cdp.send('Performance.enable');
  const m = async () => { const { metrics } = await cdp.send('Performance.getMetrics'); const g = (n) => metrics.find((x) => x.name === n).value; return { task: g('TaskDuration'), script: g('ScriptDuration') }; };
  let a = await m(); await page.waitForTimeout(3000); let b = await m();
  log(' title CPU: task', ((b.task - a.task) / 3 * 100).toFixed(0) + '% of a core, script', ((b.script - a.script) / 3 * 100).toFixed(0) + '%');
  await page.evaluate(() => globalThis.__chorus.loadScene(19)); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  log(' stage canvas:', await page.evaluate(() => { const c = document.getElementById('stage'); return `${c.width}x${c.height}=${(c.width * c.height / 1e6).toFixed(2)}MP css ${c.clientWidth}x${c.clientHeight}`; }));
  log(' play idle:', JSON.stringify(await sample(page, 3000)));
  a = await m(); await page.waitForTimeout(3000); b = await m();
  log(' play idle CPU: task', ((b.task - a.task) / 3 * 100).toFixed(0) + '%');
  await page.evaluate(() => { globalThis.__draws = {}; globalThis.__gaps = []; });
  await press(page, 'RRWWRRWWRRRDD', 180);
  log(' play moving:', JSON.stringify(await page.evaluate(() => { const g = globalThis.__gaps.slice().sort((x, y) => x - y); const avg = g.reduce((x, y) => x + y, 0) / g.length; return { fps: +(1000 / avg).toFixed(1), p95gap: +g[Math.floor(g.length * 0.95)].toFixed(1), maxgap: +g[g.length - 1].toFixed(1), draws: globalThis.__draws.stage }; })));
  if (name.includes('reduced')) {
    // idle repaint checks under reduced motion: toggle paths, resize, settings toggle
    await page.waitForTimeout(4000);
    const px = () => page.evaluate(() => { const c = document.getElementById('stage'); return c.toDataURL().length; });
    const p0 = await px(); await page.keyboard.press('g'); await page.waitForTimeout(300); const p1 = await px();
    log(' reduced: paths toggle repaints:', p0 !== p1);
    await page.setViewportSize({ width: 1100, height: 700 }); await page.waitForTimeout(400);
    await shot(page, 'v5-reduced-resized');
    log(' reduced idle draws/s after resize:', JSON.stringify((await sample(page, 2000)).drawsPerSec));
  }
  log(' problems', problems);
  await browser.close();
}
