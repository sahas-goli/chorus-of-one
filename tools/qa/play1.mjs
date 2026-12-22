// New-player playthrough of Act I with real keys, no test hook. Screenshots at each step.
import { open, shot, hud, press, waitPlayable, waitCard, KEYS } from './lib.mjs';
import { LEVELS } from '../../src/levels.js';
const { browser, page, problems, requests } = await open();
await page.waitForSelector('#screen-title:not([hidden])');
await page.waitForTimeout(600);
await shot(page, 'p1-00-title');
console.log('title focus', (await hud(page)).focus);
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
await shot(page, 'p1-01-takecard');
console.log(JSON.stringify(await hud(page)));
for (let i = 0; i < 6; i += 1) {
  const def = LEVELS[i];
  await waitPlayable(page);
  await page.waitForTimeout(700);
  await shot(page, `p1-${def.id}-start`);
  console.log(def.id, 'START', JSON.stringify(await hud(page)));
  for (let role = 0; role < def.solution.length; role += 1) {
    await waitPlayable(page);
    await page.waitForTimeout(650);
    if (role > 0) { await shot(page, `p1-${def.id}-take${role + 1}-start`); console.log(def.id, 'TAKE', role + 1, JSON.stringify(await hud(page))); }
    const s = def.solution[role];
    const half = Math.ceil(s.length / 2);
    await press(page, s.slice(0, half), 220);
    await page.waitForTimeout(250);
    await shot(page, `p1-${def.id}-take${role + 1}-mid`);
    await press(page, s.slice(half), 220);
    if (role < def.solution.length - 1) { await page.waitForTimeout(900); await shot(page, `p1-${def.id}-take${role + 1}-end`); console.log(def.id, 'ENDTAKE', JSON.stringify(await hud(page))); }
  }
  await page.waitForTimeout(1200);
  await shot(page, `p1-${def.id}-opening-card`);
  await page.waitForTimeout(2200);
  await shot(page, `p1-${def.id}-opening-run`);
  await waitCard(page, 'card-result');
  await page.waitForTimeout(1300);
  await shot(page, `p1-${def.id}-result`);
  console.log(def.id, 'RESULT', JSON.stringify(await hud(page)));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
}
console.log('problems', problems);
console.log('requests', [...new Set(requests)]);
console.log('ls', await page.evaluate(() => localStorage.getItem('chorus-of-one:save')));
await browser.close();
