#!/usr/bin/env node
/**
 * Records gameplay with the game's own sound: `npm run gameplay` (or `node tools/gameplay.mjs`).
 *
 *   docs/trailer/chorus-of-one-gameplay.mp4   60 to 90 s, 1280x720, H.264 and AAC
 *
 * The game is played with real key presses in headless Chromium. The picture is the browser's
 * screencast, whose frames carry the time they were drawn. The sound is what the game sends to
 * its audio output, taken by a second connection into a MediaRecorder. Before every shot, behind
 * the black, a click that only the recorder gets, at a known moment, ties the sound of the shot
 * to its picture. The clicks are cut away; nothing is added to the sound that is kept.
 */
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import { FFMPEG, FFPROBE, KEYS, OUT, SIZE, caption, dress, freePort, loadPlaywright, megabytes, noCaption, run, seconds, startServer } from './trailer.mjs';

const MP4 = join(OUT, 'chorus-of-one-gameplay.mp4');
const LIMIT = 15 * 1024 * 1024;
/** Milliseconds between key presses when no pulse sets the time. */
const PACE = 420;
/** The sound fades over this long on either side of a cut, in seconds. */
const FADE = 0.25;
const RATE = 48000;

/** Runs in the page before the game: a second way out of its audio, into a recorder. */
function tapAudio() {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode && !globalThis.__tap) {
      const ctx = target.context;
      const out = ctx.createMediaStreamDestination();
      const recorder = new MediaRecorder(out.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 });
      const chunks = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.start(1000);
      globalThis.__tap = {
        /** A click for the recorder alone. Returns the wall time in seconds at which it would be heard. */
        async click() {
          while (!(ctx.getOutputTimestamp().performanceTime > 0)) await new Promise((done) => setTimeout(done, 5));
          const at = ctx.currentTime + 0.05;
          const buffer = ctx.createBuffer(1, 48, ctx.sampleRate);
          buffer.getChannelData(0).fill(1);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          connect.call(source, out);
          source.start(at);
          const stamp = ctx.getOutputTimestamp();
          return (performance.timeOrigin + stamp.performanceTime) / 1000 + at - stamp.contextTime;
        },
        async stop() {
          await new Promise((done) => {
            recorder.onstop = done;
            recorder.stop();
          });
          const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
          let text = '';
          for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(text);
        },
      };
      connect.call(this, out);
    }
    return connect.call(this, target, ...rest);
  };
}

