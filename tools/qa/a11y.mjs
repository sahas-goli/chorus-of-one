// Contrast ratios of visible text against its effective background, per screen; ARIA inventory.
import { open, BASE } from './lib.mjs';
const { browser, page } = await open({}, BASE + '?test=1');
await page.waitForSelector('#screen-title:not([hidden])');
const audit = (label) => page.evaluate((label) => {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) stack.push(c); if (c.a === 1) break; } let base = { r: 14, g: 8, b: 12, a: 1 }; for (const c of stack.reverse()) base = over(c, base); return base; };
  const rows = new Map();
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('[hidden]') || el.closest('.sr-only') || !el.checkVisibility?.()) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) continue;
    const cs = getComputedStyle(el); const fg0 = parse(cs.color); const bg = bgOf(el); const op = [...(function* () { for (let e = el; e; e = e.parentElement) yield parseFloat(getComputedStyle(e).opacity); })()].reduce((a, b) => a * b, 1);
    const fg = over({ ...fg0, a: fg0.a * op }, bg); const l1 = lum(fg), l2 = lum(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const key = `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}${el.disabled || el.closest('[disabled]') ? '[disabled]' : ''}`;
    if (!rows.has(key)) rows.set(key, `${ratio.toFixed(2)} ${key} ${parseFloat(cs.fontSize).toFixed(1)}px "${el.textContent.trim().slice(0, 28)}"${cs.backgroundImage !== 'none' ? ' (bg image/gradient: approx)' : ''}`);
  }
  return [label, ...[...rows.values()].sort((a, b) => parseFloat(a) - parseFloat(b))];
}, label);
const show = (r) => console.log(r.join('\n  '));
show(await audit('TITLE'));
await page.click('#btn-settings'); show(await audit('SETTINGS')); await page.keyboard.press('Escape');
await page.click('#btn-scenes'); await page.waitForTimeout(200); show(await audit('SELECT (locked)'));
await page.keyboard.press('Escape'); await page.click('#btn-credits'); show(await audit('CREDITS')); await page.keyboard.press('Escape');
await page.evaluate(() => { document.activeElement?.blur(); window.__chorus.loadScene('a3s2'); }); await page.waitForTimeout(400); show(await audit('TAKE CARD a3s2'));
await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); show(await audit('PLAY a3s2'));
await page.evaluate(() => window.__chorus.loadScene('a3s1')); await page.waitForFunction(() => window.__chorus.state().phase === 'play'); await page.keyboard.press('h'); await page.waitForSelector('.card-stuck'); show(await audit('STUCK'));
console.log('ARIA:', JSON.stringify(await page.evaluate(() => ({
  buttonsNoName: [...document.querySelectorAll('button')].filter((b) => !(b.getAttribute('aria-label') || b.textContent.trim())).map((b) => b.id || b.className),
  live: [...document.querySelectorAll('[aria-live],[role=status],[role=alert]')].map((e) => `${e.id}:${e.getAttribute('aria-live') || e.getAttribute('role')}`),
  stuckCard: document.querySelector('.card-stuck')?.outerHTML.slice(0, 120), focus: document.activeElement.tagName,
  track: document.getElementById('beat-track').getAttribute('role'), rowHeaders: [...document.querySelectorAll('.track-role')].map((e) => e.textContent.trim()),
  stage: document.getElementById('stage').getAttribute('aria-label'), toastRole: document.getElementById('toast').getAttribute('role'),
}))));
// focus trap in stuck card / result card
const seq = []; for (let i = 0; i < 12; i += 1) { await page.keyboard.press('Tab'); seq.push(await page.evaluate(() => document.activeElement.id || document.activeElement.dataset.act || document.activeElement.tagName)); }
console.log('Tab order with stuck card open:', seq.join(' > '));
// reduced motion via OS preference
await browser.close();
{
  const { browser: b2, page: p2 } = await open({ reducedMotion: 'reduce' }, BASE + '?test=1');
  await p2.waitForSelector('#screen-title:not([hidden])');
  console.log('prefers-reduced-motion -> data-motion', await p2.evaluate(() => document.documentElement.dataset.motion));
  await p2.keyboard.press('Enter'); const t0 = Date.now(); await p2.waitForFunction(() => window.__chorus.state().phase === 'play'); console.log('intro card ms under reduced motion', Date.now() - t0);
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight']) await p2.keyboard.press(k);
  const t1 = Date.now(); await p2.waitForSelector('.card-result'); console.log('solve -> result card ms (reduced)', Date.now() - t1);
  await b2.close();
}
{
  const { browser: b3, page: p3 } = await open({}, BASE + '?test=1');
  await p3.waitForSelector('#screen-title:not([hidden])'); await p3.keyboard.press('Enter'); await p3.waitForFunction(() => window.__chorus.state().phase === 'play');
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight']) await p3.keyboard.press(k);
  const t1 = Date.now(); await p3.waitForSelector('.card-result'); console.log('solve -> result card ms (full motion, no skip)', Date.now() - t1);
  await b3.close();
}
