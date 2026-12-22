#!/usr/bin/env node
/**
 * Browser smoke test: plays the first scene from its stored solution with real key presses,
 * checks the phone layout, and saves screenshots to docs/screenshots/.
 *
 *   npm run e2e            (uses src/levels.js; set LEVELS=dev for src/ui/dev-levels.js)
 */
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { existsSync, mkdirSync } from 'node:fs';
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
  const useDev = process.env.LEVELS === 'dev' || !existsSync(join(ROOT, 'src', 'levels.js'));
  const levelsModule = await import(useDev ? '../../src/ui/dev-levels.js' : '../../src/levels.js');
  const LEVELS = levelsModule.LEVELS;
  const multiIndex = LEVELS.findIndex((def) => def.solution.length > 1);
  mkdirSync(SHOTS, { recursive: true });

  const { chromium } = await loadPlaywright();
  const port = await freePort();
  const server = await startServer(port);
  const base = `http://localhost:${port}/index.html?test=1${useDev ? '&levels=dev' : ''}`;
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
    page.waitForFunction((want) => window.__chorus.state().phase === want, phase, { timeout: 15000 });
  const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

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
    await shot(page, 'scene-select');
    assert.equal(await page.locator('.scene-card:not([disabled])').count(), 1, 'only the first scene is open at the start');
    await page.click('#screen-select [data-nav="title"]');

    await page.click('#btn-play');
    await page.waitForSelector('#screen-play:not([hidden])');
    assert.equal((await state(page)).sceneId, LEVELS[0].id, 'Play opens the first scene');
    await page.waitForTimeout(450);
    await shot(page, 'take-card');
    await waitPhase(page, 'play');

    const first = LEVELS[0].solution;
    for (let role = 0; role < first.length; role += 1) {
      if (role > 0) {
        await waitPhase(page, 'play');
        assert.equal((await state(page)).liveRole, role, `take ${role + 1} started`);
      }
      for (const action of first[role]) await page.keyboard.press(KEYS[action]);
    }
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

    /* ---------------- a scene with an echo on stage ---------------- */
    if (multiIndex >= 0) {
      const def = LEVELS[multiIndex];
      await page.evaluate((id) => window.__chorus.loadScene(id), def.id);
      await waitPhase(page, 'play');
      for (const action of def.solution[0]) await page.keyboard.press(KEYS[action]);
      assert.equal((await state(page)).phase, 'interlude', 'curtain falls between takes');
      await page.waitForSelector('.card-take', { timeout: 5000 });
      await page.waitForFunction(() => window.__chorus.state().liveRole === 1);
      await page.waitForTimeout(450);
      await shot(page, 'curtain-card');
      await waitPhase(page, 'play');
      const half = Math.max(1, Math.ceil(def.beats / 2));
      for (const action of def.solution[1].slice(0, half)) await page.keyboard.press(KEYS[action]);
      await page.waitForTimeout(700);
      await shot(page, 'mid-play-echo');
      // Opening night of the full solution.
      await page.evaluate((scripts) => window.__chorus.solveWith(scripts), def.solution);
      await waitPhase(page, 'opening');
      await page.waitForTimeout(900);
      await shot(page, 'opening-night');
      await page.keyboard.press('Enter');
      await waitPhase(page, 'result');
    }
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
    const target = multiIndex >= 0 ? LEVELS[multiIndex] : LEVELS[0];
    await mobile.evaluate((id) => window.__chorus.loadScene(id), target.id);
    await waitPhase(mobile, 'play');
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
    // Swipe right on the stage moves the live role; a tap waits.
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
    if (multiIndex >= 0) {
      for (const action of target.solution[0]) await mobile.keyboard.press(KEYS[action]);
      await waitPhase(mobile, 'play');
      for (const action of target.solution[1].slice(0, Math.ceil(target.beats / 2))) await mobile.keyboard.press(KEYS[action]);
    }
    await mobile.waitForTimeout(600);
    await shot(mobile, 'mobile-play');
    assert.ok(await noScroll(), 'still no horizontal scroll mid-play');
    await phone.close();

    assert.deepEqual(problems, [], 'no console errors or failed requests');
    console.log(`e2e smoke passed (${useDev ? 'dev levels' : 'src/levels.js'}); screenshots in docs/screenshots/`);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
