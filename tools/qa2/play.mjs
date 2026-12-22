// node tools/qa2/play.mjs <sceneIndex> "<keys>" [tag] [WxH]
// keys: U D L R W(space) Z(undo) H(hold) T(tapes) G(paths) P(prev) X(retake) E(enter) |(wait for next take) .(300ms) s(screenshot)
import { open, shot, hud, unlockAll, openScene, KEYS, noCard } from './lib.mjs';
const [idx, keys = '', tag = `s${idx}`, size = '1280x800'] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const { browser, page, problems } = await open({ viewport: { width: w, height: h } }, undefined);
await unlockAll(page);
await openScene(page, Number(idx));
await page.waitForTimeout(400);
await shot(page, `${tag}-card`);
const map = { ...KEYS, Z: 'z', H: 'h', T: 't', G: 'g', P: 'p', X: 'r', E: 'Enter' };
let n = 0; let first = true;
for (const k of keys) {
  if (k === '|') { await page.waitForTimeout(900); await page.waitForFunction(() => !document.getElementById('btn-wait').disabled || document.querySelector('.card-stuck,.card-result'), null, { timeout: 15000 }); await page.waitForTimeout(500); continue; }
  if (k === '.') { await page.waitForTimeout(300); continue; }
  if (k === 's') { await shot(page, `${tag}-${n++}`); continue; }
  await page.keyboard.press(map[k]);
  await page.waitForTimeout(first ? 700 : 220); first = false;
}
if (!keys) { await page.keyboard.press('Enter'); await page.waitForTimeout(900); }
await page.waitForTimeout(700);
await shot(page, `${tag}-end`);
try { await page.waitForFunction(() => document.querySelector('.card-stuck,.card-result') || !document.getElementById('btn-wait').disabled, null, { timeout: 20000 }); } catch {}
await page.waitForTimeout(1300);
const s = await hud(page);
console.log(JSON.stringify({ take: s.take, beat: s.beat, card: s.card, cardText: s.cardText, toast: s.toast }));
if (s.card) await shot(page, `${tag}-result`);
if (problems.length) console.log('PROBLEMS', problems);
await browser.close();
