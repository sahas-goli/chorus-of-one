#!/usr/bin/env node
/**
 * Browser smoke test against the shipped scenes (src/levels.js): plays scenes from their
 * stored solutions with real key presses, solves all 18 through the ?test=1 hook, checks
 * the phone layout, and saves screenshots to docs/screenshots/.
 *
 *   npm run e2e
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
  const byId = (id) => LEVELS.find((def) => def.id === id);
  const givenOf = (def) => (Array.isArray(def.given) ? def.given.length : 0);
  mkdirSync(SHOTS, { recursive: true });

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
  const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });
  const load = async (page, id) => {
    await page.evaluate((scene) => window.__chorus.loadScene(scene), id);
    await waitPhase(page, 'play');
  };
  /** Plays one role's script (or its first `count` beats) with real key presses. */
  const press = async (page, script, count = script.length) => {
    for (const action of script.slice(0, count)) await page.keyboard.press(KEYS[action]);
  };
  /** Plays every role the player records, up to (not including) `stopRole`. */
  const playRoles = async (page, def, stopRole = def.solution.length) => {
    for (let role = givenOf(def); role < stopRole; role += 1) {
      await waitPhase(page, 'play');
      assert.equal((await state(page)).liveRole, role, `${def.id}: role ${role + 1} is live`);
      await press(page, def.solution[role]);
    }
  };

  try {
    /* ---------------- desktop: title -> scene 1 -> solved ---------------- */
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    watch(page);
    await page.goto(base);
    await page.waitForSelector('#screen-title:not([hidden])');
    await page.waitForTimeout(400);
    await shot(page, 'title');

    await page.click('#btn-scenes');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card').count(), LEVELS.length, 'every scene has a card');
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), 1, 'only the first scene is open at the start');
    await page.click('#screen-select [data-nav="title"]');

    await page.click('#btn-play');
    await page.waitForSelector('#screen-play:not([hidden])');
    assert.equal((await state(page)).sceneId, LEVELS[0].id, 'Play opens the first scene');
    await page.waitForTimeout(450);
    await shot(page, 'take-card');
    await waitPhase(page, 'play');
    await page.waitForTimeout(600);
    await shot(page, 'first-scene');

    // A mouse click on the stage must not spend a beat.
    await page.click('#stage');
    assert.equal((await state(page)).beat, 0, 'a mouse click is not a wait');

    await playRoles(page, LEVELS[0]);
    const solved = await state(page);
    assert.equal(solved.status, 'solved', 'the stored solution solves scene 1');
    assert.ok(solved.solved.includes(LEVELS[0].id), 'the solve was saved');
    await waitPhase(page, 'result');
    await page.waitForSelector('.card-result [data-act="next"]');
    assert.ok(await page.isVisible('.card-result .awards'), 'ribbons are shown');
    await page.waitForTimeout(1500);
    await shot(page, 'solved');

    // Undo still works from the result card, and mashing keys never corrupts the session.
    await page.keyboard.press('z');
    assert.equal((await state(page)).status, 'playing', 'undo returns to rehearsal');
    for (const key of ['ArrowLeft', 'z', 'z', 'ArrowRight', 'r', 'ArrowUp', 'Space', 'z', 'h', 'z', 'p', 'r']) {
      await page.keyboard.press(key);
    }
    const mashed = await state(page);
    assert.ok(mashed.beat >= 0 && mashed.beat <= LEVELS[0].beats, 'beat stays in range after mashing');

    /* ---------------- Act I, two roles: curtain card and an echo ---------------- */
    const duet = byId('a1s4');
    await load(page, duet.id);
    await press(page, duet.solution[0]);
    assert.equal((await state(page)).phase, 'interlude', 'curtain falls between takes');
    await page.waitForSelector('.card-take', { timeout: 5000 });
    await page.waitForFunction(() => window.__chorus.state().liveRole === 1);
    await page.waitForTimeout(450);
    await shot(page, 'curtain-card');
    await waitPhase(page, 'play');
    await press(page, duet.solution[1], 3);
    await page.waitForTimeout(700);
    await shot(page, 'mid-play-echo');
    // An unsolved final curtain shows the gentle card.
    await page.keyboard.press('r');
    await page.keyboard.press('h');
    await page.waitForSelector('.card-stuck');
    await page.waitForTimeout(400);
    await shot(page, 'not-working-yet');
    await page.keyboard.press('r');
    await press(page, duet.solution[1]);
    assert.equal((await state(page)).status, 'solved', 'a1s4 solved by key presses');
    await waitPhase(page, 'opening');
    await page.waitForTimeout(700);
    await shot(page, 'opening-night');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'result');

    /* ---------------- Act II: crates and doors ---------------- */
    const props = byId('a2s6');
    await load(page, props.id);
    await playRoles(page, props, props.solution.length - 1);
    await waitPhase(page, 'play');
    await press(page, props.solution[props.solution.length - 1], 7);
    await page.waitForTimeout(700);
    await shot(page, 'crate-door-mid-play');
    await press(page, props.solution[props.solution.length - 1].slice(7));
    assert.equal((await state(page)).status, 'solved', 'a2s6 solved by key presses');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'result');

    /* ---------------- Act III: tapes ---------------- */
    const tapes = byId('a3s4');
    await page.evaluate((id) => window.__chorus.loadScene(id), tapes.id);
    await page.waitForSelector('.card-take .tape-chip');
    await page.waitForTimeout(450);
    await shot(page, 'tapes-take-card');
    await waitPhase(page, 'play');
    const start = await state(page);
    assert.equal(start.liveRole, tapes.given.length, 'the player starts at the first role without a tape');
    assert.ok(await page.locator('#btn-prev').isDisabled(), 'Previous role is disabled when only tapes come before');
    assert.equal(await page.locator('.track-row[data-taped] .tape-badge').count(), tapes.given.length, 'taped rows carry the tape badge');
    assert.equal(await page.locator('.track-row[data-taped] .cell:not(.k-empty)').count(), tapes.given.length * tapes.beats, 'taped scripts are readable from the start');
    assert.match(await page.locator('.track-row[data-taped] .role-state').first().textContent(), /on tape/);
    await page.keyboard.press('p');
    await page.keyboard.press('z');
    assert.equal((await state(page)).liveRole, tapes.given.length, 'P and undo cannot reach a taped role');
    await press(page, tapes.solution[tapes.given.length], 3);
    await page.waitForTimeout(1800);
    await shot(page, 'tapes-mid-play');
    await press(page, tapes.solution[tapes.given.length].slice(3));
    const improv = await state(page);
    assert.equal(improv.status, 'solved', 'a3s4 solved by key presses');
    assert.ok(improv.flubs > 0, 'the tape flubbed');
    assert.equal(improv.ribbons.improv, true, 'Improv ribbon awarded');
    await waitPhase(page, 'opening');
    await page.keyboard.press('Enter');
    await waitPhase(page, 'result');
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
    await page.click('.card-result [data-act="scenes"]');
    await page.waitForSelector('#screen-select:not([hidden]) .scene-card');
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), LEVELS.length, 'everything is open once solved');
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(SHOTS, 'scene-select.png'), fullPage: true });
    await context.close();

    /* ---------------- phone: 360 x 640 ---------------- */
    const phone = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const mobile = await phone.newPage();
    watch(mobile);
    await mobile.goto(base);
    await mobile.waitForSelector('#screen-title:not([hidden])');
    await mobile.waitForTimeout(300);
    await shot(mobile, 'mobile-title');
    const noScroll = () => mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(await noScroll(), 'title has no horizontal scroll at 360px');
    await mobile.tap('#btn-scenes');
    await mobile.waitForSelector('.scene-card');
    assert.ok(await noScroll(), 'scene select has no horizontal scroll at 360px');
    await shot(mobile, 'mobile-scene-select');
    const target = byId('a1s4');
    await load(mobile, target.id);
    await mobile.waitForTimeout(700);
    assert.ok(await noScroll(), 'play screen has no horizontal scroll at 360px');
    for (const id of ['btn-undo', 'btn-wait', 'btn-hold', 'btn-retake', 'btn-prev', 'btn-menu', 'btn-mute']) {
      const box = await mobile.locator(`#${id}`).boundingBox();
      assert.ok(box, `${id} is rendered`);
      assert.ok(box.x >= 0 && box.x + box.width <= 360.5 && box.y >= 0 && box.y + box.height <= 640.5, `${id} is inside the viewport`);
      assert.ok(box.width >= 44 && box.height >= 44, `${id} is at least 44px (${box.width}x${box.height})`);
    }
    for (const id of ['btn-wait', 'btn-hold', 'btn-retake']) {
      assert.ok(await mobile.locator(`#${id}`).isEnabled(), `${id} is enabled once the curtain is up`);
    }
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
    await press(mobile, target.solution[0]);
    await waitPhase(mobile, 'play');
    await press(mobile, target.solution[1], 3);
    await mobile.waitForTimeout(600);
    await shot(mobile, 'mobile-play');
    assert.ok(await noScroll(), 'still no horizontal scroll mid-play');

    // The largest scene, with three tapes and sixteen-wide tracks, still fits the phone.
    const finale = byId('a3s6');
    await load(mobile, finale.id);
    await press(mobile, finale.solution[finale.given.length], 6);
    await mobile.waitForTimeout(600);
    assert.ok(await noScroll(), 'the finale has no horizontal scroll at 360px');
    const stageBox = await mobile.locator('#stage').boundingBox();
    assert.ok(stageBox.height >= 200, `the stage keeps a usable height on a phone (${stageBox.height}px)`);
    const controls = await mobile.locator('#btn-prev').boundingBox();
    assert.ok(controls.y + controls.height <= 640.5, 'controls stay on screen in the finale');
    await shot(mobile, 'mobile-tapes-finale');
    await phone.close();

    assert.deepEqual(problems, [], 'no console errors or failed requests');
    console.log(`e2e smoke passed: ${LEVELS.length} scenes solved; screenshots in docs/screenshots/`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
