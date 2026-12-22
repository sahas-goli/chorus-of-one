#!/usr/bin/env node
/**
 * Browser smoke test against the shipped scenes (src/levels.js): plays scenes from their
 * stored solutions with real key presses, solves all 18 through the ?test=1 hook, checks
 * the phone layout, and saves screenshots to docs/screenshots/.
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
  const problems = [];
  const browser = await chromium.launch();
  const watch = (page) => {
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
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
  /** Waits for the between-takes card, lifts it with Enter and lets the stray-press guard pass. */
  const nextTake = async (page) => {
    await page.waitForSelector('.card-take');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'play');
    await page.waitForTimeout(450);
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

  try {
    /* ---------------- desktop: title, attract replay, scene select ---------------- */
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    watch(page);
    await page.goto(base);
    await page.waitForSelector('#screen-title:not([hidden])');
    assert.equal((await page.evaluate(() => window.__chorus.attract())).sceneId, finale.id, 'the title replays the last scene with the most roles');
    await page.waitForFunction(() => window.__chorus.attract().beat >= 3, null, { timeout: 15000 });
    await shot(page, 'title');
    assert.deepEqual(problems, [], 'the attract replay runs without errors');

    await page.click('#btn-scenes');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card').count(), LEVELS.length, 'every scene has a card');
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), 1, 'only the first scene is open at the start');
    await page.click('#screen-select [data-nav="title"]');

    /* ---------------- first scene by key presses ---------------- */
    await page.click('#btn-play');
    await page.waitForSelector('#screen-play:not([hidden])');
    assert.equal((await state(page)).sceneId, first.id, 'Play opens the first scene');
    await page.waitForSelector('.card-take .slate-prompt');
    await page.waitForTimeout(450);
    await shot(page, 'take-card');
    await page.waitForTimeout(2500);
    assert.equal((await state(page)).phase, 'intro', 'F06: the first card waits for the player');
    assert.ok(await page.locator('#btn-wait').isDisabled(), 'F25: Wait is disabled while the card is up');

    assert.ok(await page.locator('#btn-undo').isDisabled() && await page.locator('#btn-retake').isDisabled(), 'N08: Undo and Retake are disabled on the first card');
    // N02: Space on "press any key to begin" only lifts the card.
    await page.keyboard.press('Space');
    assert.equal((await state(page)).phase, 'play');
    assert.equal((await state(page)).beat, 0, 'N02: Space on the first card does not spend a beat');
    for (const key of ['z', 'r', 'p', 'h', 't', 'g', 'Enter']) {
      await open(page, first);
      await page.keyboard.press(key);
      const lifted = await state(page);
      assert.equal(lifted.phase, 'play', `N02: ${key} lifts the first card`);
      assert.equal(lifted.beat, 0, `N02: ${key} does nothing else`);
    }
    await open(page, first);

    // F06: three quick steps at scene start are all played.
    const opening = first.solution[givenOf(first)].slice(0, 3);
    await press(page, opening);
    const begun = await state(page);
    assert.equal(begun.phase, 'play');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), opening, 'F06: no key is swallowed by the card');
    await page.waitForTimeout(700);
    await shot(page, 'first-scene');

    // A mouse click on the stage must not spend a beat.
    await page.click('#stage', { position: { x: 30, y: 30 } });
    assert.equal((await state(page)).beat, 3, 'a mouse click is not a wait');

    // F10: a retake can be taken back.
    await page.keyboard.press('r');
    assert.equal((await state(page)).beat, 0);
    await page.keyboard.press('z');
    assert.equal(await page.evaluate(() => window.__chorus.session.live), opening, 'F10: undo restores a cleared take');

    // F08 and F09: the "not working yet" card survives P and stray clicks.
    await page.keyboard.press('r');
    await page.keyboard.press('h');
    await page.waitForSelector('.card-stuck');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.act), 'retake', 'F17: the card focuses Retake');
    await page.keyboard.press('p');
    await page.waitForTimeout(200);
    assert.ok(await page.isVisible('.card-stuck'), 'F08: P with no earlier role leaves the card up');
    assert.equal((await state(page)).phase, 'stuck');
    await page.click('#stage', { position: { x: 30, y: 30 } });
    await page.waitForTimeout(200);
    assert.ok(await page.isVisible('.card-stuck'), 'F09: a stage click does not retake');
    assert.equal((await state(page)).beat, first.beats);
    await page.waitForTimeout(300);
    await shot(page, 'not-working-yet');
    await page.keyboard.press('r');

    await playRoles(page, first);
    const solvedAt = Date.now();
    const solved = await state(page);
    assert.equal(solved.status, 'solved', 'the stored solution solves the first scene');
    assert.ok(solved.solved.includes(first.id), 'the solve was saved');
    await waitPhase(page, 'result');
    assert.ok(Date.now() - solvedAt < 3800, `F21: result card about 3 s after the last key (${Date.now() - solvedAt} ms)`);
    await page.waitForSelector('.card-result [data-act="next"]');
    assert.ok(await page.isVisible('.card-result .awards'), 'ribbons are shown');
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
    // F21: a take change is playable about 1.2 s after the last beat.
    await load(page, duet);
    await press(page, duet.solution[0]);
    const takeEnd = Date.now();
    await waitPhase(page, 'play');
    assert.ok(Date.now() - takeEnd < 1900, `F21: take change in about 1.2 s (${Date.now() - takeEnd} ms)`);
    assert.equal((await state(page)).liveRole, 1);

    // N03: keys mashed at the end of a take never reach the next role.
    await load(page, duet);
    await press(page, duet.solution[0]);
    for (const key of ['Space', 'ArrowRight', 'Space', 'ArrowDown', 'Space', 'Space']) await page.keyboard.press(key);
    await waitPhase(page, 'play');
    assert.equal((await state(page)).liveRole, 1);
    assert.equal(await page.evaluate(() => window.__chorus.session.live), '', 'N03: nothing leaked into the new take');

    await load(page, duet);
    await press(page, duet.solution[0]);
    await page.waitForSelector('.card-take');
    await shot(page, 'curtain-card');
    await waitPhase(page, 'play');

    // F26: the menu pauses the curtain and the card.
    await load(page, duet);
    await press(page, duet.solution[0]);
    assert.equal((await state(page)).phase, 'interlude', 'curtain falls between takes');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#dlg-menu[open]');
    await page.waitForTimeout(4500);
    const paused = await state(page);
    assert.equal(paused.phase, 'interlude', 'F26: nothing moves on behind the menu');
    assert.equal(paused.paused, true);
    await page.keyboard.press('Escape');
    await waitPhase(page, 'play');
    await page.waitForTimeout(450);
    const half = Math.min(3, duet.beats - 1);
    await press(page, duet.solution[1].slice(0, half));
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
    assert.match(await page.locator('#live').textContent(), /restored/i, 'F17: toasts reach the live region');

    await press(page, duet.solution[1].slice(half));
    assert.equal((await state(page)).status, 'solved', 'the two-role scene is solved by key presses');
    assert.equal(await page.evaluate(() => window.__chorus.progress()), null, 'a solved scene leaves no rehearsal behind');
    await waitPhase(page, 'opening');
    await page.waitForTimeout(350);
    await shot(page, 'opening-night');
    await page.keyboard.press('ArrowLeft');
    assert.equal((await state(page)).phase, 'result', 'F21: any key skips opening night straight to the card');

    /* ---------------- crates and doors ---------------- */
    await load(page, props);
    await playRoles(page, props, roles(props) - 1);
    const lastScript = props.solution[roles(props) - 1];
    const cut = Math.ceil(props.beats * 0.55);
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
    assert.match(await page.locator('#beat-status').textContent(), /Your steps 0/, 'F12: the tapes\' steps are not charged to the player');
    if (tapeLevel.par !== null) {
      const mine = tapeLevel.par - countSteps(tapes.given);
      assert.match(await page.locator('#beat-status').textContent(), new RegExp(`Par ${mine}\\b`), 'F12: par is for the player\'s part');
    }
    await page.keyboard.press('p');
    await page.keyboard.press('z');
    assert.equal((await state(page)).liveRole, taped, 'P and undo cannot reach a taped role');
    await page.waitForTimeout(2400);
    await shot(page, 'tapes-paths');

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
    await press(page, tapes.solution[taped].slice(1, cutTape));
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
    await page.click('.card-result [data-act="scenes"]');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), LEVELS.length, 'everything is open once solved');
    await page.waitForTimeout(200);
    await shot(page, 'scene-select', { fullPage: true });

    // N10: with everything solved the title offers to play again.
    await page.click('#screen-select [data-nav="title"]');
    assert.match(await page.locator('#btn-play').textContent(), /Play again/);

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
    await quiet.goto(base);
    await quiet.waitForSelector('#screen-title:not([hidden])');
    await quiet.waitForFunction(() => window.__chorus.attract().still === true);
    await shot(quiet, 'title-reduced-motion');
    await load(quiet, first);
    await playRoles(quiet, first);
    await waitPhase(quiet, 'result');
    await calm.close();

    /* ---------------- phone: 360 x 640 ---------------- */
    const phone = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const mobile = await phone.newPage();
    watch(mobile);
    await mobile.goto(base);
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
    await nextTake(mobile);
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
    await phone.close();

    /* ---------------- phone landscape: 740 x 360 ---------------- */
    const wide = await browser.newContext({ viewport: { width: 740, height: 360 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const land = await wide.newPage();
    watch(land);
    await land.goto(base);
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
    await wide.close();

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
