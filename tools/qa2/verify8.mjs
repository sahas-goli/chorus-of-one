import { open, shot, hud, waitCard, press, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const { browser, page, problems } = await open({}, T);
await page.click('#btn-play'); await waitCard(page, 'card-take'); await page.waitForTimeout(500);
await page.keyboard.press('Space'); await page.waitForTimeout(800);
const h = await hud(page);
log('Space on first card ->', h.beat, JSON.stringify(await page.evaluate(() => globalThis.__chorus.session.live)));
await shot(page, 'v8-space-begin');
// touch: tap on first card in a touch context is 'tap' -> does it wait a beat?
await browser.close();
{
  const { browser, page } = await open({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, T);
  await page.tap('#btn-play'); await waitCard(page, 'card-take'); await page.waitForTimeout(500);
  await page.touchscreen.tap(180, 320); await page.waitForTimeout(800);
  log('tap on first card (touch) ->', (await hud(page)).beat, JSON.stringify(await page.evaluate(() => globalThis.__chorus.session.live)));
  // double tap quickly
  await page.reload(); await page.waitForSelector('#screen-title:not([hidden])');
  await page.tap('#btn-play'); await waitCard(page, 'card-take'); await page.waitForTimeout(300);
  await page.touchscreen.tap(180, 320); await page.waitForTimeout(120); await page.touchscreen.tap(180, 320); await page.waitForTimeout(700);
  log('double tap on first card (touch) ->', (await hud(page)).beat, JSON.stringify(await page.evaluate(() => globalThis.__chorus.session.live)));
  await browser.close();
}
