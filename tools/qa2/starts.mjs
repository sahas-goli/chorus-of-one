import { open, shot, unlockAll, openScene, hud } from './lib.mjs';
const { browser, page, problems } = await open();
await unlockAll(page);
for (let i = 0; i < 20; i++) {
  await openScene(page, i);
  await page.waitForTimeout(300);
  if (i >= 12 || i === 1) await shot(page, `start-${i}-card`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await shot(page, `start-${i}`);
  const h = await hud(page);
  console.log(i, h.title, '|', h.take, '|', h.beat);
}
console.log(problems);
await browser.close();
