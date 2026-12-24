#!/usr/bin/env node
/**
 * Records the gameplay trailer: `npm run trailer` (or `node tools/trailer.mjs`).
 *
 * Starts its own static server on a free port, plays scenes in headless Chromium from the
 * solutions stored in src/levels.js with real key presses, and records the page with
 * Playwright's recordVideo. ffmpeg then turns the recording into
 *
 *   docs/trailer/chorus-of-one-trailer.mp4   about 30 s, 1280x720, H.264, yuv420p, silent
 *   docs/trailer/chorus-of-one.gif           a 6 to 8 s loop of the two-role scene, 640 px wide
 *
 * Scenes are picked by what they contain, never by name, so the trailer follows src/levels.js
 * as it changes. The captions and the black "cut" between shots are elements this script adds
 * to the page; they are not part of the game. Nothing is installed: Playwright is loaded the
 * way tests/e2e/smoke.mjs loads it. ffmpeg and ffprobe are looked up on PATH (or taken from
 * the FFMPEG and FFPROBE environment variables), and the encode is skipped with a message
 * when they are missing.
 */
import { spawn, spawnSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const OUT = join(ROOT, 'docs', 'trailer');
const MP4 = join(OUT, 'chorus-of-one-trailer.mp4');
const GIF = join(OUT, 'chorus-of-one.gif');
export const SIZE = { width: 1280, height: 720 };
export const KEYS = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight', W: 'Space' };
/**
 * Finds a program: the path in the environment variable when one is set (FFMPEG, FFPROBE),
 * otherwise the first match on PATH, with the Windows extensions tried too. Null when it is
 * not there.
 */
function findTool(name, override) {
  if (override) return existsSync(override) ? override : null;
  const extensions = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(delimiter)) {
    if (!dir) continue;
    for (const extension of ['', ...extensions]) {
      const candidate = join(dir, name + extension);
      try {
        if (statSync(candidate).isFile()) return candidate;
      } catch {
        /* not here */
      }
    }
  }
  return null;
}
export const FFMPEG = findTool('ffmpeg', process.env.FFMPEG);
export const FFPROBE = findTool('ffprobe', process.env.FFPROBE);
const MP4_LIMIT = 6 * 1024 * 1024;
const GIF_LIMIT = 3 * 1024 * 1024;
/** Milliseconds between key presses: slow enough to follow, quick enough for 30 seconds. */
const PACE = 430;

export async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(join(globalRoot, 'noop.js'))('playwright');
  }
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

export function startServer(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, 'tools', 'serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
    child.once('error', reject);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('http://')) resolve(child);
    });
    setTimeout(() => reject(new Error('server did not start')), 8000);
  });
}

export function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${command} failed:\n${(result.stderr || '').split('\n').slice(-12).join('\n')}`);
  return result.stdout;
}

export const seconds = (file) => Number(run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());
export const megabytes = (file) => (statSync(file).size / 1024 / 1024).toFixed(2);

/** Adds the trailer's own overlay elements to the page (again after any reload). */
export const dress = (page) => page.evaluate(() => {
  if (document.getElementById('trailer-caption')) return;
  const style = document.createElement('style');
  style.textContent = `
    #trailer-caption { position: fixed; left: 50%; z-index: 2147483646; transform: translateX(-50%);
      max-width: 1100px; padding: 9px 26px 10px; border-radius: 10px; border: 1px solid #d9b25c;
      background: rgba(14, 8, 12, 0.96); color: #fff3d6; font: 600 27px/1.25 Georgia, 'Times New Roman', serif;
      letter-spacing: 0.01em; white-space: nowrap; text-align: center; pointer-events: none;
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.6); opacity: 0; transition: opacity 220ms ease; }
    #trailer-caption.on { opacity: 1; }
    #trailer-cut { position: fixed; inset: 0; z-index: 2147483647; background: #000; pointer-events: none;
      opacity: 0; transition: opacity 180ms linear; }
    #trailer-cut.on { opacity: 1; }`;
  document.head.append(style);
  for (const id of ['trailer-caption', 'trailer-cut']) {
    const el = document.createElement('div');
    el.id = id;
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
  }
});