async function record(workDir) {
  const givenOf = (def) => (def.given ?? []).length;
  const roles = (def) => def.solution.length;
  // By content, not by name: the last two-role scene of Act I, the busiest two-role scene of
  // Act II, and the first scene with two tapes that has to make one of them stumble.
  const duet = LEVELS.findLast((def) => def.act === 1 && roles(def) === 2);
  const busy = (def) => def.solution.join('').replaceAll('W', '').length / def.beats;
  const dance = LEVELS.filter((def) => def.act === 2 && roles(def) === 2).sort((a, b) => busy(b) - busy(a))[0];
  const tapes = LEVELS.find((def) => givenOf(def) === 2 && def.improv);
  assert.ok(duet && dance && tapes, 'src/levels.js has the three scenes of the recording');

  const { chromium } = await loadPlaywright();
  const port = await freePort();
  const server = await startServer(port);
  const browser = await chromium.launch();
  const problems = [];
  /** Every frame of the screencast: when it was drawn and where it is. */
  const frames = [];
  const writes = [];
  /** The stretches that are kept, in wall time, each with the time of its click: [name, from, to, click]. */
  const parts = [];
  try {
    const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
    });
    await page.addInitScript(tapAudio);
    const cast = await context.newCDPSession(page);
    cast.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = join(workDir, `f${String(frames.length).padStart(6, '0')}.jpg`);
      frames.push({ at: metadata.timestamp, file });
      writes.push(writeFile(file, Buffer.from(data, 'base64')));
      cast.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });

    const pause = (ms) => page.waitForTimeout(ms);
    const state = () => page.evaluate(() => window.__chorus.state());
    const waitPhase = (phase) => page.waitForFunction((want) => window.__chorus.state().phase === want, phase, { timeout: 30000 });
    const press = async (script) => {
      for (const action of script) {
        await page.keyboard.press(KEYS[action]);
        await pause(PACE);
      }
    };
    /** Presses a key each time the footlights come up. */
    const pressInTempo = async (script) => {
      for (const action of script) {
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
        await page.keyboard.press(KEYS[action]);
      }
    };
    /** A caption over the stage's valance, clear of the actors, the footlights and the count. */
    const say = async (text) => {
      await caption(page, text);
      await page.evaluate(() => {
        document.getElementById('trailer-caption').style.top = `${document.getElementById('stage-wrap').getBoundingClientRect().top + 14}px`;
      });
    };
    const nextTake = async () => {
      await page.waitForFunction(() => window.__chorus.state().cardUp);
      await noCaption(page);
      await pause(700);
      await page.keyboard.press('Enter');
      await waitPhase('play');
      // The game drops a press that comes right after the one that lifts the card.
      await pause(300);
    };
    const black = (on) => page.evaluate((dark) => document.getElementById('trailer-cut').classList.toggle('on', dark), on);
    /** One shot: set up behind black, then kept from the moment the black lifts until it is back. */
    const shot = async (name, setUp, play) => {
      await setUp();
      const click = await page.evaluate(() => window.__tap.click());
      await pause(150);
      const from = Date.now() / 1000;
      await black(false);
      await play();
      await black(true);
      await pause(350);
      parts.push([name, from, Date.now() / 1000, click]);
      await noCaption(page);
    };
    /** The game starts with tempo on; a shot asks for what it shows. */
    const tempo = async (on) => {
      const button = page.locator('#btn-tempo');
      if ((await button.getAttribute('aria-checked')) !== String(on)) await button.evaluate((el) => el.click());
      assert.equal(await button.getAttribute('aria-checked'), String(on), 'the tempo switch is where the shot wants it');
    };
    const open = (def) => async () => {
      await page.evaluate((id) => window.__chorus.loadScene(id, { fresh: true }), def.id);
      await waitPhase('intro');
    };

    await page.goto(`http://localhost:${port}/index.html?test=1`);
    await page.waitForSelector('#screen-title:not([hidden])');
    await dress(page);
    await black(true);
    await cast.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: SIZE.width, maxHeight: SIZE.height });

    await shot('title', async () => {
      // The first gesture lets sound start; the title piece begins a third of a second later.
      await page.mouse.click(5, 5);
    }, async () => {
      await pause(1300);
      await caption(page, 'You are the only actor, and the whole band.', 648);
      await pause(4300);
    });

    await shot('takes', async () => {
      await tempo(false);
      await open(duet)();
    }, async () => {
      await pause(900);
      await page.keyboard.press('Enter');
      await waitPhase('play');
      await say('Each role is an instrument, each move a note.');
      await pause(700);
      await press(duet.solution[0]);
      await nextTake();
      await say('Take two joins the take before it.');
      await pause(500);
      await press(duet.solution[1]);
      assert.equal((await state()).status, 'solved', 'the scene of Act I is solved by its stored solution');
      await waitPhase('opening');
      await say('Opening night: everybody plays.');
      await waitPhase('result');
      await noCaption(page);
      await pause(1900);
    });

    await shot('tempo', async () => {
      await tempo(true);
      await open(dance)();
    }, async () => {
      await pause(700);
      await page.keyboard.press('Enter');
      await waitPhase('play');
      await say('Play in tempo: move on the pulse.');
      await pressInTempo(dance.solution[0]);
      await nextTake();
      await say('The goal is the handoff: both roles on the pulse.');
      await pressInTempo(dance.solution[1]);
      assert.equal((await state()).status, 'solved', 'the scene of Act II is solved by its stored solution');
      await noCaption(page);
      await waitPhase('result');
      assert.equal(await page.locator('.tempo-mark.earned, .handoff-title.earned').count(), 2, 'the recording earns the mark and the handoff it shows');
      await pause(2200);
    });

    await shot('tapes', async () => {
      await tempo(false);
      await open(tapes)();
      await page.keyboard.press('Enter');
      await waitPhase('play');
    }, async () => {
      await say('These two are on tape. Get in their way.');
      await pause(900);
      for (let role = givenOf(tapes); role < roles(tapes); role += 1) {
        await press(tapes.solution[role]);
        if (role + 1 < roles(tapes)) await nextTake();
      }
      const now = await state();
      assert.equal(now.status, 'solved', 'the tape scene is solved by its stored solution');
      assert.ok(now.flubs > 0, 'a tape stumbled');
      await waitPhase('opening');
      await say('A tape that stumbles plays on live.');
      await waitPhase('result');
      await noCaption(page);
      await pause(1500);
    });

    await shot('curtain', async () => {
      for (const def of LEVELS) {
        await page.evaluate((id) => window.__chorus.loadScene(id), def.id);
        await page.evaluate((scripts) => window.__chorus.solveWith(scripts), def.solution);
        await page.evaluate(() => window.__chorus.skip());
        await waitPhase('result');
      }
      // The sound of the set-up dies away behind the black.
      await pause(2500);
    }, async () => {
      await page.click('.card-result [data-act="next"]');
      await page.waitForSelector('#screen-finale:not([hidden])');
      await pause(9000);
      const button = await page.locator('#btn-finale').boundingBox();
      await caption(page, 'Chorus of One: play free in your browser', Math.floor(button.y) - 3, Math.ceil(button.height) + 6);
      await pause(10300);
    });

    await cast.send('Page.stopScreencast');
    writeFileSync(join(workDir, 'sound.webm'), Buffer.from(await page.evaluate(() => window.__tap.stop()), 'base64'));
    await Promise.all(writes);
    assert.deepEqual(problems, [], 'the game logged no errors while it was recorded');
    return { frames, parts };
  } finally {
    await browser.close();
    server.kill();
  }
}

