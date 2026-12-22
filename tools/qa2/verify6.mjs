import { open, shot, hud, waitCard, press, unlockAll, openScene, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const mkSeed = (settings) => `if (!sessionStorage.getItem('seeded')) { localStorage.setItem('chorus-of-one:save', JSON.stringify({version:1,solved:{},progress:null,settings:${JSON.stringify({ muted: true, reducedMotion: null, unlockAll: true, seenControls: true, ...settings })}})); sessionStorage.setItem('seeded','1'); }`;
const gaps = `(() => { globalThis.__gaps = []; let last = 0; const tick = (t) => { if (last) globalThis.__gaps.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); })();`;
const fps = async (page, ms = 3000) => { await page.evaluate(() => { globalThis.__gaps = []; }); await page.waitForTimeout(ms); return page.evaluate(() => { const g = globalThis.__gaps; return +(1000 / (g.reduce((a, b) => a + b, 0) / g.length)).toFixed(1); }); };
{
  log('--- title cost split at 1280x800 DPR 3');
  const { browser, page } = await open({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3 }, T, mkSeed({}) + gaps);
  log(' both:', await fps(page));
  await page.addStyleTag({ content: '#attract{display:none!important}' }); await page.waitForTimeout(300);
  log(' backdrop only:', await fps(page));
  await browser.close();
}
{
  log('--- F21 timings with reduced motion on');
  const { browser, page } = await open({}, T, mkSeed({ reducedMotion: true }));
  await page.click('#btn-scenes'); await page.click('.scene-card[data-index="1"]'); await waitCard(page, 'card-take');
  await shot(page, 'v6-reduced-card');
  await press(page, 'RWLLW', 30); let t = Date.now();
  await page.waitForFunction(() => globalThis.__chorus.state().phase === 'play' && globalThis.__chorus.state().liveRole === 1);
  log(' interlude ms (reduced):', Date.now() - t);
  await press(page, 'RRRRW', 30); t = Date.now();
  await waitCard(page, 'card-result');
  log(' last key -> result ms (reduced):', Date.now() - t);
  await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value=title]'); await page.waitForTimeout(800);
  await shot(page, 'v6-title-reduced');
  log(' attract reduced:', JSON.stringify(await page.evaluate(() => globalThis.__chorus.attract())));
  // toggle reduced off in settings while on title: does attract resume, backdrop animate?
  await page.click('#btn-settings'); await page.uncheck('#set-motion'); await page.click('#dlg-settings button[value=close]'); await page.waitForTimeout(2500);
  log(' attract after motion on:', JSON.stringify(await page.evaluate(() => globalThis.__chorus.attract())));
  await browser.close();
}
{
  log('--- F31 AZERTY: key "z" with code KeyW; key "w" with code KeyZ; F17/F12 etc');
  const { browser, page, problems } = await open({}, T, mkSeed({}));
  await page.click('#btn-scenes'); await page.click('.scene-card[data-index="2"]'); await waitCard(page, 'card-take');
  await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  const fire = (key, code) => page.evaluate(([key, code]) => { window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true })); }, [key, code]);
  await fire('d', 'KeyD'); await page.waitForTimeout(150);
  await fire('z', 'KeyW'); await page.waitForTimeout(150);
  log(' after d/KeyD then z/KeyW (should be R then U-bump, 2 beats):', await page.evaluate(() => globalThis.__chorus.session.live));
  await fire('w', 'KeyZ'); await page.waitForTimeout(150);
  log(' after w/KeyZ (should undo):', await page.evaluate(() => globalThis.__chorus.session.live));
  // key auto-repeat held arrow
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.up('ArrowRight');
  log(' held ArrowRight 900 ms:', await page.evaluate(() => globalThis.__chorus.session.live));
  // small buttons
  log(' smallest play-screen buttons:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#screen-play button, #btn-mute')].filter((b) => b.offsetParent).map((b) => [b.id || b.className, Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]).filter((x) => x[1] < 44 || x[2] < 44))));
  // Text greps on screen: tape mark / trunk
  log(' credits text has trunk/tape mark:', await page.evaluate(() => /trunk|tape mark/i.test(document.getElementById('screen-credits').textContent)));
  // focus handling: Tab from result card
  log(' problems', problems);
  await browser.close();
}
{
  log('--- interlude key leak cases');
  const { browser, page } = await open({}, T, mkSeed({}));
  await page.click('#btn-scenes'); await page.click('.scene-card[data-index="2"]'); await waitCard(page, 'card-take');
  // a1s3: A = RRRDD + mash Space x4 instead of 2
  await press(page, 'RRRDD', 40); for (let i = 0; i < 4; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(90); }
  await page.waitForTimeout(600);
  const s = await page.evaluate(() => [globalThis.__chorus.session.recorded, globalThis.__chorus.session.live, globalThis.__chorus.state().phase]);
  log(' RRRDD + 4 quick Spaces ->', JSON.stringify(s), '| card:', (await hud(page)).card);
  // undo of the leaked beats: Z Z Z
  for (let i = 0; i < 3; i++) { await page.keyboard.press('z'); await page.waitForTimeout(200); }
  log(' after ZZZ:', JSON.stringify(await page.evaluate(() => [globalThis.__chorus.session.recorded, globalThis.__chorus.session.live, globalThis.__chorus.state().phase])));
  await browser.close();
}
