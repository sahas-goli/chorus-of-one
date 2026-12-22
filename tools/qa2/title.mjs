import { open, shot } from './lib.mjs';
for (const [name, opts] of [['desk', { viewport: { width: 1280, height: 800 } }], ['phone', { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }], ['land', { viewport: { width: 740, height: 360 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }]]) {
  const { browser, page, problems } = await open(opts);
  await page.waitForTimeout(600); await shot(page, `title-${name}-0`);
  await page.waitForTimeout(4000); await shot(page, `title-${name}-1`);
  await page.waitForTimeout(4500); await shot(page, `title-${name}-2`);
  console.log(name, await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth, att: (() => { const r = document.getElementById('attract-canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })() })), problems);
  await browser.close();
}
