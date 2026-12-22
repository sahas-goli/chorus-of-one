// Acts II and III by key presses; unlock via the Settings UI using keyboard only.
import { open, shot, hud, press, waitPlayable, waitCard } from './lib.mjs';
import { LEVELS } from '../../src/levels.js';
const { browser, page, problems } = await open();
await page.waitForSelector('#screen-title:not([hidden])');
// keyboard only: Tab order on title
const order = [];
for (let i = 0; i < 7; i += 1) { await page.keyboard.press('Tab'); order.push((await hud(page)).focus); }
console.log('title tab order', order);
await page.focus('#btn-settings'); await page.keyboard.press('Enter');
await page.waitForTimeout(200);
const dOrder = [];
for (let i = 0; i < 7; i += 1) { dOrder.push((await hud(page)).focus); await page.keyboard.press('Tab'); }
console.log('settings tab order', dOrder);
await page.focus('#set-unlock'); await page.keyboard.press('Space');
await shot(page, 'p2-settings');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
console.log('after esc', JSON.stringify(await hud(page)));
await page.focus('#btn-scenes'); await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await page.screenshot({ path: (await import('./lib.mjs')).OUT + '/p2-select.png', fullPage: true });
console.log('select focus', (await hud(page)).focus);
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['a2s1', 'a2s4', 'a2s5', 'a3s1', 'a3s4', 'a3s6'];
for (const id of ids) {
  const index = LEVELS.findIndex((d) => d.id === id);
  const def = LEVELS[index];
  if ((await hud(page)).screen !== 'select') { await page.click('.card-result [data-act="scenes"]'); await page.waitForTimeout(300); }
  await page.focus(`.scene-card[data-index="${index}"]`); await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  await shot(page, `p2-${id}-card`);
  console.log(id, 'CARD', JSON.stringify(await hud(page)));
  const given = def.given?.length ?? 0;
  for (let role = given; role < def.solution.length; role += 1) {
    await waitPlayable(page);
    await page.waitForTimeout(650);
    await shot(page, `p2-${id}-take${role + 1}-start`);
    const s = def.solution[role];
    for (let b = 0; b < s.length; b += 1) {
      await press(page, s[b]);
      await page.waitForTimeout(260);
      if (b < s.length - 1 && (b % 2 === 1 || def.act === 3)) await shot(page, `p2-${id}-take${role + 1}-b${b + 1}`);
    }
    console.log(id, 'after take', role + 1, JSON.stringify(await hud(page)));
  }
  await waitCard(page, 'card-result');
  await page.waitForTimeout(1300);
  await shot(page, `p2-${id}-result`);
  console.log(id, 'RESULT', (await hud(page)).cardText);
}
console.log('problems', problems);
await browser.close();