/**
 * Shows a caption. `top` is its distance from the top of the window in pixels. Without
 * one the caption sits on the play screen's stage, over the footlights and clear of the
 * actors, centred on the stage (which has the script rows beside it at this window size).
 */
export const caption = (page, text, top = null, minHeight = 0) => page.evaluate(([words, y, least]) => {
  const el = document.getElementById('trailer-caption');
  el.textContent = words;
  const stage = document.getElementById('stage-wrap').getBoundingClientRect();
  const onStage = y === null && stage.width > 0;
  el.style.left = onStage ? `${stage.left + stage.width / 2}px` : '50%';
  el.style.fontSize = onStage ? `${Math.min(27, stage.width / 26)}px` : '';
  el.style.top = `${onStage ? stage.bottom - 62 : y ?? 648}px`;
  el.style.boxSizing = 'border-box';
  el.style.minHeight = `${least}px`;
  el.style.lineHeight = least ? `${least - 22}px` : '';
  el.classList.add('on');
}, [text, top, minHeight]);
export const noCaption = (page) => page.evaluate(() => document.getElementById('trailer-caption').classList.remove('on'));

/** Records the whole trailer in one page and returns the webm with the times of its parts. */
async function record(workDir) {
  const { LEVELS } = await import('../src/levels.js');
  const givenOf = (def) => (Array.isArray(def.given) ? def.given.length : 0);
  const has = (def, chars) => [...chars].every((ch) => def.map.some((row) => row.includes(ch)));
  const roles = (def) => def.solution.length;
  const last = LEVELS[LEVELS.length - 1];
  // The same choices as tests/e2e/smoke.mjs: by content, not by name.
  const duet = LEVELS.find((def) => roles(def) === 2 && givenOf(def) === 0 && has(def, 'Aa'));
  assert.ok(duet, 'src/levels.js has a two-role scene with a door');
  const props = LEVELS.filter((def) => givenOf(def) === 0 && has(def, 'oA')).sort((x, y) => roles(y) - roles(x))[0];
  assert.ok(props, 'src/levels.js has a scene with a crate and a door');
  const tapes = LEVELS.find((def) => givenOf(def) > 0);
  assert.ok(tapes, 'src/levels.js has a scene with tapes');

  const { chromium } = await loadPlaywright();
  const port = await freePort();
  const server = await startServer(port);
  const browser = await chromium.launch();
  const problems = [];
  const marks = {};
  /** Stretches of the recording spent setting a shot up behind the black cut: left out of the mp4. */
  const hidden = [];
  let video;
  try {
    const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, recordVideo: { dir: workDir, size: SIZE } });
    const page = await context.newPage();
    // The recording starts with the page, so every mark is measured from here.
    const t0 = Date.now();
    const mark = (name) => {
      marks[name] = (Date.now() - t0) / 1000;
    };
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
    });

    const state = () => page.evaluate(() => window.__chorus.state());
    const waitPhase = (phase) => page.waitForFunction((want) => window.__chorus.state().phase === want, phase, { timeout: 30000 });
    const pause = (ms) => page.waitForTimeout(ms);
    const press = async (script, pace = PACE) => {
      for (const action of script) {
        await page.keyboard.press(KEYS[action]);
        await pause(pace);
      }
    };
    /**
     * Cuts to black, sets the next shot up behind it, and cuts back. The set-up time is noted
     * in `hidden`, with black to spare on both sides, so the encode can drop it.
     */
    const cut = async (setUp) => {
      await page.evaluate(() => document.getElementById('trailer-cut').classList.add('on'));
      await pause(300);
      const from = (Date.now() - t0) / 1000;
      await noCaption(page);
      await setUp();
      hidden.push([from, (Date.now() - t0) / 1000]);
      await pause(200);
      await page.evaluate(() => document.getElementById('trailer-cut').classList.remove('on'));
      await pause(200);
    };

    /* ---------------- shot 1: the title, with its attract replay ---------------- */
    await page.goto(`http://localhost:${port}/index.html?test=1`);
    await page.waitForSelector('#screen-title:not([hidden])');
    await dress(page);
    await page.waitForFunction(() => window.__chorus.attract().beat >= 1, null, { timeout: 15000 });
    mark('start');
    await pause(300);
    await caption(page, 'You are the only actor.', 648);
    await pause(1800);

    /* ---------------- shot 2: two roles and a door, start to finish ---------------- */
    await cut(async () => {
      // The moves come at the film's pace, not on the pulse, so tempo would call every handoff missed.
      await page.locator('#btn-tempo[aria-checked="true"]').evaluate((el) => el.click());
      await page.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), duet.id);
      await waitPhase('intro');
    });
    mark('duet');
    await pause(750);
    await page.keyboard.press('Enter');
    await waitPhase('play');
    await caption(page, 'Play one role per take.');
    await pause(350);
    await press(duet.solution[0]);
    await page.waitForSelector('.card-take');
    await noCaption(page);
    await pause(1100);
    await page.keyboard.press('Enter');
    await waitPhase('play');
    mark('take2');
    await caption(page, 'Every earlier take replays beside you.');
    await pause(500);
    await press(duet.solution[1]);
    assert.equal((await state()).status, 'solved', 'the two-role scene is solved by its stored solution');
    await waitPhase('opening');
    await caption(page, 'Then it all plays on opening night.');
    await waitPhase('result');
    await noCaption(page);
    await pause(1000);
    mark('duetEnd');

    /* ---------------- shot 3: a crate and a door, from the middle of the last take ---------------- */
    const lastRole = roles(props) - 1;
    const lastScript = props.solution[lastRole];
    // Start where the last role first moves, with the earlier takes already recorded.
    const skip = Math.max(0, lastScript.search(/[^W]/));
    await cut(async () => {
      await page.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), props.id);
      await page.evaluate((scripts) => window.__chorus.solveWith(scripts), [...props.solution.slice(0, lastRole), lastScript.slice(0, skip)]);
      await waitPhase('play');
    });
    mark('props');
    await caption(page, 'A crate holds a plate down for you.');
    await pause(600);
    await press(lastScript.slice(skip), 400);
    assert.equal((await state()).status, 'solved', 'the crate-and-door scene is solved by its stored solution');
    await pause(700);

    /* ---------------- shot 4: tapes ---------------- */
    const taped = givenOf(tapes);
    await cut(async () => {
      await page.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), tapes.id);
      await waitPhase('intro');
      await page.keyboard.press('Enter');
      await waitPhase('play');
      if (!(await state()).showPaths) await page.keyboard.press('g');
    });
    mark('tapes');
    await caption(page, "Their tapes can't be re-recorded. Get in their way.");
    await pause(1100);
    for (let role = taped; role < roles(tapes); role += 1) {
      await press(tapes.solution[role], 450);
      if (role + 1 < roles(tapes)) {
        await page.waitForSelector('.card-take');
        await pause(500);
        await page.keyboard.press('Enter');
        await waitPhase('play');
        await pause(450);
      }
    }
    const taped$ = await state();
    assert.equal(taped$.status, 'solved', 'the tape scene is solved by its stored solution');
    assert.ok(taped$.flubs > 0, 'a tape stumbled');
    await waitPhase('opening');
    await pause(500);
    await page.keyboard.press('Enter');
    await waitPhase('result');
    await noCaption(page);
    await pause(800);

    /* ---------------- shot 5: the curtain call ---------------- */
    await cut(async () => {
      for (const def of LEVELS) {
        await page.evaluate((id) => window.__chorus.loadScene(id), def.id);
        await page.evaluate((scripts) => window.__chorus.solveWith(scripts), def.solution);
        await page.evaluate(() => window.__chorus.skip());
        await waitPhase('result');
      }
      assert.equal((await state()).sceneId, last.id);
      await page.click('.card-result [data-act="next"]');
      await page.waitForSelector('#screen-finale:not([hidden])');
      // Join the curtain call as the cast reaches the bow line: the bows are the picture.
      await pause(1100);
      // The closing caption sits exactly over the finale's Skip button, which a trailer has no use for.
      const button = await page.locator('#btn-finale').boundingBox();
      await caption(page, 'Chorus of One: play free in your browser', Math.floor(button.y) - 3, Math.ceil(button.height) + 6);
    });
    mark('finale');
    await pause(2700);
    mark('end');

    video = page.video();
    await context.close();
  } finally {
    await browser.close();
    server.kill();
  }
  assert.deepEqual(problems, [], 'the game logged no errors while the trailer was recorded');
  return { webm: await video.path(), marks, hidden };
}

