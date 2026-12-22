import { open, shot, hud, waitCard, press, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const KEY = 'chorus-of-one:save';
const seedRaw = (raw) => `if (!sessionStorage.getItem('seeded')) { localStorage.setItem('${KEY}', ${JSON.stringify(raw)}); sessionStorage.setItem('seeded','1'); }`;
for (const [name, raw] of [
  ['future version', JSON.stringify({ version: 99, solved: { a1s1: { clean: true, brisk: true, improv: false, steps: 6 } }, settings: { unlockAll: true } })],
  ['unknown ids + __proto__', '{"version":1,"solved":{"zzz":{"clean":true},"__proto__":{"clean":true},"constructor":{"clean":true},"a1s1":{"clean":true,"brisk":false,"improv":false,"steps":9}},"settings":{}}'],
  ['all solved', JSON.stringify({ version: 1, solved: Object.fromEntries(['a1s1','a1s2','a1s3','a1s4','a1s5','a1s6','a2s1','a2s2','a2s3','a2s4','a2s5','a2s6','a3s1','a3s2','a3s3','a3s4','a3s5','a3s6','a3s7'].map((id) => [id, { clean: true, improv: true, brisk: true, steps: 1 }])), settings: { muted: true, seenControls: true } })],
]) {
  const { browser, page, problems } = await open({}, T, seedRaw(raw));
  await page.click('#btn-scenes'); await page.waitForTimeout(200);
  log(`[${name}]`, await page.textContent('#select-progress'), '| open cards', await page.evaluate(() => document.querySelectorAll('.scene-card:not([disabled])').length), '| stored after load:', (await page.evaluate((k) => localStorage.getItem(k), KEY)).slice(0, 90));
  if (name === 'all solved') {
    await shot(page, 'v7-select');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    log(' title button:', await page.textContent('#btn-play'));
    await page.keyboard.press('Enter'); await waitCard(page, 'card-take');
    log(' Enter on title opens:', (await hud(page)).title);
    // real-key finale to credits
    await press(page, 'RRWWRRWWRRRDD', 40);
    await page.waitForFunction(() => globalThis.__chorus.state().phase === 'play' && globalThis.__chorus.state().liveRole === 3);
    await press(page, 'WWDWWWDDDWWWW', 40);
    await page.waitForFunction(() => globalThis.__chorus.state().phase === 'opening'); await page.waitForTimeout(2600);
    await shot(page, 'v7-finale-opening');
    await waitCard(page, 'card-result'); await page.waitForTimeout(1500); await shot(page, 'v7-finale-result');
    await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    log(' after Enter on finale result: screen', await page.evaluate(() => document.body.dataset.screen), '|', await page.textContent('#credits-heading'), '| finale line hidden:', await page.evaluate(() => document.getElementById('finale-line').hidden));
    await shot(page, 'v7-credits');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    log(' title button after finishing:', await page.textContent('#btn-play'));
    await page.click('#btn-play'); await waitCard(page, 'card-take');
    log(' Continue after 20/20 opens:', (await hud(page)).title);
  }
  log(' problems', problems);
  await browser.close();
}
for (const [name, vp] of [['2560', { width: 2560, height: 1440 }], ['1366', { width: 1366, height: 650 }]]) {
  const { browser, page } = await open({ viewport: vp }, T, seedRaw(JSON.stringify({ version: 1, solved: {}, settings: { unlockAll: true, muted: true } })));
  await shot(page, `v7-title-${name}`);
  await page.evaluate(() => globalThis.__chorus.loadScene(19)); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
  await shot(page, `v7-play-${name}`);
  log(name, 'fonts:', await page.evaluate(() => ['#scene-title', '#scene-direction', '#take-status', '.ctl-label'].map((s) => `${s} ${getComputedStyle(document.querySelector(s)).fontSize}`).join(', ')), 'stage css', await page.evaluate(() => { const c = document.getElementById('stage'); return [c.clientWidth, c.clientHeight]; }));
  await browser.close();
}
