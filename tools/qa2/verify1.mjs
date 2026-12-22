import { open, shot, hud, unlockAll, openScene, press, waitCard, noCard, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const st = (page) => page.evaluate(() => globalThis.__chorus.state());
const brief = async (page) => { const h = await hud(page); return `${h.take} | ${h.beat} | card=${h.card} | toast=${h.toast} | phase=${h.st?.phase} role=${h.st?.liveRole} beat=${h.st?.beat} status=${h.st?.status}`; };
{
  log('--- F06 first card waits; three fast arrows');
  const { browser, page, problems } = await open({}, T);
  await page.click('#btn-play');
  await waitCard(page, 'card-take');
  await page.waitForTimeout(4000);
  log('card after 4 s:', (await hud(page)).cardText);
  log('F25 buttons during intro:', await page.evaluate(() => ['undo', 'wait', 'hold', 'retake', 'prev'].map((b) => `${b}:${document.getElementById('btn-' + b).disabled ? 'off' : 'ON'}`).join(' ')));
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  log('after R R D with no delay:', await brief(page), JSON.stringify(await page.evaluate(() => globalThis.__chorus.session.live)));
  log('F17 live after load:', (await hud(page)).live);
  // F08 dead stage
  log('--- F08');
  await page.keyboard.press('h');
  await waitCard(page, 'card-stuck');
  log('stuck focus:', await page.evaluate(() => document.activeElement?.dataset?.act), '| live:', (await hud(page)).live);
  await page.keyboard.press('p'); await page.waitForTimeout(400);
  log('after P at stuck:', await brief(page));
  // F09 click on stage outside card
  const box = await page.locator('#stage').boundingBox();
  await page.mouse.click(box.x + 60, box.y + box.height - 60); await page.waitForTimeout(400);
  log('after stage click at stuck:', await brief(page));
  await page.mouse.click(box.x + 60, box.y + 60); await page.waitForTimeout(300);
  // overlay click (not on card)
  const ob = await page.locator('#stage-overlay').boundingBox();
  await page.mouse.click(ob.x + 20, ob.y + 20); await page.waitForTimeout(300);
  log('after overlay click at stuck:', await brief(page));
  // Enter retakes at stuck
  await page.keyboard.press('z'); await page.waitForTimeout(300);
  log('Z from stuck:', await brief(page));
  await page.keyboard.press('r'); await page.waitForTimeout(300);
  log('R:', await brief(page));
  await page.keyboard.press('z'); await page.waitForTimeout(300);
  log('Z restores retake:', await brief(page), await page.evaluate(() => globalThis.__chorus.session.live));
  // solve a1s1 and click beside result card
  await page.keyboard.press('r'); await page.waitForTimeout(200);
  const t0 = Date.now();
  await press(page, 'RRDDLLW', 40);
  const tKeys = Date.now();
  await waitCard(page, 'card-result');
  log('F21 last key -> result card ms:', Date.now() - tKeys);
  await page.waitForTimeout(1500);
  await page.mouse.click(box.x + 60, box.y + box.height - 60); await page.waitForTimeout(500);
  await page.mouse.click(ob.x + 20, ob.y + 20); await page.waitForTimeout(500);
  log('after clicks beside result card:', await brief(page));
  // Enter -> next scene
  await page.keyboard.press('Enter');
  await waitCard(page, 'card-take'); await page.waitForTimeout(300);
  log('scene 2 intro:', await brief(page), '| live:', (await hud(page)).live);
  // F10 in a1s2: record A, 2 beats B, P, Z
  await press(page, 'RWLLW', 60);
  const ti = Date.now();
  await page.waitForFunction(() => globalThis.__chorus.state().phase === 'play' && globalThis.__chorus.state().liveRole === 1);
  log('F21 interlude ms (end of take to playable):', Date.now() - ti);
  await press(page, 'RR', 80);
  log('B 2 beats:', await brief(page));
  await page.keyboard.press('p'); await page.waitForTimeout(300);
  log('after P:', await brief(page));
  await page.keyboard.press('z'); await page.waitForTimeout(300);
  log('after Z:', await brief(page), JSON.stringify(await page.evaluate(() => [globalThis.__chorus.session.recorded, globalThis.__chorus.session.live])));
  // P then move then Z: should NOT resurrect
  await page.keyboard.press('p'); await page.waitForTimeout(200);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
  await page.keyboard.press('z'); await page.waitForTimeout(200);
  await page.keyboard.press('z'); await page.waitForTimeout(300);
  log('P, R, Z, Z:', await brief(page), JSON.stringify(await page.evaluate(() => [globalThis.__chorus.session.recorded, globalThis.__chorus.session.live])));
  // F11: record A again, B one beat, reload
  await press(page, 'RWLLW', 60);
  await page.waitForFunction(() => globalThis.__chorus.state().phase === 'play' && globalThis.__chorus.state().liveRole === 1);
  await press(page, 'R', 80);
  log('saved progress:', JSON.stringify(await page.evaluate(() => globalThis.__chorus.progress())));
  await page.reload(); await page.waitForSelector('#screen-title:not([hidden])');
  log('title button after reload:', await page.textContent('#btn-play'));
  await page.click('#btn-play'); await waitCard(page, 'card-take'); await page.waitForTimeout(300);
  log('restored intro card:', (await hud(page)).cardText);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(500);
  log('after key:', await brief(page), JSON.stringify(await page.evaluate(() => [globalThis.__chorus.session.recorded, globalThis.__chorus.session.live])));
  // restore then undo across takes
  for (let i = 0; i < 4; i++) { await page.keyboard.press('z'); await page.waitForTimeout(250); log(' Z:', await brief(page)); }
  // F26 pause: solve, Esc during opening night
  await page.keyboard.press('r'); await page.waitForTimeout(200);
  await press(page, 'W', 60); // A: now at beat? print
  log('state before finishing:', await brief(page));
  await browser.close();
  log('problems', problems);
}
