#!/usr/bin/env node
/**
 * Renders the game's sound to WAV files, so that it can be measured without being heard:
 *
 *   node tools/sound.mjs <folder> [scene id, "title", "curtain" or "effects" ...]
 *
 * The real modules run in headless Chromium: a scene is played from its stored solution by
 * the real phase machine (flow.js), one press every `GAP` ms, on a clock that is tied to an
 * OfflineAudioContext. So a file holds what a player would hear, from the first card to the
 * result card. Beside each WAV stands a JSON file with every note, for checking the harmony.
 * "a1s1+tempo" plays the scene in tempo, a little unevenly; "a1s1~horn" is one instrument alone
 * and "a1s1~effects" the effects without the music. "a1s2+tempo+idle" stops for 20 seconds
 * after the second beat, as a player who thinks; "~pulse" is the pulse alone and "~notes" the
 * notes without it, so that one can be measured against the other.
 *
 * Peak and loudness are measured with ffmpeg when it is on PATH. A passage in tempo is also
 * measured here: the peak while the takes are played, and with "+idle" the longest silence
 * (under -60 dBFS) in the 20 seconds, which must stay under one beat.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './qa/pw.mjs';

const RATE = 48000;
const PORT = 8793;
const EFFECTS = ['step', 'echoStep', 'wait', 'bump', 'flub', 'push', 'plate', 'doorOpen', 'doorClose', 'curtain', 'clapper', 'undo', 'ui', 'stuck', 'mark', 'ribbon', 'applause', 'fanfare', 'overture'];

/** Runs in the page: renders one passage and returns its samples (base64) and its notes. */
async function render({ name, rate, seconds }) {
  const GAP = 430;
  const IDLE = 20000;
  const queue = [];
  let now = 0;
  const later = (fn, ms) => {
    const entry = { at: now + Math.max(0, ms || 0), fn };
    queue.push(entry);
    return entry;
  };
  const cancel = (entry) => {
    const i = queue.indexOf(entry);
    if (i >= 0) queue.splice(i, 1);
  };
  const real = { AudioContext, setTimeout, clearTimeout, now: performance.now };
  let ctx;
  globalThis.AudioContext = class extends OfflineAudioContext {
    constructor() {
      super(2, rate * seconds, rate);
      ctx = this;
    }
    get state() {
      return 'running';
    }
  };
  const { createAudio } = await import('/src/ui/audio.js');
  const audio = createAudio({ allowed: () => true });
  audio.unlock();
  globalThis.setTimeout = later;
  globalThis.clearTimeout = cancel;
  performance.now = () => now;
  const log = [];
  const [scene, solo] = name.split('~');
  const [id, tempo, idle] = scene.split('+');
  const info = {};
  if (solo) audio.setOn(solo === 'effects' ? 'music' : 'effects', false);
  if (id === 'title' || id === 'curtain') {
    later(() => audio.piece(id), 50);
  } else if (id.startsWith('fx-')) {
    later(() => audio.play(id.slice(3), { role: 0 }), 50);
  } else {
    const { LEVELS } = await import('/src/levels.js');
    const { parseLevel } = await import('/src/core/level.js');
    const { PlayFlow } = await import('/src/ui/flow.js');
    const { createPulse } = await import('/src/ui/tempo.js');
    const { pulseOf } = await import('/src/ui/score.js');
    const level = parseLevel(LEVELS.find((def) => def.id === id));
    const period = pulseOf(level.act);
    const pulse = createPulse();
    let press = 0;
    audio.setAct(level.act);
    const nothing = () => {};
    const host = {
      sync: nothing, card: nothing, toast: nothing, untoast: nothing, announce: nothing, snap: nothing, move: nothing,
      curtain: nothing, celebrate: nothing, solved: nothing, progress: nothing, help: nothing, exit: nothing,
      sound: (sound, options) => {
        log.push({ t: now / 1000, sound });
        audio.play(sound, options);
      },
      music: (notes, replay, chord) => {
        log.push({ t: now / 1000, notes, replay: Boolean(replay) });
        if (!replay) info.played = now / 1000;
        audio.notes(solo && solo !== 'notes' ? notes.filter((note) => note.part === solo) : notes, replay, chord);
      },
      hush: () => audio.hush(),
      judge: () => (tempo ? pulse.press(press) : null),
    };
    const flow = new PlayFlow({ level, host, clock: { now: () => now, set: later, clear: cancel }, pulse: () => (tempo ? period : null) });
    later(() => flow.start(), 50);
    let beat = 0;
    const tick = () => {
      if (!pulse.running || flow.phase !== 'play') return;
      const due = pulse.next(now);
      // The same call as play.js makes: how loud and how heavy a tick is, the pulse says.
      if (solo !== 'notes' && pulse.level(due) > 0) audio.tick(due, pulse.level(due), pulse.strong(due));
      later(tick, due - now + 5);
    };
    const play = () => {
      if (flow.phase === 'intro' || flow.phase === 'interlude') {
        flow.command('continue');
        if (flow.phase === 'play') {
          if (tempo) {
            info.period = period / 1000;
            info.began ??= now / 1000;
            pulse.start(now, period);
            tick();
            later(play, period);
          } else later(play, 700);
          return;
        }
        later(play, 400);
      } else if (flow.phase === 'play') {
        press = now;
        const { liveRole } = flow.session;
        flow.command(level.solution[liveRole][flow.session.beat]);
        beat += 1;
        // A steady player with an uneven hand.
        if (tempo && idle && beat === 2) {
          // A player who thinks, and comes back on a tick.
          info.idle = [now / 1000 + 1, (now + IDLE) / 1000];
          later(play, pulse.next(now + IDLE) - now);
        } else if (tempo) later(play, pulse.next(now + period / 2) - now + ((beat * 7) % 5 - 2) * 25);
        else later(play, flow.phase === 'play' ? GAP : 1300);
      }
    };
    later(play, 1300);
  }
  await new Promise((resolve, reject) => {
    const run = () => {
      try {
        now = ctx.currentTime * 1000;
        for (let due; (due = queue.filter((e) => e.at <= now + 1.4).sort((a, b) => a.at - b.at)[0]);) {
          cancel(due);
          due.fn();
        }
        arm();
      } catch (error) {
        reject(error);
      }
    };
    const arm = () => {
      if (!queue.length) return;
      const at = Math.max(Math.min(...queue.map((e) => e.at)) / 1000, ctx.currentTime + 129 / rate);
      if (at >= seconds - 0.01) return;
      ctx.suspend(at).then(() => {
        run();
        OfflineAudioContext.prototype.resume.call(ctx);
      }, reject);
    };
    arm();
    ctx.startRendering().then((buffer) => {
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      const both = new Float32Array(left.length * 2);
      for (let i = 0; i < left.length; i += 1) {
        both[2 * i] = left[i];
        both[2 * i + 1] = right[i];
      }
      resolve(both);
    }, reject);
  }).then((both) => {
    globalThis.__samples = both;
  });
  Object.assign(globalThis, { AudioContext: real.AudioContext, setTimeout: real.setTimeout, clearTimeout: real.clearTimeout });
  delete performance.now;
  let text = '';
  const bytes = new Uint8Array(globalThis.__samples.buffer);
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { samples: btoa(text), log, info };
}

