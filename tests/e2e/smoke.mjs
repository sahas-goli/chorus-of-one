#!/usr/bin/env node
/**
 * Browser smoke test against the shipped scenes (src/levels.js): plays scenes from their
 * stored solutions with real key presses, solves every scene through the ?test=1 hook, checks
 * the stuck card, nudges, skipping, the curtain-call finale and the phone layouts, and saves
 * screenshots to docs/screenshots/.
 *
 *   npm run e2e            checks only
 *   npm run screenshots    the same run, and writes docs/screenshots/*.png
 *
 * Nothing here names a scene: scenes are picked by what they contain, so the test follows
 * src/levels.js as it changes.
 */
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SHOTS = join(ROOT, 'docs', 'screenshots');
const WRITE_SHOTS = process.argv.includes('--screenshots');
const KEYS = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight', W: 'Space' };

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(join(globalRoot, 'noop.js'))('playwright');
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function startServer(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, 'tools', 'serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
    child.once('error', reject);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('http://')) resolve(child);
    });
    setTimeout(() => reject(new Error('server did not start')), 8000);
  });
}

async function main() {
  const { LEVELS } = await import('../../src/levels.js');
  const { parseLevel } = await import('../../src/core/level.js');
  const { countSteps } = await import('../../src/core/sim.js');
  const { goalOf, handoffs } = await import('../../src/ui/handoff.js');
  const givenOf = (def) => (Array.isArray(def.given) ? def.given.length : 0);
  const has = (def, chars) => [...chars].every((ch) => def.map.some((row) => row.includes(ch)));
  const roles = (def) => def.solution.length;
  const pick = (test, what) => {
    const def = LEVELS.find(test);
    assert.ok(def, `src/levels.js has ${what}`);
    return def;
  };
  const first = LEVELS[0];
  const last = LEVELS[LEVELS.length - 1];
  const duet = pick((def) => roles(def) === 2 && givenOf(def) === 0 && has(def, 'Aa'), 'a two-role scene with a door');
  const props = LEVELS.filter((def) => givenOf(def) === 0 && has(def, 'oA')).sort((x, y) => roles(y) - roles(x))[0];
  assert.ok(props, 'src/levels.js has a scene with a crate and a door');
  const tapes = pick((def) => givenOf(def) > 0, 'a scene with tapes');
  const mostRoles = Math.max(...LEVELS.map(roles));
  const finale = LEVELS.filter((def) => roles(def) === mostRoles).at(-1);
  if (WRITE_SHOTS) mkdirSync(SHOTS, { recursive: true });

  const { chromium } = await loadPlaywright();
  const port = await freePort();
  const server = await startServer(port);
  const base = `http://localhost:${port}/index.html?test=1`;
  // A first visit has "Play in tempo" on. The scenes as plain puzzles are tested with it off.
  const plain = `${base}&tempo=0`;
  const problems = [];
  const browser = await chromium.launch();
  const watch = (page) => {
    // Warnings count too: the game must not provoke the browser (autoplay policy, for one).
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(`console ${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    page.on('requestfailed', (request) => problems.push(`request failed: ${request.url()}`));
    page.on('response', (response) => {
      if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
    });
  };
  const state = (page) => page.evaluate(() => window.__chorus.state());
  const waitPhase = (page, phase) =>
    page.waitForFunction((want) => window.__chorus.state().phase === want, phase, { timeout: 20000 });
  const shot = async (page, name, options = {}) => {
    if (WRITE_SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), ...options });
  };
  /** Opens a scene and leaves its first card up. */
  const open = async (page, def, { keep = false } = {}) => {
    // Scenes are opened fresh unless the test is about restoring a saved rehearsal.
    await page.evaluate(([id, fresh]) => window.__chorus.loadScene(id, { fresh }), [def.id, !keep]);
    await waitPhase(page, 'intro');
  };
  /** Opens a scene and lifts its first card. */
  const load = async (page, def) => {
    await open(page, def);
    await page.keyboard.press('Enter');
    await waitPhase(page, 'play');
  };
  const press = async (page, script) => {
    for (const action of script) await page.keyboard.press(KEYS[action]);
  };
  /** Waits until the between-takes card is up and waiting for the player. */
  const cardUp = (page) => page.waitForFunction(() => window.__chorus.state().cardUp, null, { timeout: 20000 });
  /** Waits for the between-takes card, lifts it with Enter and lets the short guard after it pass. */
  const nextTake = async (page) => {
    await cardUp(page);
    await page.waitForSelector('.card-take');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'play');
    await page.waitForTimeout(150);
  };
  /**
   * Plays the player's roles from the stored solution with real key presses, starting at
   * `fromRole` (whose first `skipBeats` beats are already played) up to `stopRole`.
   */
  const playRoles = async (page, def, stopRole = roles(def), fromRole = givenOf(def), skipBeats = 0) => {
    for (let role = fromRole; role < stopRole; role += 1) {
      await press(page, def.solution[role].slice(role === fromRole ? skipBeats : 0));
      if (role + 1 < roles(def)) await nextTake(page);
    }
  };
  /** True when the element is wholly inside the window and nothing lies on top of it. */
  const reachable = (page, selector) => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const box = el.getBoundingClientRect();
    const inside = box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth && box.height >= 40;
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return inside && (top === el || el.contains(top));
  }, selector);
  /**
   * V02: the two status lines wrap only between their parts. Every part is one line high
   * and stays inside the status column, and no text is left outside a part.
   */
  const statusWraps = (page) => page.evaluate(() => {
    const column = document.querySelector('.track-status').getBoundingClientRect();
    const problems = [];
    for (const id of ['take-status', 'beat-status']) {
      const line = document.getElementById(id);
      const loose = [...line.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      if (loose.length) problems.push(`${id}: text outside a part`);
      const oneLine = parseFloat(getComputedStyle(line).lineHeight) || parseFloat(getComputedStyle(line).fontSize) * 1.45;
      for (const part of line.querySelectorAll('.seg')) {
        const box = part.getBoundingClientRect();
        if (box.height > oneLine * 1.5) problems.push(`${id}: "${part.textContent}" is broken over two lines`);
        if (box.right > column.right + 0.5) problems.push(`${id}: "${part.textContent}" runs out of the column`);
      }
    }
    return problems;
  });
  /**
   * V02: puts the longest status lines on screen (a tape scene with a par, one beat before
   * its solved curtain, flubs counted) and checks how they wrap.
   */
  const wordy = LEVELS.filter((def) => givenOf(def) > 0 && def.par !== null && def.par !== undefined).sort((x, y) => roles(y) - roles(x) || y.beats - x.beats)[0];
  const checkStatus = async (page, size) => {
    await page.evaluate((id) => window.__chorus.loadScene(id), wordy.id);
    await page.evaluate((scripts) => window.__chorus.solveWith(scripts), wordy.solution);
    await page.evaluate(() => window.__chorus.skip());
    await waitPhase(page, 'result');
    await page.keyboard.press('z');
    await waitPhase(page, 'play');
    await page.waitForTimeout(150);
    assert.match(await page.locator('#take-status').textContent(), /Take \d of \d \+ \d on tape · Role [A-D]/);
    assert.match(await page.locator('#beat-status').textContent(), /Beat \d+\/\d+ · Your moves \d+ · Par \d+ · \d+ flubs?/, `V02: ${wordy.id} shows every part of the status line`);
    assert.deepEqual(await statusWraps(page), [], `V02: ${wordy.id}: the status lines wrap only at their separators at ${size}`);
  };
  /** Waits until a movement key would be played (no card up, the curtain risen). */
  const ready = (page) => page.waitForFunction(() => window.__chorus.state().acceptsMoves, null, { timeout: 20000 });
  /** True when every row of the beat track is wholly in view, inside its panel and the window. */
  const rowsInView = (page) => page.evaluate(() => {
    const panel = document.querySelector('.track-panel').getBoundingClientRect();
    return [...document.querySelectorAll('.track-row')].every((row) => {
      const box = row.getBoundingClientRect();
      return box.height > 0 && box.top >= panel.top - 0.5 && box.bottom <= Math.min(panel.bottom, window.innerHeight) + 0.5;
    });
  });
  /** True when two boxes share no pixel. */
  const apart = (a, b) => a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;
  /** The docked "not working yet" card leaves the whole stage in view, inside the window. */
  const dockedClear = async (page, what) => {
    const size = page.viewportSize();
    const card = await page.locator('.card-stuck').boundingBox();
    const stage = await page.locator('#stage').boundingBox();
    assert.ok(card && stage, `${what}: the card and the stage are rendered`);
    assert.ok(apart(card, stage), `${what}: the card does not cover the stage`);
    assert.ok(card.x >= 0 && card.y >= 0 && card.x + card.width <= size.width + 0.5 && card.y + card.height <= size.height + 0.5, `${what}: the card is inside the window`);
    assert.ok(stage.height >= 149 && stage.y >= 0 && stage.y + stage.height <= size.height + 0.5, `${what}: the stage is still shown whole (${stage.height}px high)`);
    for (const act of ['undo', 'retake']) {
      const box = await page.locator(`.card-stuck [data-act="${act}"]`).boundingBox();
      assert.ok(box && box.height >= 43.5 && box.y + box.height <= size.height + 0.5, `${what}: ${act} is reachable`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${what}: no horizontal scroll`);
  };
  /** A take for the first scene that ends beside the mark: the long way round. */
  const wrongWay = 'LLDDDRR';

  try {
    /* ---------------- desktop: title, attract replay, scene select ---------------- */
    /* ---------------- sixth review: W01 to W11 ---------------- */
    {
      const byId = (id) => pick((def) => def.id === id, `scene ${id}`);
      const [asIf, hold, billing, order] = ['a1s4', 'a2s7', 'a2s8', 'a3s9'].map(byId);
      const six = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const p6 = await six.newPage();
      watch(p6);
      await p6.goto(plain);
      await p6.waitForSelector('#screen-title:not([hidden])');
      const live = (text) => p6.waitForFunction((want) => new RegExp(want).test(document.getElementById('live').textContent), text, { timeout: 5000 });
      const toast = (text) => p6.waitForFunction((want) => !document.getElementById('toast').hidden && new RegExp(want).test(document.getElementById('toast').textContent), text, { timeout: 5000 });

      // W02: no par in the status line until the scene has been solved once.
      await load(p6, hold);
      assert.doesNotMatch(await p6.locator('#beat-status').textContent(), /Par/, 'W02: an unsolved scene does not name its par');
      // W10: the live region follows a wait and an undo.
      await press(p6, 'WWW');
      await live(`^Beat 4 of ${hold.beats}\\.$`);
      await p6.keyboard.press('ArrowLeft');
      await live(`Beat 5 of ${hold.beats}\\.$`);
      await p6.keyboard.press('Space');
      await live(`^Beat 6 of ${hold.beats}\\.$`);
      await p6.keyboard.press('z');
      await live(`^Back to beat 5 of ${hold.beats}\\.$`);
      assert.match(await p6.locator('#beat-status').textContent(), /Beat 5\//, 'W10: and so does the status line');
      await p6.evaluate((scripts) => window.__chorus.solveWith(scripts), hold.solution);
      await p6.evaluate(() => window.__chorus.skip());
      await waitPhase(p6, 'result');
      assert.match(await p6.locator('.result-summary').textContent(), new RegExp(`\\(par ${hold.par}\\)`), 'W02: the result card names the par');
      await p6.click('.card-result [data-act="again"]');
      await waitPhase(p6, 'intro');
      await p6.keyboard.press('Enter');
      await waitPhase(p6, 'play');
      assert.match(await p6.locator('#beat-status').textContent(), new RegExp(`Par ${hold.par}\\b`), 'W02: once solved, the status line names the par');

      // W09: a replaying role that walks into a shut door is named on screen with the door.
      await load(p6, asIf);
      await press(p6, asIf.solution[0]);
      await nextTake(p6);
      await press(p6, 'W'.repeat(asIf.beats - 1));
      await toast('^Role A flubbed: the .+ door was shut$');
      await p6.keyboard.press('Space');
      await p6.waitForSelector('.card-stuck');

      // W01: in II-8, record a wrong Role A, then B and C; the curtain fails; re-record only
      // Role A and the scene is solved with both ribbons.
      await load(p6, billing);
      await press(p6, 'W'.repeat(billing.beats));
      await nextTake(p6);
      await press(p6, billing.solution[1]);
      await nextTake(p6);
      await press(p6, billing.solution[2]);
      await p6.waitForSelector('.card-stuck');
      assert.equal((await state(p6)).fails, 1);
      assert.deepEqual(await p6.locator('.card-stuck [data-act^="amend"]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))), ['Re-record Role A', 'Re-record Role B'], 'W01: the card offers each other role');
      assert.equal(await p6.locator('.card-stuck [data-act="prev"]').count(), 0);
      await dockedClear(p6, 'desktop with two roles to re-record');
      // The key: 1 picks Role A, and Z straight away puts the card back.
      await p6.keyboard.press('1');
      await p6.waitForFunction(() => window.__chorus.state().amending === 0);
      await toast('^Re-recording Role A · the other takes are kept');
      assert.match(await p6.locator('#take-status').textContent(), /Re-recording Role A.* · the other takes replay/);
      await p6.keyboard.press('z');
      await p6.waitForSelector('.card-stuck');
      assert.equal((await state(p6)).amending, null, 'W01: undo calls the amendment off');
      assert.equal((await state(p6)).fails, 1, 'W01: the old curtain is not counted again');
      // The button on the card.
      await p6.click('.card-stuck [data-act="amend0"]');
      await p6.waitForFunction(() => window.__chorus.state().amending === 0 && window.__chorus.state().phase === 'play');
      assert.deepEqual(await p6.evaluate(() => window.__chorus.session.recorded.slice(1)), billing.solution.slice(1), 'W01: the later takes are kept');
      assert.equal(await p6.evaluate(() => window.__chorus.session.state.actors.length), 3, 'W01: and they are on stage');
      assert.deepEqual(await p6.locator('.track-row').evaluateAll((rows) => rows.map((row) => row.dataset.status)), ['live', 'recorded', 'recorded']);
      assert.ok(await p6.locator('#btn-prev').isDisabled(), 'W01: Prev role is off while a role is being re-recorded');
      await press(p6, billing.solution[0].slice(0, 3));
      // An interrupted amendment survives a reload.
      await p6.reload();
      await p6.waitForSelector('#screen-title:not([hidden])');
      assert.match(await p6.locator('#btn-play').textContent(), /Continue/);
      await open(p6, billing, { keep: true });
      assert.match(await p6.locator('.card-take').textContent(), /Take\s*again.*You were re-recording Role A\. The other takes replay beside you\./s, 'X09: the card of a restored re-recording says so');
      await p6.keyboard.press('Enter');
      await waitPhase(p6, 'play');
      const back = await state(p6);
      assert.deepEqual([back.amending, back.liveRole, back.beat], [0, 0, 3], 'W01: the amendment is restored where it stopped');
      await p6.waitForTimeout(700);
      await shot(p6, 'amend-role');
      await press(p6, billing.solution[0].slice(3));
      await p6.waitForFunction(() => window.__chorus.state().status === 'solved');
      await p6.evaluate(() => window.__chorus.skip());
      await waitPhase(p6, 'result');
      assert.equal(await p6.locator('.result-summary').textContent(), `${countSteps(billing.solution)} moves (par ${billing.par}) · no flubs`, 'W01: moves and flubs are those of the final scripts');
      assert.equal(await p6.locator('.award.earned').count(), 2, 'W01: Clean and Brisk');
      const kept = await p6.evaluate(() => window.__chorus.save().solved.a2s8);
      assert.ok(kept.clean && kept.brisk && kept.steps === countSteps(billing.solution));

      // W01: mid-take, an earlier role is picked in the role list; play comes back afterwards.
      await load(p6, duet);
      await press(p6, 'W'.repeat(duet.beats));
      await nextTake(p6);
      await press(p6, duet.solution[1].slice(0, 1));
      await p6.click('.track-row:nth-child(1) .role-pick');
      await p6.waitForFunction(() => window.__chorus.state().amending === 0);
      // X02: the take that was under way is kept, and the line on screen says so.
      await toast("^Re-recording Role A · the other takes are kept, and Role B's unfinished take comes back afterwards");
      assert.equal(await p6.locator('.track-row:nth-child(2) .role-pick:not([hidden])').count(), 0, 'W01: a role with no take cannot be picked');
      // The review's steps: one beat, then Undo twice. Role B is back with its beat.
      await press(p6, duet.solution[0].slice(0, 1));
      await p6.keyboard.press('z');
      await p6.keyboard.press('z');
      await p6.waitForFunction(() => window.__chorus.state().amending === null);
      assert.deepEqual([(await state(p6)).liveRole, (await state(p6)).beat], [1, 1], 'X02: undo out of the re-recording brings the unfinished take back');
      await toast('^Role A keeps its earlier take · Role B is back at beat 2');
      await p6.keyboard.press('1');
      await p6.waitForFunction(() => window.__chorus.state().amending === 0);
      await press(p6, duet.solution[0]);
      await cardUp(p6);
      assert.match(await p6.locator('.card-take').textContent(), /Role A's new take is in\..*Role B's take is back where you left it, at beat 2\./);
      await p6.keyboard.press('Enter');
      await waitPhase(p6, 'play');
      await p6.waitForTimeout(150);
      assert.deepEqual([(await state(p6)).amending, (await state(p6)).liveRole, (await state(p6)).beat], [null, 1, 1], 'X02: the unfinished take is live again after the re-recording');
      await press(p6, duet.solution[1].slice(1));
      await p6.waitForFunction(() => window.__chorus.state().status === 'solved');
      await p6.evaluate(() => window.__chorus.skip());
      await waitPhase(p6, 'result');

      // W07: nudges asked for stay on an unsolved scene, but not once it is solved.
      await load(p6, order);
      const mine = order.solution.length - givenOf(order);
      for (let role = 0; role < mine; role += 1) {
        await p6.keyboard.press('h');
        if (role + 1 < mine) await nextTake(p6);
      }
      await p6.waitForSelector('.card-stuck');
      await p6.keyboard.press('r');
      await p6.keyboard.press('h');
      await p6.waitForSelector('.card-stuck [data-act="nudge"]');
      await p6.click('.card-stuck [data-act="nudge"]');
      assert.equal(await p6.locator('.card-stuck .nudge-text').textContent(), order.nudge);
      assert.doesNotMatch(order.nudge + order.nudge2 + billing.nudge + billing.nudge2, /numbered/, 'W06: roles are lettered');
      await p6.click('.card-stuck [data-act="hide-nudge"]');
      assert.equal(await p6.locator('.card-stuck .stuck-nudge').count(), 0, 'W07: Hide takes the nudge off the card');
      assert.match(await p6.locator('.card-stuck [data-act="nudge"]').textContent(), /Show the nudge/);
      await p6.click('.card-stuck [data-act="nudge"]');
      assert.equal(await p6.locator('.card-stuck .nudge-text').textContent(), order.nudge, 'W07: and it can be asked for again');
      await p6.evaluate(() => window.__chorus.loadScene('a3s9'));
      await p6.keyboard.press('Enter');
      await p6.waitForSelector('.card-stuck .stuck-nudge');
      await p6.evaluate((scripts) => window.__chorus.solveWith(scripts), order.solution);
      await p6.evaluate(() => window.__chorus.skip());
      await waitPhase(p6, 'result');
      await p6.keyboard.press('z');
      await waitPhase(p6, 'play');
      assert.ok(await p6.isHidden('#nudge-line'), 'W07: a solved scene does not show the nudge');
      await p6.evaluate(() => window.__chorus.loadScene('a3s9'));
      await p6.keyboard.press('Enter');
      await waitPhase(p6, 'play');
      assert.ok(await p6.isHidden('#nudge-line'), 'W07: nor when it is opened again');

      // W08: the Bravo card covers no actor in the final pose, in the four layouts reviewed.
      const covered = async (page, def) => {
        await page.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), def.id);
        await page.evaluate((scripts) => window.__chorus.solveWith(scripts), def.solution);
        await page.evaluate(() => window.__chorus.skip());
        await waitPhase(page, 'result');
        return page.evaluate(() => {
          // Where the card comes to rest (it slides in for a third of a second).
          const el = document.querySelector('.card-result');
          const left = parseFloat(el.style.left);
          const top = parseFloat(el.style.top);
          const card = { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
          const inside = card.left >= 0 && card.top >= 0 && card.right <= window.innerWidth && card.bottom <= window.innerHeight;
          const hit = window.__chorus.actorRects().filter((a) => a.left < card.right - 1 && a.right > card.left + 1 && a.top < card.bottom - 1 && a.bottom > card.top + 1).length;
          return { hit, inside };
        });
      };
      for (const [width, height] of [[1366, 650], [1280, 800], [1440, 900]]) {
        await p6.setViewportSize({ width, height });
        await p6.waitForTimeout(150);
        for (const def of LEVELS) {
          assert.deepEqual(await covered(p6, def), { hit: 0, inside: true }, `W08: ${def.id} at ${width}x${height}: the Bravo card covers nobody`);
          if (def.id === order.id) assert.ok(await reachable(p6, '.card-result [data-act="next"]'));
        }
      }
      await six.close();

      const sixPhone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
      const m6 = await sixPhone.newPage();
      watch(m6);
      await m6.goto(plain);
      await m6.waitForSelector('#screen-title:not([hidden])');
      // X04: on a phone the card covers neither the status line nor a row of the beat track,
      // the stage is still drawn at a size that can be read, and the way on can be pressed.
      const offTrack = (page) => page.evaluate(() => {
        const el = document.querySelector('.card-result');
        const top = parseFloat(el.style.top);
        const card = { top, bottom: top + el.offsetHeight };
        const track = document.querySelector('#screen-play .track-panel').getBoundingClientRect();
        const stage = document.getElementById('stage-wrap').getBoundingClientRect();
        return { clear: card.bottom <= track.top + 1 || card.top >= track.bottom - 1, stacked: track.top >= stage.bottom - 1, stage: Math.round(stage.height) };
      });
      for (const [width, height] of [[390, 844], [360, 640]]) {
        await m6.setViewportSize({ width, height });
        await m6.waitForTimeout(150);
        for (const def of LEVELS) {
          assert.deepEqual(await covered(m6, def), { hit: 0, inside: true }, `W08: ${def.id} at ${width}x${height}: the Bravo card covers nobody`);
          const track = await offTrack(m6);
          assert.ok(track.clear && track.stacked, `X04: ${def.id} at ${width}x${height}: the Bravo card is clear of the status line and the beat track`);
          assert.ok(track.stage >= 150, `X04: ${def.id} at ${width}x${height}: the stage keeps ${track.stage}px`);
          assert.ok(await reachable(m6, '.card-result [data-act="next"]'), `X04: ${def.id} at ${width}x${height}: Next can be pressed`);
          if (def.id === order.id && width === 390) {
            await m6.waitForTimeout(500);
            await shot(m6, 'mobile-bravo-clear');
          }
        }
      }
      // The room made for the card is given back when the card goes.
      await m6.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), first.id);
      assert.equal(await m6.evaluate(() => document.getElementById('screen-play').hasAttribute('data-result')), false, 'X04: a new scene has its control row back');

      // X03: on a phone the failed card says what its "Re-record" buttons do and names them
      // in full, in the scene with the most roles to record, and nothing is clipped.
      const most = [...LEVELS].sort((x, y) => (roles(y) - givenOf(y)) - (roles(x) - givenOf(x)))[0];
      for (const [width, height] of [[390, 844], [360, 640]]) {
        await m6.setViewportSize({ width, height });
        await open(m6, most);
        await m6.touchscreen.tap(width / 2, height / 2);
        await waitPhase(m6, 'play');
        for (let take = givenOf(most); take < roles(most); take += 1) {
          await m6.tap('#btn-hold');
          if (take < roles(most) - 1) await nextTake(m6);
        }
        await m6.waitForSelector('.card-stuck');
        const names = await m6.locator('.card-stuck [data-act^="amend"] .short').evaluateAll((els) => els.filter((el) => el.offsetWidth > 0).map((el) => el.textContent));
        assert.equal(names.length, roles(most) - givenOf(most) - 1, `X03: one button for each other role at ${width}x${height}`);
        for (const name of names) assert.match(name, /^Re-record [A-D]$/, 'X03: the phone label is "Re-record B", not "Redo B"');
        const keep = m6.locator('.card-stuck .stuck-keep');
        assert.ok(await keep.isVisible(), `X03: the sentence about the other takes is on the phone card at ${width}x${height}`);
        assert.equal(await keep.textContent(), 'Re-record one role: the rest are kept.');
        await dockedClear(m6, `X03 at ${width}x${height}`);
        const boxes = await m6.locator('.card-stuck .btn').evaluateAll((els) => els.map((el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, bottom: b.bottom, height: b.height, clipped: el.scrollWidth > el.clientWidth + 1 }; }));
        for (const box of boxes) assert.ok(box.left >= 0 && box.right <= width + 0.5 && box.bottom <= height + 0.5 && box.height >= 39.5 && !box.clipped, `X03: every button of the card is whole at ${width}x${height}`);
        if (width === 390) {
          await m6.waitForTimeout(400);
          await shot(m6, 'mobile-re-record');
        }
      }
      // W11: the phone Scenes page. A rehearsal is left in a solved scene, so its card carries
      // the tick and "In rehearsal" together.
      await m6.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), LEVELS[6].id);
      await m6.keyboard.press('Enter');
      await waitPhase(m6, 'play');
      await m6.keyboard.press('Space');
      await m6.keyboard.press('Escape');
      await m6.click('#dlg-menu button[value="scenes"]');
      await m6.waitForSelector('#screen-select:not([hidden]) .scene-card.rehearsing');
      const scenesPage = await m6.evaluate(() => {
        const mute = document.getElementById('btn-mute').getBoundingClientRect();
        const over = (el) => {
          const r = el.getBoundingClientRect();
          return r.left < mute.right && r.right > mute.left && r.top < mute.bottom && r.bottom > mute.top;
        };
        return {
          muteOverCard: [...document.querySelectorAll('.scene-card')].filter(over).length,
          tallHeads: [...document.querySelectorAll('.act-title > span')].filter((el) => el.getBoundingClientRect().height > 34).map((el) => el.textContent),
          tallNumbers: [...document.querySelectorAll('.scene-card .card-no')].filter((el) => el.getBoundingClientRect().height > 26).map((el) => el.textContent),
          tag: document.querySelector('.scene-card.rehearsing .rehearsing-tag')?.getBoundingClientRect().height ?? 0,
        };
      });
      assert.equal(scenesPage.muteOverCard, 0, 'W11: the mute button does not lie over a scene card where the page opens');
      assert.deepEqual(scenesPage.tallHeads, [], 'W11: no act heading breaks in two');
      assert.deepEqual(scenesPage.tallNumbers, [], 'W11: "Scene 7" and its tick stay on one line');
      assert.ok(scenesPage.tag > 0 && scenesPage.tag < 24, 'W11: "In rehearsal" is on one line');
      await m6.evaluate(() => window.scrollTo(0, 400));
      await m6.waitForTimeout(100);
      assert.ok(await m6.evaluate(() => document.getElementById('btn-mute').getBoundingClientRect().bottom < 0), 'W11: the mute button scrolls away with the page head');
      await shot(m6, 'mobile-scenes-rehearsal');
      await sixPhone.close();
      assert.deepEqual(problems, [], 'sixth review checks: no console errors');
    }

    /* ---------------- eighth review: Y02, Y03, Y08 ---------------- */
    {
      const eight = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const p8 = await eight.newPage();
      watch(p8);
      await p8.goto(plain);
      await p8.waitForSelector('#screen-title:not([hidden])');
      // Y03: jump, solve III-1, back to the title: the link is the way back into Act III.
      await p8.click('#btn-jump');
      await p8.waitForSelector('#screen-play:not([hidden])');
      await p8.evaluate((scripts) => window.__chorus.solveWith(scripts), tapes.solution);
      await p8.evaluate(() => window.__chorus.skip());
      await waitPhase(p8, 'result');
      await p8.reload();
      await p8.waitForSelector('#screen-title:not([hidden])');
      assert.equal(await p8.locator('#btn-play').textContent(), 'Continue');
      assert.equal(await p8.locator('#btn-jump').textContent(), 'Back to Act III', 'Y03: the title keeps a way back to the act that was played');
      assert.equal(await p8.locator('#title-jump-lead').textContent(), 'Where you left off: ');
      assert.ok(await p8.locator('#title-jump-more').isHidden());
      await p8.click('#btn-jump');
      await p8.waitForSelector('#screen-play:not([hidden])');
      assert.equal((await state(p8)).sceneId, LEVELS[LEVELS.indexOf(tapes) + 1].id, 'Y03: it opens the next unsolved scene of Act III');
      // Y08: the credits after a curtain call with scenes unsolved do not say "every part".
      await p8.reload();
      await p8.waitForSelector('#screen-title:not([hidden])');
      await p8.click('#btn-credits');
      assert.ok(await p8.locator('#finale-line').isHidden(), 'the plain credits have no curtain-call line');
      // Y02: the middle take of II-8 counts an earlier role's blocked moves as blocked so far.
      const billing = pick((def) => def.id === 'a2s8', 'scene a2s8');
      await load(p8, billing);
      await press(p8, 'UWWWDDDLLLLLLL');
      await nextTake(p8);
      await press(p8, 'DDWWWWWWWDLLL');
      assert.match(await p8.locator('#beat-status').textContent(), /8 blocked so far/, 'Y02: the status line does not call them flubs');
      assert.equal(await p8.locator('#beat-status .flub-count').count(), 0, 'Y02: and nothing is red');
      await eight.close();
      assert.deepEqual(problems, [], 'eighth review checks: no console errors');
    }

    // ------------------------------------------------- ninth review (Z01, Z02)
    {
      const billing = pick((def) => def.id === 'a2s8', 'scene a2s8');
      const blocking = pick((def) => def.id === 'a3s2', 'scene a3s2');
      const layout = (page) =>
        page.evaluate(() => {
          const box = (id) => document.getElementById(id).getBoundingClientRect();
          return { status: Math.round(box('beat-status').height), track: Math.round(box('beat-track').top), stage: Math.round(box('stage').height) };
        });
      for (const [width, height, touch] of [[1440, 900, false], [1366, 650, false], [1280, 800, false], [390, 844, true], [360, 640, true]]) {
        const nine = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
        const p9 = await nine.newPage();
        watch(p9);
        await p9.goto(plain);
        await p9.waitForSelector('#screen-title:not([hidden])');
        // Z02: in a scene with tapes the beat line has its final shape from the first beat,
        // so the count that appears on the fourth beat moves nothing.
        await load(p9, blocking);
        await press(p9, 'UUW');
        await p9.waitForTimeout(250);
        const before = await layout(p9);
        assert.equal(await p9.locator('#beat-status .blocked-count').isVisible(), false, 'Z02: no count is seen before a move is blocked');
        await press(p9, 'R');
        await p9.waitForTimeout(250);
        assert.match(await p9.locator('#beat-status .seg:not(.ghost) .blocked-count').textContent(), /^1 blocked$/, 'Z02: the short count in a tape scene');
        assert.deepEqual(await layout(p9), before, `Z02: nothing moves when the count appears at ${width}x${height}`);
        if (width === 1440 || touch) {
          // Z01: the one line of the take is still up after three seconds, and is gone
          // after five; it survives two more beats and not a third.
          await load(p9, billing);
          await press(p9, 'UWWWDDDLLLLLLL');
          await nextTake(p9);
          await press(p9, 'DDWWWW');
          const toast = p9.locator('#toast');
          assert.match(await toast.textContent(), /^Role A blocked so far: .* door shut\. A later role may clear the way$/, 'Z01: the shorter line');
          const lines = await toast.evaluate((el) => {
            const style = getComputedStyle(el);
            const inner = el.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 2 * parseFloat(style.borderTopWidth);
            return Math.round(inner / parseFloat(style.lineHeight));
          });
          assert.ok(lines <= 2, `Z01: the line takes at most two lines at ${width}x${height} (${lines})`);
          await p9.waitForTimeout(3000);
          assert.ok(await toast.isVisible(), 'Z01: still up after three seconds');
          await p9.waitForTimeout(2000);
          assert.ok(await toast.isHidden(), 'Z01: and down after five');
          await p9.keyboard.press('KeyR');
          await press(p9, 'DDWWWW');
          assert.match(await toast.textContent(), /blocked so far/, 'Z01: shown again after Retake');
          assert.ok(await toast.isVisible());
          await press(p9, 'WW');
          assert.ok(await toast.isVisible(), 'Z01: two more beats leave it up');
          await press(p9, 'W');
          assert.ok(await toast.isHidden(), 'Z01: the third takes it down');
          // Z01: a tap (or click) on the count gives the rule that the tooltip gives.
          if (touch) await p9.tap('#beat-status .blocked-count');
          else await p9.click('#beat-status .blocked-count');
          assert.match(await toast.textContent(), /^Not flubs yet: /, 'Z01: the rule is shown on a tap');
          assert.ok(await toast.isVisible());
          // The tap is not a beat and does not take the keys away from the game.
          const beat = (await state(p9)).beat;
          await press(p9, 'W');
          assert.equal((await state(p9)).beat, beat + 1, 'Z01: Space still waits a beat after the tap');
        }
        await nine.close();
      }
      assert.deepEqual(problems, [], 'ninth review checks: no console errors');
    }

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    watch(page);
    await page.goto(plain);
    await page.waitForSelector('#screen-title:not([hidden])');
    // Escape is a key press but not a user activation: it must not wake the audio context
    // (Chromium would log "The AudioContext was not allowed to start").
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.deepEqual(problems, [], 'Escape as the first key on the title logs nothing');
    assert.equal((await page.evaluate(() => window.__chorus.attract())).sceneId, finale.id, 'the title replays the last scene with the most roles');
    await page.waitForFunction(() => window.__chorus.attract().beat >= 3, null, { timeout: 15000 });
    await shot(page, 'title');
    assert.deepEqual(problems, [], 'the attract replay runs without errors');

    await page.click('#btn-scenes');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card').count(), LEVELS.length, 'every scene has a card');
    const acts = new Set(LEVELS.map((def) => def.act)).size;
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), acts, 'the first scene of each act is open at the start, and nothing else');
    for (const act of new Set(LEVELS.map((def) => def.act))) {
      const index = LEVELS.findIndex((def) => def.act === act);
      assert.ok(await page.locator(`.scene-card[data-index="${index}"]`).isEnabled(), `the first scene of act ${act} is open`);
      if (LEVELS[index + 1]?.act === act) assert.ok(await page.locator(`.scene-card[data-index="${index + 1}"]`).isDisabled(), `the second scene of act ${act} is not`);
    }
    await page.click('#screen-select [data-nav="title"]');

    /* ---------------- the title's way straight to the tapes ---------------- */
    assert.match(await page.locator('#btn-jump').textContent(), /Jump to Act III: locked tapes/);
    await page.click('#btn-jump');
    await page.waitForSelector('#screen-play:not([hidden])');
    const jumped = await state(page);
    assert.equal(jumped.sceneId, tapes.id, 'the jump opens the first scene with a tape');
    assert.equal(jumped.actUp, true, 'behind its act card');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.card-take');
    assert.match(await page.locator('.card-take').textContent(), /New here\? Arrow keys move, Space waits/, 'a player who has solved nothing gets the rules in short on the first card');
    await page.waitForTimeout(450);
    await shot(page, 'jump-to-tapes');
    {
      const card = await page.locator('.card-take').boundingBox();
      assert.ok(card.y >= 0 && card.y + card.height <= 800 && card.x >= 0 && card.x + card.width <= 1280, 'the longer first card still fits the window');
    }
    assert.equal(await page.evaluate(() => window.__chorus.save().progress), null, 'looking at the scene saves nothing');
    await page.reload();
    await page.waitForSelector('#screen-title:not([hidden])');
    assert.ok(await page.locator('#btn-jump').isVisible(), 'the jump stays on the title until that scene is solved');

    /* ---------------- first scene by key presses ---------------- */
    await page.click('#btn-play');
    await page.waitForSelector('#screen-play:not([hidden])');
    assert.equal((await state(page)).sceneId, first.id, 'Play opens the first scene');
    await page.waitForSelector('.card-take .slate-prompt');
    assert.match(await page.locator('.card-take .slate-prompt').textContent(), /Press Enter or Space to begin/, 'V06: the first card names the keys that lift it');
    assert.equal(await page.locator('.card-act').count(), 0, 'V08: the first act has no title card');
    await page.waitForTimeout(450);
    await shot(page, 'take-card');
    await page.waitForTimeout(2500);
    assert.equal((await state(page)).phase, 'intro', 'F06: the first card waits for the player');
    assert.ok(await page.locator('#btn-wait').isDisabled(), 'F25: Wait is disabled while the card is up');

    assert.ok(await page.locator('#btn-undo').isDisabled() && await page.locator('#btn-retake').isDisabled(), 'N08: Undo and Retake are disabled on the first card');
    // N02: Space on the first card only lifts it.
    await page.keyboard.press('Space');
    assert.equal((await state(page)).phase, 'play');
    assert.equal((await state(page)).beat, 0, 'N02: Space on the first card does not spend a beat');
    // V03: so does every other game key, the movement keys included.
    for (const key of ['z', 'r', 'p', 'h', 't', 'g', 'n', 'x', '1', 'Enter', 'ArrowUp', 'ArrowRight', 'w', 'd']) {
      await open(page, first);
      await page.keyboard.press(key);
      const lifted = await state(page);
      assert.equal(lifted.phase, 'play', `N02: ${key} lifts the first card`);
      assert.equal(lifted.beat, 0, `V03: ${key} does nothing else`);
      assert.match(await page.locator('#beat-status').textContent(), /Beat 1\/\d+ · Moves 0/, `V03: ${key} is not counted as a move`);
    }
    await open(page, first);

    // F06: once a key has lifted the card, three quick steps are all played.
    const opening = first.solution[givenOf(first)].slice(0, 3);
    await press(page, opening.slice(0, 1) + opening);
    const begun = await state(page);
    assert.equal(begun.phase, 'play');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), opening, 'F06: no key after the lifting one is swallowed');
    await page.waitForTimeout(700);
    await shot(page, 'first-scene');

    // A mouse click on the stage must not spend a beat.
    await page.click('#stage', { position: { x: 30, y: 30 } });
    assert.equal((await state(page)).beat, 3, 'a mouse click is not a wait');

    // B1 (outside review): a click on the stage direction must not keep the focus, or Space
    // would go to that control and stop waiting a beat.
    await page.click('#scene-direction');
    assert.equal(await page.locator('#scene-direction').getAttribute('aria-expanded'), 'true');
    assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'scene-direction', 'the focus does not stay on the stage direction');
    await page.keyboard.press('Space');
    assert.equal((await state(page)).beat, 4, 'Space still waits a beat after the stage direction was clicked');
    await page.keyboard.press('z');
    assert.equal((await state(page)).beat, 3);
    await page.click('#scene-direction');

    // F10: a retake can be taken back.
    await page.keyboard.press('r');
    assert.equal((await state(page)).beat, 0);
    await page.keyboard.press('z');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), opening, 'F10: undo restores a cleared take');

    // F08 and F09: the "not working yet" card survives P and stray clicks.
    await page.keyboard.press('r');
    await page.keyboard.press('h');
    await page.waitForSelector('.card-stuck');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.act), 'undo', 'the card focuses Undo, so Enter cannot wipe the take');
    await page.keyboard.press('p');
    await page.waitForTimeout(200);
    assert.ok(await page.isVisible('.card-stuck'), 'F08: P with no earlier role leaves the card up');
    assert.equal((await state(page)).phase, 'stuck');
    await page.click('#stage', { position: { x: 30, y: 30 } });
    await page.waitForTimeout(200);
    assert.ok(await page.isVisible('.card-stuck'), 'F09: a stage click does not retake');
    assert.equal((await state(page)).beat, first.beats);
    await page.keyboard.press('r');

    /* ---------------- stuck: docked card, nudge, skip ---------------- */
    assert.equal(first.id, 'a1s1', 'the wrong-way take below is written for the first scene');
    assert.match(await page.locator('#beat-status').textContent(), /Moves 0/, 'the counter is labelled for what it counts');
    assert.equal((await state(page)).fails, 1, 'one curtain has fallen on a scene that was not working');
    await press(page, wrongWay);
    await page.waitForSelector('.card-stuck');
    assert.match(await page.locator('#beat-status').textContent(), /Moves 7/);
    await dockedClear(page, 'desktop');
    assert.equal(await page.locator('#stage-overlay .card-stuck').count(), 0, 'the card is docked, not laid over the stage');
    assert.equal(await page.locator('.card-stuck [data-act="skip"]').count(), 0, 'no skip after two failed curtains');
    assert.match(await page.locator('.card-stuck [data-act="nudge"]').textContent(), /Need a nudge\?/, 'a nudge is offered after the second failed curtain');
    await page.waitForTimeout(400);
    await shot(page, 'not-working-yet');
    // Enter on the default button steps back one beat and keeps the take.
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), wrongWay.slice(0, -1), 'Enter on the card undoes one beat');
    assert.ok(await page.isVisible('#btn-nudge'), 'the nudge button stays within reach while playing');
    await page.keyboard.press('n');
    assert.equal(await page.locator('#nudge-line .nudge-text').textContent(), first.nudge, 'N shows the nudge');
    assert.equal((await state(page)).nudgesShown, 1);
    // W07: X (or the Hide button) takes the nudge off the screen; N brings the same one back.
    await page.keyboard.press('x');
    assert.ok(await page.isHidden('#nudge-line'), 'W07: X hides the nudge');
    assert.match(await page.locator('#btn-nudge').textContent(), /Show the nudge/);
    await page.keyboard.press('n');
    assert.equal(await page.locator('#nudge-line .nudge-text').textContent(), first.nudge, 'W07: N shows the hidden nudge again');
    assert.equal((await state(page)).nudgesShown, 1, 'W07: showing a hidden nudge does not use up the next one');
    await page.click('#nudge-line [data-act="hide-nudge"]');
    assert.ok(await page.isHidden('#nudge-line'), 'W07: the Hide button hides the nudge');
    await page.keyboard.press('n');
    await page.waitForTimeout(300);
    await shot(page, 'nudge');
    await press(page, wrongWay.slice(-1));
    await page.waitForSelector('.card-stuck');
    assert.match(await page.locator('.card-stuck .stuck-nudge').textContent(), new RegExp(first.nudge.slice(0, 30)), 'the card repeats the nudge');
    await page.click('.card-stuck [data-act="nudge"]');
    assert.match(await page.locator('.card-stuck .stuck-nudge').textContent(), new RegExp(first.nudge2.slice(0, 30)), 'a second, stronger nudge follows');
    assert.equal(await page.locator('.card-stuck [data-act="nudge"]').count(), 0, 'no third nudge is promised');
    await page.keyboard.press('r');
    await press(page, wrongWay);
    await page.waitForSelector('.card-stuck [data-act="skip"]');
    assert.equal((await state(page)).fails, 4, 'Skip scene appears after the fourth failed curtain');
    await dockedClear(page, 'desktop with nudge and skip');
    await page.waitForTimeout(400);
    await shot(page, 'not-working-skip');
    // The count and the nudges survive a reload; so does a skip.
    await page.reload();
    await page.waitForSelector('#screen-title:not([hidden])');
    await open(page, first, { keep: true });
    await page.keyboard.press('Enter');
    // The rehearsal comes back at its curtain; a restored curtain is not counted again.
    await page.waitForSelector('.card-stuck [data-act="skip"]');
    assert.equal((await state(page)).fails, 4, 'failed curtains are remembered across a reload');
    await page.click('.card-stuck [data-act="skip"]');
    await waitPhase(page, 'intro');
    const skippedTo = await state(page);
    assert.equal(skippedTo.sceneId, LEVELS[1].id, 'Skip scene opens the next scene');
    assert.deepEqual(skippedTo.solved, [], 'a skipped scene is not marked solved');
    assert.deepEqual(Object.keys(await page.evaluate(() => window.__chorus.save().skipped)), [first.id]);
    await page.reload();
    await page.waitForSelector('#screen-title:not([hidden])');
    assert.match(await page.locator('#btn-play').textContent(), /Continue/);
    await page.click('#btn-scenes');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card.skipped').count(), 1, 'the scene list shows the skipped scene');
    assert.equal(await page.locator('.scene-card.solved').count(), 0);
    assert.match(await page.locator('.scene-card.skipped').getAttribute('aria-label'), /Skipped, not solved yet/);
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), acts + 1, 'skipping opened exactly one more scene');
    assert.match(await page.locator('#select-progress').textContent(), /0 of \d+ scenes solved · 1 skipped/);
    await page.waitForTimeout(200);
    await shot(page, 'scene-select-skipped');
    await page.click('.scene-card.skipped');
    await waitPhase(page, 'intro');
    await page.keyboard.press('Enter');

    await playRoles(page, first);
    const solvedAt = Date.now();
    const solved = await state(page);
    assert.equal(solved.status, 'solved', 'the stored solution solves the first scene');
    assert.ok(solved.solved.includes(first.id), 'the solve was saved');
    assert.deepEqual(await page.evaluate(() => window.__chorus.save().skipped), {}, 'solving a skipped scene clears the skip');
    await waitPhase(page, 'result');
    // R02: the replay runs at about 380 ms a beat and the final pose is held for a second
    // before the card: followable, and still well under eight seconds.
    const replayMs = Date.now() - solvedAt;
    assert.ok(replayMs > first.beats * 360 + 1000 && replayMs < 7500, `R02: the first replay can be followed and is not long (${replayMs} ms for ${first.beats} beats)`);
    await page.waitForSelector('.card-result [data-act="next"]');
    assert.ok(await page.isVisible('.card-result .awards'), 'ribbons are shown');
    // R02: with the stage beside the HUD the card stands in the side column, clear of the stage.
    assert.ok(apart(await page.locator('.card-result').boundingBox(), await page.locator('#stage').boundingBox()), 'R02: the result card leaves the final pose in view at 1280x800');
    await page.waitForTimeout(1500);
    await shot(page, 'solved');
    await page.click('#stage', { position: { x: 30, y: 30 } });
    await page.waitForTimeout(200);
    const still = await state(page);
    assert.equal(still.sceneId, first.id, 'F09: a stage click on the result does not load the next scene');
    assert.equal(still.phase, 'result');

    // Undo still works from the result card, and mashing keys never corrupts the session.
    await page.keyboard.press('z');
    assert.equal((await state(page)).status, 'playing', 'undo returns to rehearsal');
    for (const key of ['ArrowLeft', 'z', 'z', 'ArrowRight', 'r', 'ArrowUp', 'Space', 'z', 'h', 'z', 'p', 'r', 't', 'g', 'z']) {
      await page.keyboard.press(key);
    }
    const mashed = await state(page);
    assert.ok(mashed.beat >= 0 && mashed.beat <= first.beats, 'beat stays in range after mashing');

    /* ---------------- two roles: curtain card, echo, pause, save and restore ---------------- */
    // The card for the next take is up about half a second after the last beat, and waits.
    await load(page, duet);
    await press(page, duet.solution[0]);
    const takeEnd = Date.now();
    await cardUp(page);
    assert.ok(Date.now() - takeEnd < 1500, `the next take's card is up in about half a second (${Date.now() - takeEnd} ms)`);
    assert.equal((await state(page)).liveRole, 1);
    assert.match(await page.locator('.card-take .slate-prompt').textContent(), /Press Enter or Space to begin/, 'the card says how to go on');

    // R01: the card stays until it is lifted, Space only lifts it, and nothing is recorded
    // while it is in view. Space at about 800 ms and 1700 ms used to become a wait.
    for (const delay of [800, 1700, 3200]) {
      await load(page, duet);
      await press(page, duet.solution[0]);
      await cardUp(page);
      await page.waitForTimeout(delay);
      const shown = await page.evaluate(() => {
        const card = document.querySelector('.card-take');
        return card ? Number(getComputedStyle(card).opacity) : 0;
      });
      assert.equal(shown, 1, `R01: the card is still fully shown ${delay} ms after it came up`);
      assert.equal((await state(page)).phase, 'interlude', `R01: the game still waits at ${delay} ms`);
      await page.keyboard.press('Space');
      const lifted = await state(page);
      assert.equal(lifted.phase, 'play', `R01: Space at ${delay} ms lifts the card`);
      assert.equal(await page.locator('.card-take').count(), 0, 'R01: the card is gone the moment play resumes');
      assert.equal(lifted.beat, 0, `R01: Space at ${delay} ms is not recorded as a wait`);
      assert.equal(await page.evaluate(() => window.__chorus.session.live), '', 'R01: role B has no beat yet');
      // V04: the take is open again 150 ms after the press that lifted the card.
      await page.waitForTimeout(150);
      await page.keyboard.press('Space');
      assert.equal(await page.evaluate(() => window.__chorus.session.live), 'W', 'with the card gone, Space waits a beat');
    }
    // A step lifts the card too and is not played; the next one is.
    await load(page, duet);
    await press(page, duet.solution[0]);
    await cardUp(page);
    await page.waitForTimeout(600);
    await page.keyboard.press('ArrowRight');
    assert.equal((await state(page)).phase, 'play');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), '', 'R01: the key that lifts the card is never played');
    await page.waitForTimeout(150);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), 'R');
    // V04: Enter, then the whole of role B's take at an easy typing pace: nothing is dropped.
    await load(page, duet);
    await press(page, duet.solution[0]);
    await cardUp(page);
    await page.keyboard.press('Enter');
    for (const action of duet.solution[1]) {
      await page.waitForTimeout(150);
      await page.keyboard.press(KEYS[action]);
    }
    assert.equal((await state(page)).status, 'solved', 'V04: a take typed straight after Enter is played whole');
    // V06: H lifts the between-takes card like Enter and does not hold the take.
    await load(page, duet);
    await press(page, duet.solution[0]);
    await cardUp(page);
    await page.keyboard.press('h');
    const heldCard = await state(page);
    assert.equal(heldCard.phase, 'play', 'V06: H lifts the card between takes');
    assert.equal(heldCard.beat, 0, 'V06: and does nothing else');

    // N03: keys mashed at the end of a take never reach the next role, and a long burst of
    // one key (T01) neither lifts the card nor leaks.
    await load(page, duet);
    await press(page, duet.solution[0]);
    for (const key of ['Space', 'ArrowRight', 'Space', 'ArrowDown', 'Space', 'Space']) await page.keyboard.press(key);
    await nextTake(page);
    assert.equal((await state(page)).liveRole, 1);
    assert.equal(await page.evaluate(() => window.__chorus.session.live), '', 'N03: nothing leaked into the new take');
    await load(page, duet);
    await press(page, duet.solution[0]);
    for (let i = 0; i < 30; i += 1) await page.keyboard.press('ArrowLeft', { delay: 0 }).then(() => page.waitForTimeout(55));
    const mashed2 = await state(page);
    assert.equal(mashed2.phase, 'interlude', 'T01: a burst of one key does not lift the card');
    assert.equal(mashed2.beat, 0, 'T01: and none of it is played');

    // F26: the menu pauses the curtain and the card.
    await load(page, duet);
    // Typed-ahead keys: role A's take is over after its last beat, and the extra presses
    // must not become the first beats of role B.
    await press(page, duet.solution[0]);
    await press(page, 'LLW');
    assert.equal((await state(page)).phase, 'interlude', 'curtain falls between takes');
    await page.waitForSelector('.card-take', { timeout: 5000 });
    await page.waitForFunction(() => window.__chorus.state().liveRole === 1);
    assert.equal((await state(page)).beat, 0, 'keys typed past the last beat do not leak into the next take');
    await page.waitForTimeout(120);
    await shot(page, 'curtain-card');
    // F26: the menu pauses the card and the curtain.
    await page.keyboard.press('Escape');
    await page.waitForSelector('#dlg-menu[open]');
    await page.waitForTimeout(4500);
    const paused = await state(page);
    assert.equal(paused.phase, 'interlude', 'F26: nothing moves on behind the menu');
    assert.equal(paused.paused, true);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.equal((await state(page)).phase, 'interlude', 'the card still waits when the menu closes');
    await nextTake(page);
    assert.equal((await state(page)).beat, 0);
    const half = Math.min(3, duet.beats - 1);
    await press(page, duet.solution[1].slice(0, half));
    // P says what it throws away, and undo straight after brings it back.
    await page.keyboard.press('p');
    assert.match(await page.locator('#toast').textContent(), /Role A's take cleared · Z brings it back/);
    await page.keyboard.press('z');
    assert.match(await page.locator('#toast').textContent(), /Role A's take is back/, 'R07: the toast names the role whose take came back');
    assert.ok(await page.isVisible('#prev-sub'), 'R07: Prev role says on its face that it clears a take');
    assert.match(await page.locator('#prev-sub').textContent(), /clears A's take/);
    assert.equal(await page.evaluate(() => window.__chorus.session.live), duet.solution[1].slice(0, half));
    assert.match(await page.locator('#btn-prev').getAttribute('title'), /clears its take/);
    await page.waitForTimeout(700);
    await shot(page, 'mid-play-echo');

    // F11: the rehearsal survives a reload.
    assert.equal((await page.evaluate(() => window.__chorus.progress())).id, duet.id, 'the rehearsal is saved as it is played');
    await page.reload();
    await page.waitForSelector('#screen-title:not([hidden])');
    await open(page, duet, { keep: true });
    // N02: on a restored rehearsal no key on the card may alter the take; Z just lifts it.
    await page.keyboard.press('z');
    await waitPhase(page, 'play');
    const restored = await state(page);
    assert.equal(restored.liveRole, 1, 'F11: the recorded role came back');
    assert.equal(restored.beat, half, 'F11: and the take in progress');
    assert.match(await page.locator('#toast').textContent(), /restored/i);
    // The live region is filled on the next animation frame, so wait for it instead of reading it at once.
    await page.waitForFunction(() => /restored/i.test(document.getElementById('live').textContent), null, { timeout: 5000 }).catch(() => {});
    assert.match(await page.locator('#live').textContent(), /restored/i, 'F17: toasts reach the live region');

    await press(page, duet.solution[1].slice(half));
    assert.equal((await state(page)).status, 'solved', 'the two-role scene is solved by key presses');
    assert.equal(await page.evaluate(() => window.__chorus.progress()), null, 'a solved scene leaves no rehearsal behind');
    await waitPhase(page, 'opening');
    await page.waitForTimeout(350);
    await shot(page, 'opening-night');
    // Cold playtest: a stray movement key must not lose the payoff. Enter and the Skip button skip.
    for (const key of ['ArrowLeft', 'Space', 'd']) await page.keyboard.press(key);
    assert.equal((await state(page)).phase, 'opening', 'a stray movement key does not skip opening night');
    assert.ok(await reachable(page, '#btn-skip'), 'opening night has a Skip button in reach');
    await page.keyboard.press('Enter');
    assert.equal((await state(page)).phase, 'result', 'F21: Enter skips opening night straight to the card');
    assert.ok(await page.isHidden('#btn-skip'), 'the Skip button goes with opening night');
    await page.click('.card-result [data-act="replay"]');
    await waitPhase(page, 'opening');
    await page.click('#btn-skip');
    assert.equal((await state(page)).phase, 'result', 'and so does the Skip button');

    /* ---------------- crates and doors ---------------- */
    await load(page, props);
    await playRoles(page, props, roles(props) - 1);
    const lastScript = props.solution[roles(props) - 1];
    const cut = Math.ceil(props.beats * 0.55);
    await ready(page);
    await press(page, lastScript.slice(0, cut));
    await page.waitForTimeout(700);
    await shot(page, 'crate-door-mid-play');
    await press(page, lastScript.slice(cut));
    assert.equal((await state(page)).status, 'solved', 'the crate-and-door scene is solved by key presses');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'result');

    /* ---------------- tapes ---------------- */
    const taped = givenOf(tapes);
    const tapeLevel = parseLevel(tapes);
    await open(page, tapes);
    await page.waitForSelector('.card-take .tape-chip');
    assert.match(await page.locator('.card-take').textContent(), /already on tape/);
    assert.match(await page.locator('.card-take').textContent(), /Watch tapes/);
    await page.waitForTimeout(450);
    await shot(page, 'tapes-take-card');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'play');
    const start = await state(page);
    assert.equal(start.liveRole, taped, 'the player starts at the first role without a tape');
    assert.ok(await page.locator('#btn-prev').isDisabled(), 'Previous role is disabled when only tapes come before');
    assert.equal(await page.locator('.track-row[data-taped] .tape-badge').count(), taped, 'taped rows carry the tape badge');
    assert.equal(await page.locator('.track-row[data-taped] .cell:not(.k-empty)').count(), taped * tapes.beats, 'taped scripts are readable from the start');
    assert.match(await page.locator('.track-row[data-taped] .role-state').first().textContent(), /on tape/);
    assert.match(await page.locator('#take-status').textContent(), new RegExp(`Take 1 of ${roles(tapes) - taped}.*${taped} on tape`), 'F12: takes count the player\'s roles');
    assert.match(await page.locator('#beat-status').textContent(), /Your moves 0/, 'F12: the tapes\' moves are not charged to the player');
    if (tapeLevel.par !== null) {
      const mine = tapeLevel.par - countSteps(tapes.given);
      assert.match(await page.locator('#beat-status').textContent(), new RegExp(`Par ${mine}\\b`), 'F12: par is for the player\'s part');
    }
    await page.keyboard.press('p');
    await page.keyboard.press('z');
    assert.equal((await state(page)).liveRole, taped, 'P and undo cannot reach a taped role');
    await page.waitForTimeout(2400);
    await shot(page, 'tapes-paths');
    // R04: the "on tape" tag of a taped row is not clipped where the stacked layout shows it.
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.waitForTimeout(200);
    assert.ok((await page.locator('.track-panel').boundingBox()).y >= (await page.locator('#stage-wrap').boundingBox()).y + 300, 'a 4:3 window keeps the stage above the beat track');
    const heads = await page.evaluate(() => [...document.querySelectorAll('.track-row[data-taped] .track-role')].map((head) => {
      const tag = head.querySelector('.role-state').getBoundingClientRect();
      return { fits: head.scrollWidth <= head.clientWidth, shown: tag.width > 0, inside: tag.right <= head.getBoundingClientRect().right + 0.5 };
    }));
    assert.ok(heads.length > 0 && heads.every((head) => head.shown && head.fits && head.inside), `R04: "on tape" is shown whole (${JSON.stringify(heads)})`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(200);

    // F04: watch the tapes alone, then come back to the same position.
    await press(page, tapes.solution[taped].slice(0, 1));
    await page.keyboard.press('t');
    assert.equal((await state(page)).phase, 'preview', 'T plays the tapes alone');
    await page.waitForTimeout(1300);
    await shot(page, 'tapes-preview');
    await waitPhase(page, 'play');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), tapes.solution[taped].slice(0, 1), 'the preview returns to the same beat');
    await page.click('#btn-tapes');
    assert.equal((await state(page)).phase, 'preview', 'the Watch tapes button works too');
    await page.keyboard.press('Enter');
    assert.equal((await state(page)).phase, 'play', 'any key ends the preview');
    await page.keyboard.press('g');
    assert.equal((await state(page)).showPaths, false, 'G hides the tape paths');
    await page.keyboard.press('g');
    assert.equal((await state(page)).showPaths, true);

    const cutTape = Math.ceil(tapes.beats / 2);
    const untouched = (await state(page)).routes;
    await press(page, tapes.solution[taped].slice(1, cutTape));
    // The floor paths follow what the tape really does once it has been blocked.
    const bent = (await state(page)).routes;
    if ((await state(page)).flubs > 0) {
      assert.ok(bent.some((route) => route.changed && route.flubs > 0), 'a blocked tape\'s path is redrawn from its real route');
      assert.notDeepEqual(bent.map((route) => route.end), untouched.map((route) => route.end));
    }
    await page.waitForTimeout(2400);
    await shot(page, 'tapes-mid-play');
    await playRoles(page, tapes, roles(tapes), taped, cutTape);
    const improv = await state(page);
    assert.equal(improv.status, 'solved', 'the tape scene is solved by key presses');
    assert.ok(improv.flubs > 0, 'a tape flubbed');
    assert.equal(improv.ribbons.improv, true, 'Improv ribbon awarded');
    await waitPhase(page, 'opening');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'result');
    assert.equal(await page.locator('.card-result .award').count(), tapeLevel.par === null ? 1 : 2, 'F13: Brisk is offered only when the scene has a par');
    await page.waitForTimeout(1400);
    await shot(page, 'tapes-solved');

    /* ---------------- every scene through the hook ---------------- */
    for (const def of LEVELS) {
      await page.evaluate((id) => window.__chorus.loadScene(id), def.id);
      const after = await page.evaluate((scripts) => window.__chorus.solveWith(scripts), def.solution);
      assert.equal(after.status, 'solved', `${def.id} is solved by its stored solution`);
      assert.equal(after.given, givenOf(def), `${def.id} starts with its tapes`);
      await page.evaluate(() => window.__chorus.skip());
      await waitPhase(page, 'result');
      assert.ok(await page.isVisible('.card-result'), `${def.id} shows its result card`);
      assert.deepEqual(problems, [], `no errors up to ${def.id}`);
    }
    assert.equal((await state(page)).solved.length, LEVELS.length, 'all scenes saved as solved');
    assert.match(await page.locator('.card-result [data-act="next"]').textContent(), /Curtain call/, 'the last scene leads to the curtain call');
    assert.equal((await state(page)).sceneId, last.id);

    /* ---------------- the curtain-call finale ---------------- */
    await page.click('.card-result [data-act="next"]');
    await page.waitForSelector('#screen-finale:not([hidden])');
    assert.equal((await state(page)).screen, 'finale', 'the last scene ends in a finale, not straight in the credits');
    assert.match(await page.locator('#btn-finale').textContent(), /Skip/, 'the finale can be skipped');
    await page.waitForSelector('#finale-text.shown');
    assert.match(await page.locator('#finale-ribbons').textContent(), /\d+ of \d+ ribbons|all \d+ ribbons/, 'the finale counts the ribbons');
    await page.waitForTimeout(700);
    await shot(page, 'finale');
    await page.waitForFunction(() => window.__chorus.finale().done, null, { timeout: 15000 });
    assert.match(await page.locator('#btn-finale').textContent(), /Credits/);
    // Cold playtest: the ending leads to the scenes and the title as well, by keyboard too.
    for (const id of ['btn-finale', 'btn-finale-scenes', 'btn-finale-title']) assert.ok(await reachable(page, `#${id}`), `${id} is in reach after the bows`);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-finale', 'the focus stays on the first button');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-finale-scenes');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#screen-credits:not([hidden])');
    assert.ok(await page.isVisible('#finale-line'), 'the credits follow the finale');
    assert.doesNotMatch(await page.locator('.credits-body').textContent(), /tested it/, 'the credits claim only what is true');
    assert.deepEqual(problems, [], 'the finale runs without errors');
    await page.evaluate((id) => window.__chorus.loadScene(id), last.id);
    await page.evaluate((scripts) => window.__chorus.solveWith(scripts), last.solution);
    await page.evaluate(() => window.__chorus.skip());
    await waitPhase(page, 'result');
    await page.click('.card-result [data-act="scenes"]');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), LEVELS.length, 'everything is open once solved');
    await page.waitForTimeout(200);
    await shot(page, 'scene-select', { fullPage: true });

    // N10: with everything solved the title offers to play again.
    await page.click('#screen-select [data-nav="title"]');
    assert.match(await page.locator('#btn-play').textContent(), /Play again/);

    // R06: with a rehearsal saved, the title button goes back to it even when everything
    // is solved, and the Scenes page marks the scene.
    const mid = LEVELS[2];
    await load(page, mid);
    await press(page, mid.solution[0].slice(0, 3));
    await page.reload();
    await page.waitForSelector('#screen-title:not([hidden])');
    assert.match(await page.locator('#btn-play').textContent(), /Continue/, 'R06: a saved rehearsal makes the button "Continue"');
    await page.click('#btn-scenes');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card.rehearsing').count(), 1, 'R06: the Scenes page marks the scene in rehearsal');
    assert.equal(await page.locator('.scene-card.rehearsing').getAttribute('data-index'), '2');
    assert.match(await page.locator('.scene-card.rehearsing').textContent(), /In rehearsal/);
    assert.match(await page.locator('.scene-card.rehearsing').getAttribute('aria-label'), /rehearsal is in progress/);
    await page.click('#screen-select [data-nav="title"]');
    await page.click('#btn-play');
    await waitPhase(page, 'intro');
    assert.equal((await state(page)).sceneId, mid.id, 'R06: Continue opens the scene in rehearsal');
    await page.keyboard.press('Enter');
    assert.equal((await state(page)).beat, 3, 'R06: at the beat where it was left');
    await page.keyboard.press('r');
    await page.click('#btn-menu');
    await page.click('#dlg-menu button[value="title"]');
    await page.waitForSelector('#screen-title:not([hidden])');
    assert.match(await page.locator('#btn-play').textContent(), /Play again/, 'with the take cleared there is nothing to continue');

    // N09: hiding the tape paths does not carry over to the next scene.
    await load(page, tapes);
    await page.keyboard.press('g');
    assert.equal((await state(page)).showPaths, false);
    await load(page, tapes);
    assert.equal((await state(page)).showPaths, true, 'N09: paths are back on when a scene loads');

    // N01: the result card's way on is always inside the window, even on short ones.
    const crowd = LEVELS.filter((def) => givenOf(def) > 0).sort((x, y) => roles(y) - roles(x))[0];
    for (const [width, height] of [[1366, 650], [1280, 620], [1024, 600], [360, 640]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((id) => window.__chorus.loadScene(id), crowd.id);
      await page.evaluate((scripts) => window.__chorus.solveWith(scripts), crowd.solution);
      await page.evaluate(() => window.__chorus.skip());
      await waitPhase(page, 'result');
      await page.waitForTimeout(250);
      assert.ok(await reachable(page, '.card-result [data-act="next"]'), `N01: the primary button is whole and clickable at ${width}x${height}`);
      assert.ok(await reachable(page, '.card-result [data-act="again"]'), `N01: "Rehearse again" is reachable at ${width}x${height}`);
      await page.waitForTimeout(1300);
      await shot(page, `result-${width}x${height}`);
      if (width === 1366) {
        await page.keyboard.press('z');
        await page.waitForTimeout(700);
        await shot(page, 'play-1366x650');
        const stageBox = await page.locator('#stage').boundingBox();
        assert.ok(stageBox.height >= 500, `N05: the stage uses the window's height on a short laptop (${stageBox.height}px)`);
      }
    }
    // R03: maps are drawn large. The scene with the most rows, at the sizes the review used.
    const tallest = [...LEVELS].sort((x, y) => y.map.length - x.map.length || roles(y) - roles(x))[0];
    for (const [width, height, least] of [[1280, 800, 60], [1366, 650, 50]]) {
      await page.setViewportSize({ width, height });
      await load(page, tallest);
      await page.waitForTimeout(300);
      const { tile } = await state(page);
      assert.ok(tile >= least, `R03: ${tallest.id} has tiles of ${tile}px at ${width}x${height} (at least ${least})`);
    }
    // V01: a larger window never draws a smaller map. Every large map (11 tiles wide, or 7
    // or more high) at 1280x800 and at the larger laptop and desktop sizes, all with the
    // stage beside the HUD. V02: at each size the status lines wrap only between their parts.
    const largest = LEVELS.filter((def) => def.map[0].length >= 11 || def.map.length >= 7);
    assert.ok(largest.length >= 5, 'src/levels.js has large maps');
    const drawn = {};
    for (const [width, height] of [[1280, 800], [1366, 650], [1280, 900], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      for (const def of largest) {
        await load(page, def);
        await page.waitForTimeout(250);
        const size = `${width}x${height}`;
        (drawn[def.id] ??= {})[size] = (await state(page)).tile;
        const boxes = {};
        for (const [name, selector] of [['stage', '#stage-wrap'], ['top', '.play-top'], ['track', '.track-panel'], ['controls', '.controls']]) boxes[name] = await page.locator(selector).boundingBox();
        assert.ok(boxes.track.x >= boxes.stage.x + boxes.stage.width, `V01: ${def.id} has the stage beside the beat track at ${size}`);
        for (const name of ['top', 'track', 'controls']) assert.ok(apart(boxes.stage, boxes[name]), `V01: ${def.id}: the stage and the ${name} do not overlap at ${size}`);
        assert.ok(apart(boxes.track, boxes.controls) && apart(boxes.top, boxes.track), `V01: ${def.id}: nothing in the side column overlaps at ${size}`);
        for (const [name, box] of Object.entries(boxes)) {
          assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 0.5 && box.y + box.height <= height + 0.5, `V01: ${def.id}: the ${name} is inside the window at ${size}`);
        }
        assert.ok(await rowsInView(page), `V01: ${def.id}: every row of the beat track is in view at ${size}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.documentElement.scrollHeight <= window.innerHeight), `V01: ${def.id}: the page does not scroll at ${size}`);
        assert.deepEqual(await statusWraps(page), [], `V02: ${def.id}: the status lines wrap only at their separators at ${size}`);
      }
      if (width === 1440 && WRITE_SHOTS) {
        await page.waitForTimeout(2200);
        await shot(page, 'play-1440x900');
      }
      await checkStatus(page, `${width}x${height}`);
    }
    for (const def of largest) {
      for (const size of ['1280x900', '1440x900', '1920x1080']) {
        assert.ok(drawn[def.id][size] >= drawn[def.id]['1280x800'], `V01: ${def.id} is drawn no smaller at ${size} (${drawn[def.id][size]}px) than at 1280x800 (${drawn[def.id]['1280x800']}px)`);
      }
    }

    // V08: Acts II and III open with a title card. It waits, no key on it is played, and it
    // is shown once: when the act is reached by playing on, or from the Scenes page.
    await page.setViewportSize({ width: 1280, height: 800 });
    const actStarts = LEVELS.map((def, index) => index).filter((index) => index > 0 && LEVELS[index].act !== LEVELS[index - 1].act);
    assert.ok(actStarts.length >= 2, 'the game has at least three acts');
    for (const index of actStarts) {
      const before = LEVELS[index - 1];
      await page.evaluate((id) => window.__chorus.loadScene(id), before.id);
      await page.evaluate((scripts) => window.__chorus.solveWith(scripts), before.solution);
      await page.evaluate(() => window.__chorus.skip());
      await waitPhase(page, 'result');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.card-act');
      const opened = await state(page);
      assert.equal(opened.sceneId, LEVELS[index].id);
      assert.equal(opened.actUp, true, `V08: act ${LEVELS[index].act} opens with its title card`);
      assert.match(await page.locator('.card-act .marquee-eyebrow').textContent(), /^Act I+$/);
      assert.match(await page.locator('.card-act .marquee-title').textContent(), /^[A-Z][a-z]+$/, 'V08: the act has a name');
      assert.match(await page.locator('.card-act .slate-prompt').textContent(), /Press Enter or Space to go on/);
      await page.waitForTimeout(1200);
      assert.equal((await state(page)).actUp, true, 'V08: the title card waits for the player');
      if (index === actStarts[0]) {
        await page.waitForTimeout(300);
        await shot(page, 'act-card');
      }
      await page.keyboard.press('ArrowRight');
      await page.waitForSelector('.card-take');
      const onFirstCard = await state(page);
      assert.equal(onFirstCard.phase, 'intro', 'V08: the scene\'s first card follows the title card');
      assert.equal(onFirstCard.actUp, false);
      await page.keyboard.press('ArrowRight');
      const playing = await state(page);
      assert.equal(playing.phase, 'play');
      assert.equal(playing.beat, 0, 'V08: neither lifting key is played');
      // Restarting the scene, or coming back to it from the Scenes page, does not repeat it.
      await page.keyboard.press('Escape');
      await page.click('#dlg-menu button[value="scenes"]');
      await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
      await page.click(`.scene-card[data-index="${index}"]`);
      await waitPhase(page, 'intro');
      assert.equal((await state(page)).actUp, false, 'V08: the title card is shown once');
      assert.equal(await page.locator('.card-act').count(), 0);
    }
    // R08: a four-role scene, the docked card and a nudge: every row of the beat track is in view.
    for (const [width, height] of [[1366, 650], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await load(page, crowd);
      for (let take = givenOf(crowd); take < roles(crowd); take += 1) {
        await page.keyboard.press('h');
        if (take + 1 < roles(crowd)) await nextTake(page);
      }
      await page.waitForSelector('.card-stuck');
      if (!(await page.locator('.card-stuck [data-act="nudge"]').count())) {
        await page.keyboard.press('r');
        await page.keyboard.press('h');
        await page.waitForSelector('.card-stuck [data-act="nudge"]');
      }
      await page.click('.card-stuck [data-act="nudge"]');
      await page.waitForSelector('.card-stuck .stuck-nudge');
      await dockedClear(page, `${width}x${height} with a nudge`);
      assert.ok(await rowsInView(page), `R08: all ${roles(crowd)} rows of the beat track are in view at ${width}x${height}`);
      await page.waitForTimeout(400);
      if (width === 1366) await shot(page, 'not-working-1366x650');
      await page.keyboard.press('r');
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate((id) => window.__chorus.loadScene(id), crowd.id);
    await page.evaluate((scripts) => window.__chorus.solveWith(scripts), crowd.solution);
    await page.evaluate(() => window.__chorus.skip());
    await waitPhase(page, 'result');
    await page.click('.card-result [data-act="next"]');
    await page.waitForFunction((id) => window.__chorus.state().sceneId !== id || window.__chorus.screen !== 'play', crowd.id);

    // F27: resetting progress from inside a scene returns to the title.
    await load(page, first);
    await page.keyboard.press('Escape');
    await page.click('#dlg-menu button[value="settings"]');
    await page.click('#btn-reset');
    await page.click('#btn-reset');
    await page.waitForSelector('#screen-title:not([hidden])');
    assert.equal(await page.locator('dialog[open]').count(), 0, 'F27: no dialog is left open after a reset');
    assert.equal((await state(page)).solved.length, 0, 'progress is gone');
    await context.close();

    /* ---------------- reduced motion: a still on the title, short holds ---------------- */
    const calm = await browser.newContext({ viewport: { width: 1024, height: 720 }, reducedMotion: 'reduce' });
    const quiet = await calm.newPage();
    watch(quiet);
    await quiet.goto(plain);
    await quiet.waitForSelector('#screen-title:not([hidden])');
    await quiet.waitForFunction(() => window.__chorus.attract().still === true);
    await shot(quiet, 'title-reduced-motion');
    // V08: with reduced motion the act's title card is simply there: no entrance, no pulse.
    await quiet.evaluate((id) => window.__chorus.loadScene(id, { fresh: true, act: true }), LEVELS.find((def) => def.act === 2).id);
    await quiet.waitForSelector('.card-act');
    assert.ok(await quiet.evaluate(() => [document.querySelector('.card-act'), document.querySelector('.card-act .slate-prompt')].every((el) => parseFloat(getComputedStyle(el).animationDuration) < 0.01)), 'V08: the title card does not animate with reduced motion');
    await quiet.keyboard.press('Space');
    await quiet.keyboard.press('Space');
    assert.equal((await state(quiet)).phase, 'play');
    assert.equal((await state(quiet)).beat, 0);
    await load(quiet, first);
    await playRoles(quiet, first);
    await waitPhase(quiet, 'result');
    // With reduced motion the finale is one still picture, finished at once.
    await quiet.evaluate((id) => window.__chorus.loadScene(id), last.id);
    await quiet.evaluate((scripts) => window.__chorus.solveWith(scripts), last.solution);
    await quiet.keyboard.press('Enter');
    await waitPhase(quiet, 'result');
    await quiet.click('.card-result [data-act="next"]');
    await quiet.waitForSelector('#screen-finale:not([hidden])');
    await quiet.waitForFunction(() => window.__chorus.finale().done);
    assert.equal(await quiet.evaluate(() => window.__chorus.finale().length), 0, 'reduced motion: the finale does not animate');
    await quiet.keyboard.press('Escape');
    await quiet.waitForSelector('#screen-credits:not([hidden])');
    await calm.close();

    /* ---------------- phone: 360 x 640 ---------------- */
    const phone = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const mobile = await phone.newPage();
    watch(mobile);
    await mobile.goto(plain);
    await mobile.waitForSelector('#screen-title:not([hidden])');
    await mobile.waitForFunction(() => window.__chorus.attract().beat >= 2, null, { timeout: 15000 });
    await shot(mobile, 'mobile-title');
    const noScroll = (target = mobile) => target.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(await noScroll(), 'title has no horizontal scroll at 360px');
    await mobile.tap('#btn-settings');
    await mobile.check('#set-unlock');
    await mobile.tap('#dlg-settings button[value="close"]');
    await mobile.tap('#btn-scenes');
    await mobile.waitForSelector('.scene-card');
    assert.ok(await noScroll(), 'scene select has no horizontal scroll at 360px');
    await shot(mobile, 'mobile-scene-select');
    await open(mobile, duet);
    assert.match(await mobile.locator('.slate-prompt').textContent(), /Tap to begin/);
    // Touch wording: a hint that names keys has a twin that names gestures and buttons.
    for (const def of LEVELS.filter((d) => d.hintTouch)) {
      await open(mobile, def);
      const hint = await mobile.locator('#hint-line').textContent();
      assert.equal(hint, def.hintTouch, `${def.id}: the touch hint is shown on a touch screen`);
      assert.doesNotMatch(hint, /Arrow keys|WASD|Space\b|\b[HPZ] (holds|goes|takes)/, `${def.id}: no key names on touch`);
    }
    await open(mobile, duet);
    await mobile.touchscreen.tap(180, 320);
    await waitPhase(mobile, 'play');
    assert.equal((await state(mobile)).beat, 0, 'the tap that lifts the card is not a wait');
    await mobile.waitForTimeout(700);
    assert.ok(await noScroll(), 'play screen has no horizontal scroll at 360px');
    for (const id of ['btn-undo', 'btn-wait', 'btn-hold', 'btn-retake', 'btn-prev', 'btn-menu', 'btn-mute']) {
      const box = await mobile.locator(`#${id}`).boundingBox();
      assert.ok(box, `${id} is rendered`);
      assert.ok(box.x >= 0 && box.x + box.width <= 360.5 && box.y >= 0 && box.y + box.height <= 640.5, `${id} is inside the viewport`);
      assert.ok(box.width >= 44 && box.height >= 44, `${id} is at least 44px (${box.width}x${box.height})`);
    }
    for (const id of ['btn-wait', 'btn-hold']) {
      assert.ok(await mobile.locator(`#${id}`).isEnabled(), `${id} is enabled once the curtain is up`);
    }
    // F05: the direction is not cut for good; a tap shows all of it.
    await mobile.tap('#scene-direction');
    assert.equal(await mobile.locator('#scene-direction').getAttribute('aria-expanded'), 'true');
    assert.ok(await mobile.evaluate(() => {
      const el = document.getElementById('scene-direction');
      return el.scrollHeight <= el.clientHeight + 1;
    }), 'F05: the expanded direction shows every line');
    await mobile.tap('#scene-direction');
    // A swipe on the stage moves the live role; a tap waits.
    const stage = await mobile.locator('#stage').boundingBox();
    const cx = stage.x + stage.width / 2;
    const cy = stage.y + stage.height / 2;
    const client = await phone.newCDPSession(mobile);
    const touch = (type, x, y) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', cx - 40, cy);
    await touch('touchMove', cx + 10, cy);
    await touch('touchMove', cx + 50, cy);
    await touch('touchEnd', cx + 50, cy);
    await mobile.waitForFunction(() => window.__chorus.state().beat === 1);
    assert.equal(await mobile.evaluate(() => window.__chorus.session.live), 'R', 'a swipe right records R');
    await mobile.tap('#stage');
    await mobile.waitForFunction(() => window.__chorus.state().beat === 2);
    assert.equal(await mobile.evaluate(() => window.__chorus.session.live), 'RW', 'a tap records a wait');
    await mobile.tap('#btn-undo');
    await mobile.tap('#btn-undo');
    assert.equal((await state(mobile)).beat, 0, 'the undo button steps back');
    await press(mobile, duet.solution[0]);
    // R01 on touch: a tap on the stage about 800 ms after the card came up lifts it and is
    // not a wait; the next tap is.
    await cardUp(mobile);
    await mobile.waitForTimeout(800);
    await mobile.tap('#stage');
    await waitPhase(mobile, 'play');
    assert.equal(await mobile.locator('.card-take').count(), 0);
    assert.equal(await mobile.evaluate(() => window.__chorus.session.live), '', 'R01: the tap that lifts the card is not a wait');
    await mobile.waitForTimeout(450);
    assert.ok(await mobile.isVisible('#prev-sub'), 'R07: the phone shows what Prev role clears');
    await press(mobile, duet.solution[1].slice(0, half));
    await mobile.waitForTimeout(600);
    await shot(mobile, 'mobile-play');
    assert.ok(await noScroll(), 'still no horizontal scroll mid-play');

    // F05: the first card of a tape scene fits the phone's stage, tape note included.
    const inside = (target) => target.evaluate(() => {
      const card = document.querySelector('.card-take').getBoundingClientRect();
      return card.top >= 0 && card.bottom <= window.innerHeight && card.left >= 0 && card.right <= window.innerWidth && card.height > 0;
    });
    for (const def of LEVELS.filter((d) => givenOf(d) > 0)) {
      await open(mobile, def);
      assert.ok(await inside(mobile), `F05: ${def.id}'s first card is shown whole at 360x640`);
    }
    await open(mobile, tapes);
    await mobile.waitForTimeout(450);
    await shot(mobile, 'mobile-tapes-card');

    // The scene with the most roles still fits the phone.
    await open(mobile, finale);
    await mobile.touchscreen.tap(180, 320);
    await waitPhase(mobile, 'play');
    await press(mobile, finale.solution[givenOf(finale)].slice(0, Math.ceil(finale.beats / 2)));
    await mobile.waitForTimeout(2400);
    assert.ok(await noScroll(), 'the finale has no horizontal scroll at 360px');
    const stageBox = await mobile.locator('#stage').boundingBox();
    assert.ok(stageBox.height >= 180, `the stage keeps a usable height on a phone (${stageBox.height}px)`);
    const controls = await mobile.locator('#btn-prev').boundingBox();
    assert.ok(controls.y + controls.height <= 640.5, 'controls stay on screen in the finale');
    await shot(mobile, 'mobile-finale');

    // The docked card on a small phone: the worst case is the scene with the most roles,
    // with a nudge showing.
    await mobile.tap('#btn-hold');
    await nextTake(mobile);
    await mobile.tap('#btn-hold');
    await mobile.waitForSelector('.card-stuck');
    await dockedClear(mobile, '360x640');
    await mobile.tap('.card-stuck [data-act="retake"]');
    await mobile.tap('#btn-hold');
    await mobile.waitForSelector('.card-stuck [data-act="nudge"]');
    await mobile.tap('.card-stuck [data-act="nudge"]');
    await mobile.waitForSelector('.card-stuck .stuck-nudge');
    await dockedClear(mobile, '360x640 with a nudge');
    assert.equal(await mobile.evaluate(() => document.activeElement?.dataset.act), 'undo');
    await mobile.waitForTimeout(400);
    await shot(mobile, 'mobile-not-working');
    await mobile.tap('.card-stuck [data-act="undo"]');
    assert.equal((await state(mobile)).beat, finale.beats - 1, 'Undo on the card steps back one beat');
    await phone.close();

    /* ---------------- phone: 390 x 844 ---------------- */
    const tall = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const big = await tall.newPage();
    watch(big);
    await big.goto(plain);
    await big.waitForSelector('#screen-title:not([hidden])');
    await open(big, first);
    assert.equal(await big.locator('#hint-line').textContent(), first.hintTouch);
    await big.touchscreen.tap(195, 420);
    await waitPhase(big, 'play');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await big.tap('#btn-hold');
      await big.waitForSelector('.card-stuck');
      if (attempt === 0) await big.tap('.card-stuck [data-act="retake"]');
    }
    assert.match(await big.locator('.card-stuck').textContent(), /Nudge\?/);
    await dockedClear(big, '390x844');
    await big.tap('.card-stuck [data-act="nudge"]');
    await dockedClear(big, '390x844 with a nudge');
    await big.waitForTimeout(400);
    await shot(big, 'mobile-nudge');
    await big.tap('.card-stuck [data-act="retake"]');
    assert.match(await big.locator('#toast').textContent(), /Undo brings it back/, 'toasts name buttons, not keys, on touch');
    // R03: the widest and the tallest maps on a 390 px phone.
    for (const def of [[...LEVELS].sort((x, y) => y.map[0].length - x.map[0].length)[0], [...LEVELS].sort((x, y) => y.map.length - x.map.length || roles(y) - roles(x))[0]]) {
      await open(big, def);
      await big.touchscreen.tap(195, 420);
      await waitPhase(big, 'play');
      await big.waitForTimeout(300);
      const { tile } = await state(big);
      assert.ok(tile >= 30, `R03: ${def.id} has tiles of ${tile}px at 390x844`);
      assert.deepEqual(await statusWraps(big), [], `V02: ${def.id}: the status lines wrap only at their separators at 390x844`);
      if (def.map.length >= 8) {
        await big.waitForTimeout(2200);
        await shot(big, 'mobile-play-390x844');
      }
    }
    // V02: the longest status lines on the phone.
    await checkStatus(big, '390x844');
    // V07: the Scenes page opened from the in-game menu starts at the top, heading in view.
    // The third scene is the one to play next, as it was in the review.
    for (const def of LEVELS.slice(0, 2)) {
      await big.evaluate((id) => window.__chorus.loadScene(id), def.id);
      await big.evaluate((scripts) => window.__chorus.solveWith(scripts), def.solution);
      await big.evaluate(() => window.__chorus.skip());
      await waitPhase(big, 'result');
    }
    await open(big, LEVELS[2]);
    await big.touchscreen.tap(195, 420);
    await waitPhase(big, 'play');
    await big.tap('#btn-menu');
    await big.tap('#dlg-menu button[value="scenes"]');
    await big.waitForSelector('#screen-select:not([hidden]) .scene-card');
    await big.waitForTimeout(200);
    const heading = await big.locator('#screen-select h2').boundingBox();
    assert.equal(await big.evaluate(() => window.scrollY), 0, 'V07: the Scenes page is not scrolled when it opens from the menu');
    assert.ok(heading.y >= 0 && heading.y + heading.height <= 844, `V07: the "Scenes" heading is in view (${heading.y}px from the top)`);
    assert.equal(await big.locator('.scene-card.current').getAttribute('data-index'), '2');
    assert.ok(await big.evaluate(() => document.activeElement?.classList.contains('current')), 'V07: the scene to play next has the focus');
    // The finale on a phone.
    await big.evaluate((id) => window.__chorus.loadScene(id), last.id);
    await big.evaluate((scripts) => window.__chorus.solveWith(scripts), last.solution);
    await big.evaluate(() => window.__chorus.skip());
    await waitPhase(big, 'result');
    await big.tap('.card-result [data-act="next"]');
    await big.waitForSelector('#finale-text.shown');
    await big.waitForFunction(() => window.__chorus.finale().done, null, { timeout: 15000 });
    const finaleButton = await big.locator('#btn-finale').boundingBox();
    assert.ok(finaleButton.y + finaleButton.height <= 844.5 && finaleButton.height >= 44, 'the finale button is on screen on a phone');
    await shot(big, 'mobile-finale-bow');
    await big.tap('#btn-finale');
    await big.waitForSelector('#screen-credits:not([hidden])');
    await tall.close();

    /* ---------------- phone landscape: 740 x 360 ---------------- */
    const wide = await browser.newContext({ viewport: { width: 740, height: 360 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const land = await wide.newPage();
    watch(land);
    await land.goto(plain);
    await land.waitForSelector('#screen-title:not([hidden])');
    await land.waitForTimeout(1500);
    assert.ok(await land.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1), 'F28: the landscape title does not scroll');
    await shot(land, 'landscape-title');
    await land.tap('#btn-settings');
    const done = await land.locator('#dlg-settings button[value="close"]').boundingBox();
    assert.ok(done.y + done.height <= 360.5, 'F28: Done is reachable in the landscape settings without scrolling');
    await land.tap('#dlg-settings button[value="close"]');
    await open(land, finale);
    assert.ok(await inside(land), 'F05: the first card is shown whole in landscape');
    await land.touchscreen.tap(200, 180);
    await waitPhase(land, 'play');
    assert.ok(await land.locator('#scene-direction').isVisible(), 'F05: the direction is shown in landscape');
    const rows = await land.evaluate(() => [...document.querySelectorAll('.track-row')].map((row) => {
      const head = row.querySelector('.track-role').getBoundingClientRect();
      const cell = row.querySelector('.cell').getBoundingClientRect();
      const letter = row.querySelector('.role-letter').getBoundingClientRect();
      return { gap: cell.left - head.right, letter: letter.width, inView: row.getBoundingClientRect().bottom <= window.innerHeight };
    }));
    for (const row of rows) {
      assert.ok(row.gap >= 0, 'F15: the row header does not run under the first beat cell');
      assert.ok(row.letter >= 16, 'F15: the role letter is not squeezed');
    }
    assert.ok(await noScroll(land), 'no horizontal scroll in landscape');
    await land.waitForTimeout(2400);
    await shot(land, 'landscape-play');
    // The docked card in landscape sits beside the stage.
    await land.tap('#btn-hold');
    await nextTake(land);
    await land.tap('#btn-hold');
    await land.waitForSelector('.card-stuck');
    await dockedClear(land, '740x360');
    await land.tap('.card-stuck [data-act="retake"]');
    await land.tap('#btn-hold');
    await land.waitForSelector('.card-stuck [data-act="nudge"]');
    await land.tap('.card-stuck [data-act="nudge"]');
    await dockedClear(land, '740x360 with a nudge');
    await land.waitForTimeout(400);
    await shot(land, 'landscape-not-working');
    await wide.close();

    /* ---------------- music settings and "Play in tempo" ---------------- */
    /** Presses a key each time the footlights come up, as a player who watches them does; `late` is ms by beat. */
    const onPulse = async (page, script, late = {}) => {
      for (const [beat, action] of [...script].entries()) {
        await page.evaluate(() => new Promise((done) => {
          const lights = document.getElementById('pulse');
          let before = 1;
          const look = () => {
            const now = Number(lights.style.opacity);
            if (now > before + 0.1 && before < 0.1) done();
            else {
              before = now;
              requestAnimationFrame(look);
            }
          };
          requestAnimationFrame(look);
        }));
        await page.waitForTimeout(late[beat] ?? 0);
        await page.keyboard.press(KEYS[action]);
      }
    };
    for (const options of [{ viewport: { width: 1280, height: 720 } }, { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }]) {
      const band = await browser.newContext(options);
      const music = await band.newPage();
      watch(music);
      await music.goto(base);
      await music.waitForSelector('#screen-title:not([hidden])');
      const size = `${options.viewport.width}x${options.viewport.height}`;
      const checked = (selector) => music.getAttribute(selector, 'aria-checked');
      assert.equal(await checked('#btn-tempo'), 'true', 'tempo is on for a first visit');
      assert.ok(await reachable(music, '#btn-tempo'), `the tempo switch can be pressed at ${size}`);
      // Cold playtest: it is a button of the menu, right under Play and no narrower than it.
      const [playBox, tempoBox, scenesBox] = await Promise.all(['#btn-play', '#btn-tempo', '#btn-scenes'].map((sel) => music.locator(sel).boundingBox()));
      assert.ok(await music.evaluate(() => document.getElementById('btn-tempo').matches('.title-menu > .btn')), 'the tempo switch is a menu button');
      assert.ok(tempoBox.y >= playBox.y + playBox.height && tempoBox.y + tempoBox.height <= scenesBox.y, `it stands between Play and the other buttons at ${size}`);
      assert.ok(tempoBox.width >= playBox.width - 1 && tempoBox.height >= 44, `and is a full-size button at ${size}`);
      await music.focus('#btn-tempo');
      await music.keyboard.press('Space');
      assert.equal(await checked('#btn-tempo'), 'false', 'and can be switched off');
      await music.keyboard.press('Space');
      assert.equal(await checked('#btn-tempo'), 'true');
      await music.click('#btn-settings');
      assert.ok(await music.isChecked('#set-tempo'), 'the same switch in Settings');
      for (const id of ['set-music', 'set-effects']) {
        assert.ok(await music.isChecked(`#${id}`));
        await music.focus(`#${id}`);
        await music.keyboard.press('Space');
        assert.equal(await music.isChecked(`#${id}`), false, `${id} works from the keyboard`);
      }
      assert.deepEqual(await music.evaluate(() => { const { music: m, effects, tempo } = window.__chorus.save().settings; return { m, effects, tempo }; }), { m: false, effects: false, tempo: true });
      await music.click('#set-music');
      await music.click('#set-effects');
      await music.click('#dlg-settings button[value="close"]');

      await load(music, duet);
      await music.waitForSelector('#tempo-count:not([hidden])', { timeout: 5000 }); // shown on the next drawn frame
      for (let role = 0; role < roles(duet); role += 1) {
        await onPulse(music, duet.solution[role]);
        if (role + 1 < roles(duet)) await nextTake(music);
      }
      assert.ok(await music.locator('.cell.in-time').count() >= 5, 'a player who watches the lights is mostly in time');
      await waitPhase(music, 'result');
      const judged = /(\d+) of (\d+) beats on the pulse/.exec(await music.textContent('.tempo-mark:not(.handoff-mark)'));
      assert.ok(judged, 'the result card has its line');
      const earned = await music.locator('.tempo-mark.earned:not(.handoff-mark)').count() === 1;
      assert.equal(earned, judged[1] * 5 >= judged[2] * 4);
      assert.equal(await music.evaluate((id) => window.__chorus.save().solved[id].inTime === true, duet.id), earned);
      assert.equal(await music.locator('.award').count(), 2, 'it is not one of the ribbons');
      await music.waitForTimeout(1800);
      assert.ok(await reachable(music, '.card-result [data-act="next"]'), `the way on is in reach at ${size}`);
      await shot(music, `tempo-${options.isMobile ? 'phone' : 'desktop'}`);
      await band.close();
    }

    /* ---------------- the ?tempo=1 link and the handoff ---------------- */
    const withGoal = LEVELS.filter((def) => goalOf(parseLevel(def)));
    for (const options of [{ viewport: { width: 1280, height: 720 } }, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }]) {
      const name = options.isMobile ? 'phone' : 'desktop';
      const context = await browser.newContext(options);
      const page = await context.newPage();
      watch(page);
      await page.goto(`${base}&tempo=1`);
      await page.waitForSelector('#screen-play:not([hidden]) .card-take');
      await waitPhase(page, 'intro');
      const def = withGoal[0];
      const [{ give, take }] = handoffs(parseLevel(def), def.solution).pairs;
      assert.equal((await state(page)).sceneId, def.id, 'the link opens on the first scene with a handoff');
      assert.match(await page.textContent('.card-take'), /Your goal is the handoff: /);
      await shot(page, `handoff-goal-${name}`);
      await page.keyboard.press('Enter');
      await waitPhase(page, 'play');
      await page.waitForFunction(() => /^Count in 2$/.test(document.getElementById('tempo-count').textContent), null, { timeout: 5000 });
      await onPulse(page, def.solution[0]);
      await nextTake(page);
      await onPulse(page, def.solution[1], { [take.beat]: 190 });
      await waitPhase(page, 'result');
      assert.match(await page.textContent('.result-head:has(.handoff-title.missed)'), /late through the door \(beat \d+\)/, 'a handoff out of time says who and how');
      await page.waitForTimeout(1800); // until both ribbons are up
      assert.ok(await reachable(page, '.handoff-again button'), 'and the take can be recorded again from there');
      assert.ok(await reachable(page, '.card-result [data-act="next"]'));
      await shot(page, `handoff-missed-${name}`);
      // A busy machine may miss the pulse by itself; the card names the role again, and so on.
      for (let tries = 0; tries < 4 && await page.locator('.handoff-title.missed').count(); tries += 1) {
        await page.click('.handoff-again button');
        await waitPhase(page, 'play');
        await onPulse(page, def.solution[(await state(page)).liveRole]);
        await waitPhase(page, 'result');
      }
      assert.equal(await page.locator('.handoff-title.earned').count(), 1, 'landed');
      assert.equal(await page.locator('.cell.hand-landed').count(), 2, 'with both of its cells lit');
      assert.ok(await page.isVisible(`.track-row:nth-child(${give.role + 1}) .hand-landed`));
      assert.equal(await page.evaluate((id) => window.__chorus.save().solved[id].handoff, def.id), true);
      await page.waitForTimeout(1800);
      await shot(page, `handoff-landed-${name}`);
      await page.click('.card-result [data-act="scenes"]');
      await page.waitForSelector('#screen-select:not([hidden])');
      assert.match(await page.textContent('#select-progress'), new RegExp(`1 of ${withGoal.length} handoffs in tempo`));
      assert.equal(await page.locator('.card-handoff:not(.owed)').count(), 1);
      await context.close();
    }

    assert.deepEqual(problems, [], 'no console errors or failed requests');
    console.log(`e2e smoke passed: ${LEVELS.length} scenes solved${WRITE_SHOTS ? '; screenshots written to docs/screenshots/' : ''}`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