/** The stretches of the recording that make up the trailer: everything but the set-up. */
function keptParts(marks, hidden) {
  const edges = [marks.start, ...hidden.flat(), marks.end];
  const parts = [];
  for (let i = 0; i < edges.length; i += 2) parts.push([edges[i], edges[i + 1]]);
  return parts;
}

/** Where a moment of the recording falls in the trailer, in seconds. */
function trailerTime(at, marks, hidden) {
  return keptParts(marks, hidden).reduce((sum, [from, to]) => sum + Math.max(0, Math.min(at, to) - from), 0);
}

function encodeMp4(webm, marks, hidden) {
  const parts = keptParts(marks, hidden);
  const filter = parts.map(([from, to], i) => `[0:v]trim=start=${from.toFixed(3)}:end=${to.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`).join(';')
    + `;${parts.map((_, i) => `[v${i}]`).join('')}concat=n=${parts.length}:v=1:a=0,fps=30[out]`;
  for (const crf of [20, 23, 26, 29, 32]) {
    run(FFMPEG, ['-y', '-v', 'error', '-i', webm, '-filter_complex', filter, '-map', '[out]', '-an',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', MP4]);
    if (statSync(MP4).size < MP4_LIMIT) return crf;
  }
  throw new Error('the mp4 would not fit under 6 MB');
}

function encodeGif(webm, marks) {
  // The loop: take 2 beside the replay of take 1, the curtain, opening night and the solved card.
  const length = Math.min(8, Math.max(6, marks.duetEnd - marks.take2));
  const from = Math.max(marks.duet, marks.duetEnd - length);
  for (const [fps, colours] of [[12, 128], [10, 96], [8, 64], [6, 48]]) {
    const filter = `fps=${fps},scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colours}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
    run(FFMPEG, ['-y', '-v', 'error', '-ss', from.toFixed(3), '-t', length.toFixed(3), '-i', webm, '-filter_complex', filter, '-loop', '0', GIF]);
    if (statSync(GIF).size < GIF_LIMIT) return { fps, colours };
  }
  throw new Error('the gif would not fit under 3 MB');
}

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'chorus-trailer-'));
  try {
    console.log('Recording the trailer (about 40 seconds)...');
    const { webm, marks, hidden } = await record(workDir);
    const shots = ['start', 'duet', 'props', 'tapes', 'finale', 'end'];
    console.log('Shots, in seconds from the start of the trailer:');
    const at = (name) => trailerTime(marks[name], marks, hidden).toFixed(1);
    shots.slice(0, -1).forEach((name, i) => console.log(`  ${name.padEnd(7)} ${at(name).padStart(5)} to ${at(shots[i + 1])}`));
    if (!FFMPEG || !FFPROBE) {
      console.log('ffmpeg and ffprobe were not found on PATH, so no mp4 or gif was written. Install ffmpeg, or set the FFMPEG and FFPROBE environment variables to the two programs, and run this again.');
      return;
    }
    mkdirSync(OUT, { recursive: true });
    const crf = encodeMp4(webm, marks, hidden);
    const gif = encodeGif(webm, marks);
    const long = seconds(MP4);
    console.log(`${MP4}: ${long.toFixed(1)} s, ${megabytes(MP4)} MB (crf ${crf})`);
    console.log(`${GIF}: ${seconds(GIF).toFixed(1)} s, ${megabytes(GIF)} MB (${gif.fps} fps, ${gif.colours} colours)`);
    assert.ok(long >= 28 && long <= 35, `the trailer should run 28 to 35 seconds, not ${long.toFixed(1)}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

// tools/gameplay.mjs borrows the helpers above.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