/** A 32-bit float stereo WAV. */
function wav(samples) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 8, 28);
  head.writeUInt16LE(8, 32);
  head.writeUInt16LE(32, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

function loudness(file) {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  if (run.status !== 0) return '';
  const summary = run.stderr.slice(run.stderr.lastIndexOf('Summary:'));
  return `${/I:\s+(\S+) LUFS/.exec(summary)?.[1]} LUFS, true peak ${/Peak:\s+(\S+) dBFS/.exec(summary)?.[1]} dBFS`;
}

const db = (value) => (value > 0 ? (20 * Math.log10(value)).toFixed(1) : '-inf');

/** The highest sample between two times, in seconds, of interleaved stereo. */
function peakOf(samples, from, to) {
  let peak = 0;
  for (let i = Math.floor(from * RATE) * 2; i < Math.min(samples.length, Math.floor(to * RATE) * 2); i += 1) peak = Math.max(peak, Math.abs(samples[i]));
  return peak;
}

/** The mean level (RMS) between two times. */
function rmsOf(samples, from, to) {
  const [a, b] = [Math.floor(from * RATE) * 2, Math.min(samples.length, Math.floor(to * RATE) * 2)];
  let sum = 0;
  for (let i = a; i < b; i += 1) sum += samples[i] ** 2;
  return Math.sqrt(sum / Math.max(1, b - a));
}

/** The longest stretch between two times in which no 10 ms goes over -60 dBFS, in seconds. */
function silenceOf(samples, from, to) {
  const step = 0.01;
  let longest = 0;
  let run = 0;
  for (let t = from; t + step <= to; t += step) {
    run = peakOf(samples, t, t + step) < 0.001 ? run + step : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** What a passage in tempo measures: see the head of this file. */
function tempoReport(samples, info) {
  const parts = [`while playing: peak ${db(peakOf(samples, info.began, info.played + 1))} dBFS, mean ${db(rmsOf(samples, info.began, info.idle?.[0] ?? info.played + 1))} dBFS up to the pause or the last beat`];
  if (info.idle) {
    const [from, to] = info.idle;
    parts.push(`idle ${(to - from).toFixed(0)} s: peak ${db(peakOf(samples, from, to))} dBFS, longest silence ${Math.round(silenceOf(samples, from, to) * 1000)} ms of a beat of ${Math.round(info.period * 1000)} ms`);
  }
  return parts.join('; ');
}

async function main() {
  const [out, ...wanted] = process.argv.slice(2);
  if (!out) throw new Error('usage: node tools/sound.mjs <folder> [scene id | title | curtain | effects ...]');
  mkdirSync(out, { recursive: true });
  const names = (wanted.length ? wanted : ['title', 'curtain', 'effects', 'a1s1', 'a1s2', 'a2s6', 'a3s4', 'a3s10'])
    .flatMap((name) => (name === 'effects' ? EFFECTS.map((effect) => `fx-${effect}`) : [name]));
  const { chromium } = await loadPlaywright();
  const server = spawn(process.execPath, [fileURLToPath(new URL('serve.mjs', import.meta.url)), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => server.stdout.once('data', resolve));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(error));
    for (const name of names) {
      await page.goto(`http://localhost:${PORT}/index.html`);
      const seconds = name.startsWith('fx-') ? (name === 'fx-applause' ? 4.5 : 2) : name === 'title' ? 27 : name === 'curtain' ? 23 : name.includes('+idle') ? 85 : name.includes('+tempo') ? 60 : 48;
      const { samples, log, info } = await page.evaluate(render, { name, rate: RATE, seconds });
      const file = join(out, `${name}.wav`);
      const bytes = Buffer.from(samples, 'base64');
      writeFileSync(file, wav(bytes));
      writeFileSync(join(out, `${name}.json`), JSON.stringify(log));
      console.log(name.padEnd(14), loudness(file));
      if (info.began !== undefined) console.log(''.padEnd(14), tempoReport(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), info));
    }
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
