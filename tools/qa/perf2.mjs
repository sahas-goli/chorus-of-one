import { open, BASE } from './lib.mjs';
const wrapRaf = () => { const raf = window.requestAnimationFrame.bind(window); window.__frames = []; window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); cb(t); window.__frames.push(performance.now() - a); }); };
for (const vp of [{ w: 1440, h: 900, dpr: 2 }, { w: 1920, h: 1080, dpr: 2 }, { w: 1280, h: 800, dpr: 2.5 }, { w: 1280, h: 800, dpr: 3 }]) {
  const { browser, page } = await open({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr }, null);
  await page.addInitScript(wrapRaf); await page.goto(BASE + '?test=1');
  await page.waitForSelector('#screen-title:not([hidden])');
  for (const id of ['a1s1', 'a3s6']) {
    await page.evaluate((i) => { document.activeElement?.blur(); window.__chorus.loadScene(i); }, id);
    await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.waitForTimeout(900);
    await page.evaluate(() => { window.__frames.length = 0; }); await page.waitForTimeout(2000);
    console.log(vp, id, await page.evaluate(() => { const f = window.__frames; const c = document.getElementById('stage'); return `frames ${f.length} in 2s, avg cb ${(f.reduce((a, b) => a + b, 0) / f.length).toFixed(1)} ms, canvas ${c.width}x${c.height}`; }));
  }
  await browser.close();
}
