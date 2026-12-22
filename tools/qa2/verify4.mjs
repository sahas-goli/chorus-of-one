import { open, shot, hud, waitCard, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const brief = async (page) => { const h = await hud(page); return `${h.take} | ${h.beat} | card=${h.card} | toast=${h.toast} | phase=${h.st?.phase} role=${h.st?.liveRole} beat=${h.st?.beat}`; };
const seed = `if (!sessionStorage.getItem('seeded')) { localStorage.setItem('chorus-of-one:save', JSON.stringify({version:1,solved:{},progress:null,settings:{muted:true,reducedMotion:null,unlockAll:true,seenControls:false}})); sessionStorage.setItem('seeded','1'); }`;
const overflow = (page) => page.evaluate(() => {
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  for (const el of document.querySelectorAll('#app *')) {
    if (!el.offsetParent && el.tagName !== 'BODY') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) out.push(`${el.tagName}#${el.id}.${String(el.className).slice(0, 20)} x:${Math.round(r.left)}..${Math.round(r.right)}`);
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'visible' && el.children.length === 0) out.push(`clipped-text ${el.tagName}#${el.id}.${String(el.className).slice(0, 20)} ${el.scrollWidth}>${el.clientWidth}`);
  }
  return { doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, vw, vh], out: out.slice(0, 12) };
});
async function tapAt(page, x, y) { await page.touchscreen.tap(x, y); }
async function swipe(page, cdp, x, y, dx, dy) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 4; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 4, y: y + dy * i / 4 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
for (const [name, vp] of [['phone', { width: 360, height: 640 }], ['land', { width: 740, height: 360 }], ['p320', { width: 320, height: 568 }]]) {
  log(`=== ${name}`);
  const { browser, page, problems } = await open({ viewport: vp, deviceScaleFactor: name === 'land' ? 2 : 3, hasTouch: true, isMobile: true }, T, seed);
  const cdp = await page.context().newCDPSession(page);
  log('title overflow', JSON.stringify(await overflow(page)));
  await page.tap('#btn-settings'); await page.waitForTimeout(300); await shot(page, `v4-${name}-settings`);
  log('settings dialog scroll:', await page.evaluate(() => { const d = document.getElementById('dlg-settings'); return [d.scrollHeight, d.clientHeight, Math.round(d.getBoundingClientRect().height), innerHeight]; }));
  await page.tap('#dlg-settings button[value=close]');
  await page.tap('#btn-scenes'); await page.waitForTimeout(300); await shot(page, `v4-${name}-select`);
  log('select overflow', JSON.stringify(await overflow(page)));
  for (const idx of [12, 19, 15]) {
    if (idx !== 12) { await page.tap('#btn-menu'); await page.tap('#dlg-menu button[value=scenes]'); }
    await page.evaluate((i) => document.querySelector(`.scene-card[data-index="${i}"]`).scrollIntoView({ block: 'center' }), idx);
    await page.tap(`.scene-card[data-index="${idx}"]`);
    await waitCard(page, 'card-take'); await page.waitForTimeout(400);
    await shot(page, `v4-${name}-s${idx}-card`);
    log(`s${idx} card:`, await page.evaluate(() => { const c = document.querySelector('.card-take'); const r = c.getBoundingClientRect(); return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], vw: innerWidth, vh: innerHeight, transform: c.style.transform, prompt: c.querySelector('.slate-prompt')?.textContent, font: getComputedStyle(c.querySelector('.slate-note')).fontSize }; }));
    // tap to begin (on the card)
    const box = await page.locator('#stage').boundingBox();
    await tapAt(page, vp.width / 2, vp.height / 2); await page.waitForTimeout(900);
    log(' after tap on card:', await brief(page));
    await shot(page, `v4-${name}-s${idx}-play`);
    log(' play overflow', JSON.stringify(await overflow(page)));
    log(' direction:', await page.evaluate(() => { const d = document.getElementById('scene-direction'); const r = d.getBoundingClientRect(); return { shown: r.height > 0, h: Math.round(r.height), sh: d.scrollHeight, ch: d.clientHeight, font: getComputedStyle(d).fontSize }; }));
    log(' track:', await page.evaluate(() => { const rows = [...document.querySelectorAll('.track-row')]; return rows.map((row) => { const h = row.querySelector('.track-role').getBoundingClientRect(); const c = row.querySelector('.cell').getBoundingClientRect(); const kids = [...row.querySelector('.track-role').children].filter((k) => k.getBoundingClientRect().width > 0).map((k) => `${k.className.split(' ')[0]}:${Math.round(k.getBoundingClientRect().left)}-${Math.round(k.getBoundingClientRect().right)}`); return `head ${Math.round(h.left)}-${Math.round(h.right)} cell0 ${Math.round(c.left)} w${Math.round(c.width)}x${Math.round(c.height)} ${kids.join(' ')}`; }); }));
    log(' buttons min size:', await page.evaluate(() => Math.min(...[...document.querySelectorAll('#screen-play button')].filter((b) => b.offsetParent).map((b) => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))).toFixed(0)));
    if (idx === 12) {
      // real touch: swipe up, tap to wait, expand direction
      await swipe(page, cdp, box.x + box.width / 2, box.y + box.height / 2, 0, -60); await page.waitForTimeout(300);
      log(' after swipe up:', await brief(page), await page.evaluate(() => globalThis.__chorus.session.live));
      await tapAt(page, box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(300);
      log(' after tap (wait):', await brief(page), await page.evaluate(() => globalThis.__chorus.session.live));
      await page.tap('#scene-direction'); await page.waitForTimeout(200); await shot(page, `v4-${name}-direction-open`);
      log(' direction expanded:', await page.evaluate(() => { const d = document.getElementById('scene-direction'); return [d.getAttribute('aria-expanded'), d.scrollHeight, d.clientHeight]; }));
      await page.tap('#scene-direction');
      await page.tap('#btn-tapes'); await page.waitForTimeout(900); await shot(page, `v4-${name}-preview`);
      await page.waitForTimeout(3500);
      await page.tap('#btn-hold'); await page.waitForSelector('.card-stuck'); await page.waitForTimeout(300); await shot(page, `v4-${name}-stuck`);
      log(' stuck card rect:', await page.evaluate(() => { const r = document.querySelector('.card-stuck').getBoundingClientRect(); const o = document.getElementById('stage-overlay').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(o.top), Math.round(o.bottom), document.querySelector('.card-stuck').scrollHeight, document.querySelector('.card-stuck').clientHeight]; }));
      await tapAt(page, box.x + 20, box.y + box.height - 10); await page.waitForTimeout(300);
      log(' tap stage at stuck:', await brief(page));
      await page.tap('[data-act=retake]'); await page.waitForTimeout(300);
    }
  }
  // solve finale via hook to see result card fit on phone
  await page.evaluate(() => globalThis.__chorus.solveWith(globalThis.__chorus.levels[15].solution));
  await page.waitForSelector('.card-result', { timeout: 20000 }); await page.waitForTimeout(1500);
  await shot(page, `v4-${name}-result`);
  log('result card:', await page.evaluate(() => { const c = document.querySelector('.card-result'); const r = c.getBoundingClientRect(); return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], scroll: [c.scrollHeight, c.clientHeight], vh: innerHeight }; }));
  log('problems', problems);
  await browser.close();
}
