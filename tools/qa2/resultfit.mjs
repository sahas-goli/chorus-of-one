import { open, shot, BASE } from './lib.mjs';
const seed = `if (!sessionStorage.getItem('seeded')) { localStorage.setItem('chorus-of-one:save', JSON.stringify({version:1,solved:{},progress:null,settings:{muted:true,reducedMotion:true,unlockAll:true,seenControls:true}})); sessionStorage.setItem('seeded','1'); }`;
for (const [name, vp, dsf] of [['1366x650', { width: 1366, height: 650 }, 1], ['1280x620', { width: 1280, height: 620 }, 1], ['1536x730', { width: 1536, height: 730 }, 1.25]]) {
  const { browser, page } = await open({ viewport: vp, deviceScaleFactor: dsf, hasTouch: vp.width < 800, isMobile: vp.width < 800 }, BASE + '?test=1', seed);
  const res = [];
  for (const i of [0, 1, 11, 12, 15, 19]) {
    await page.evaluate((i) => { globalThis.__chorus.loadScene(i); globalThis.__chorus.solveWith(globalThis.__chorus.levels[i].solution); globalThis.__chorus.skip(); }, i);
    await page.waitForSelector('.card-result', { timeout: 20000 }); await page.waitForTimeout(250);
    const r = await page.evaluate(() => { const c = document.querySelector('.card-result'); const cr = c.getBoundingClientRect(); const o = document.getElementById('stage-overlay').getBoundingClientRect(); const b = c.querySelector('[data-act=next]').getBoundingClientRect(); const a = c.querySelector('[data-act=again]').getBoundingClientRect(); return { cardH: Math.round(cr.height), overlayH: Math.round(o.height), scroll: c.scrollHeight - c.clientHeight, nextVisible: b.bottom <= Math.min(cr.bottom, o.bottom) + 1 && b.top >= cr.top, againVisible: a.bottom <= Math.min(cr.bottom, o.bottom) + 1 }; });
    res.push(`s${i}: overlay ${r.overlayH} card ${r.cardH} hiddenPx ${r.scroll} next ${r.nextVisible ? 'visible' : 'HIDDEN'} again ${r.againVisible ? 'visible' : 'HIDDEN'}`);
    if (name === '1366x650' && i === 19) await shot(page, 'result-1366x650-s19');
    if (name === '740x360' && i === 19) await shot(page, 'result-740-s19');
  }
  console.log(name, '\n  ' + res.join('\n  '));
  await browser.close();
}