/** Where the click of each shot is in the sound, in seconds. */
function clicksIn(file, times) {
  const { stdout } = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 256 * 1024 * 1024 });
  const samples = new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 4));
  const find = (from, to) => {
    for (let i = Math.floor(from * RATE); i < Math.min(samples.length, to * RATE); i += 1) if (Math.abs(samples[i]) > 0.6) return i / RATE;
    throw new Error('a click that ties sound to picture was not found');
  };
  const first = find(0, 3);
  return times.map((time) => find(Math.max(0, first + time - times[0] - 0.15), first + time - times[0] + 0.15));
}

function encode(workDir, { frames, parts }) {
  const sound = join(workDir, 'sound.webm');
  const clicks = clicksIn(sound, parts.map(([, , , click]) => click));
  // The wall time at which the sound recording begins, as each shot's click has it. The first
  // one is told by an audio clock that has only just started, so the middle one is believed.
  const zeros = parts.map(([, , , click], i) => click - clicks[i]);
  const zero = [...zeros].sort((a, b) => a - b)[zeros.length >> 1];
  const spread = zeros.map((each) => Math.round((each - zero) * 1000));
  console.log(`Clock of the sound against the picture, shot by shot: ${spread.join(', ')} ms`);
  assert.ok(spread.slice(1).every((ms) => Math.abs(ms) < 20), 'the clocks of sound and picture have stayed together');

  const list = join(workDir, 'frames.txt');
  writeFileSync(list, frames.map(({ at, file }, i) => `file '${file.replaceAll('\\', '/')}'\nduration ${Math.max(0.001, (frames[i + 1]?.at ?? at + 0.04) - at).toFixed(6)}`).join('\n'));
  const cuts = parts.map(([, from, to], i) => {
    const long = to - from;
    // fps comes first: the frames of a screencast are as far apart as the page drew them.
    return `[0:v]fps=30,trim=start=${(from - frames[0].at).toFixed(3)}:end=${(to - frames[0].at).toFixed(3)},setpts=PTS-STARTPTS[v${i}];`
      + `[1:a]atrim=start=${(from - zero).toFixed(4)}:end=${(to - zero).toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:d=0.05,afade=t=out:st=${(long - FADE).toFixed(3)}:d=${FADE}[a${i}]`;
  }).join(';');
  const filter = `${cuts};${parts.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${parts.length}:v=1:a=1[v][a]`;
  const file = join(workDir, 'out.mp4');
  for (const crf of [19, 22, 25, 28]) {
    run(FFMPEG, ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', sound, '-filter_complex', filter, '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-preset', 'slow', '-threads', '4', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', String(RATE), '-movflags', '+faststart', file]);
    if (statSync(file).size < LIMIT) {
      copyFileSync(file, MP4);
      return crf;
    }
  }
  throw new Error('the mp4 would not fit under 15 MB');
}

const workDir = mkdtempSync(join(tmpdir(), 'chorus-gameplay-'));
try {
  assert.ok(FFMPEG && FFPROBE, 'ffmpeg and ffprobe are needed: install ffmpeg, or set the FFMPEG and FFPROBE environment variables');
  console.log('Recording the gameplay (about two minutes)...');
  const recording = await record(workDir);
  mkdirSync(OUT, { recursive: true });
  const crf = encode(workDir, recording);
  let at = 0;
  for (const [name, from, to] of recording.parts) {
    console.log(`  ${name.padEnd(8)} ${at.toFixed(1).padStart(5)} to ${(at += to - from).toFixed(1)}`);
  }
  const long = seconds(MP4);
  console.log(`${MP4}: ${long.toFixed(1)} s, ${megabytes(MP4)} MB (crf ${crf}), ${(recording.frames.length / (recording.frames.at(-1).at - recording.frames[0].at)).toFixed(0)} frames a second drawn`);
  assert.ok(long >= 60 && long <= 90, `the recording should run 60 to 90 seconds, not ${long.toFixed(1)}`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
