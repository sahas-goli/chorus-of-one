import { open, shot, hud, unlockAll, openScene, press, waitCard, BASE } from './lib.mjs';
const T = BASE + '?test=1';
const log = (...a) => console.log(...a);
const brief = async (page) => { const h = await hud(page); return `${h.take} | ${h.beat} | card=${h.card} | toast=${h.toast} | phase=${h.st?.phase} mode=${h.st?.mode} role=${h.st?.liveRole} beat=${h.st?.beat} status=${h.st?.status} paused=${h.st?.paused}`; };
const sess = (page) => page.evaluate(() => JSON.stringify([globalThis.__chorus.session.recorded, globalThis.__chorus.session.live]));
const KEY = 'chorus-of-one:save';
{
  const { browser, page, problems } = await open({}, T);
  await unlockAll(page);
  log('--- F26 pause during opening night (a2s3, 13 beats)');
  await openScene(page, 8);
  await press(page, 'DRRLLLWUUURRR', 40);
  await page.waitForFunction(() => globalThis.__chorus.state().phase === 'play' && globalThis.__chorus.state().liveRole === 1);
  await press(page, 'WWWRRRRRWWWWW', 40);
  await page.waitForFunction(() => globalThis.__chorus.state().phase === 'opening');
  await page.waitForTimeout(900);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const a = await brief(page); await shot(page, 'v3-paused-opening'); await page.waitForTimeout(4000); const b = await brief(page);
  log(a); log(b);
  // resize while paused -> repaint?
  await page.setViewportSize({ width: 1000, height: 700 }); await page.waitForTimeout(500); await shot(page, 'v3-paused-resized');
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  log('resumed:', await brief(page));
  await waitCard(page, 'card-result');
  // Replay from result then Esc -> title mid replay -> back
  await page.click('[data-act=replay]'); await page.waitForTimeout(1500);
  log('replay:', await brief(page));
  await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value=title]'); await page.waitForTimeout(3000);
  log('title after quitting mid replay; screen:', await page.evaluate(() => document.body.dataset.screen), JSON.stringify(await page.evaluate(() => globalThis.__chorus.attract())));
  log('--- leave/return to title 40 times, heap + listeners');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const m = await cdp.send('Runtime.getHeapUsage'); return (m.usedSize / 1e6).toFixed(2); };
  const counts = async () => { const { metrics } = await cdp.send('Performance.getMetrics'); const g = (n) => metrics.find((m) => m.name === n)?.value; return `listeners=${g('JSEventListeners')} nodes=${g('Nodes')}`; };
  await cdp.send('Performance.enable');
  log('heap before', await heap(), await counts());
  for (let i = 0; i < 40; i++) {
    await page.click('#btn-scenes'); await page.keyboard.press('Escape');
    await page.click('#btn-credits'); await page.keyboard.press('Escape');
    await page.click('#btn-play'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await page.click('#dlg-menu button[value=title]');
    await page.waitForTimeout(60);
  }
  log('heap after', await heap(), await counts());
  await page.waitForTimeout(5000);
  log('attract still running:', JSON.stringify(await page.evaluate(() => globalThis.__chorus.attract())));
  await shot(page, 'v3-title-after-40');
  log('problems', problems);
  await browser.close();
}
// Storage cases with tape scene a3s4 (index 15, id a3s4)
const cases = {
  'mismatched tape (old tape scripts)': { id: 'a3s4', recorded: ['RRRRRRRWWW', 'RRRRRWWWWW'], live: 'UU' },
  'tape scene, missing tapes': { id: 'a3s4', recorded: [], live: 'UU' },
  'wrong length recorded': { id: 'a1s2', recorded: ['RW'], live: 'R' },
  'live too long': { id: 'a1s2', recorded: ['RWLLW'], live: 'RRRRRRRR' },
  'too many recorded': { id: 'a1s2', recorded: ['RWLLW', 'RRRRW', 'RRRRW'], live: '' },
  'bad chars': { id: 'a1s2', recorded: ['RWLLX'], live: 'Q' },
  'unknown id': { id: 'zzz', recorded: [], live: 'R' },
  'recorded not array': { id: 'a1s2', recorded: 'RWLLW', live: 'R' },
  'valid tape progress': { id: 'a3s4', recorded: ['RRWRRRRWWW', 'RRRRRWWWWW', 'UUWWURRUUW'], live: 'WWU' },
  'valid, live complete and stuck': { id: 'a1s1', recorded: [], live: 'WWWWWWW' },
  'valid, live complete, can advance': { id: 'a1s2', recorded: [], live: 'RWLLW' },
  'valid, complete solved (should not be saved normally)': { id: 'a1s1', recorded: [], live: 'RRDDLLW' },
};
for (const [name, progress] of Object.entries(cases)) {
  const save = { version: 1, solved: {}, progress, settings: { muted: true, reducedMotion: null, unlockAll: true, seenControls: true } };
  const { browser, page, problems } = await open({}, T, `if (!sessionStorage.getItem('seeded')) { localStorage.setItem('${KEY}', ${JSON.stringify(JSON.stringify(save))}); sessionStorage.setItem('seeded', '1'); }`);
  const idx = await page.evaluate((id) => globalThis.__chorus.levels.findIndex((l) => l.id === id), progress.id);
  await page.click('#btn-scenes');
  await page.click(`.scene-card[data-index="${idx < 0 ? 0 : idx}"]`);
  await waitCard(page, 'card-take'); await page.waitForTimeout(200);
  const c = (await hud(page)).cardText.slice(0, 70);
  await page.keyboard.press('Enter'); await page.waitForTimeout(3500);
  log(`[${name}] card: ${c}\n    -> ${await brief(page)} ${await sess(page)} ${problems.join(';')}`);
  if (name.startsWith('valid tape')) {
    for (let i = 0; i < 5; i++) { await page.keyboard.press('z'); await page.waitForTimeout(250); }
    log('    after 5 Z:', await brief(page), await sess(page));
    await page.keyboard.press('p'); await page.waitForTimeout(250); await page.keyboard.press('p'); await page.waitForTimeout(250);
    log('    after P P:', await brief(page), await sess(page), 'saved:', JSON.stringify(await page.evaluate(() => globalThis.__chorus.progress())));
  }
  await browser.close();
}
