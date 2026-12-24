/**
 * The canvas, audio and input modules need a browser, but they are plain modules: these
 * tests load them against stand-ins (a canvas context that accepts every call, a fake
 * AudioContext, fake events) and check that every scene can be drawn in every mode without
 * throwing. What the pixels look like is checked by eye from the browser test's screenshots.
 */
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { replayFrames } from '../src/core/session.js';
import { LEVELS } from '../src/levels.js';
import { StageAnimator } from '../src/ui/anim.js';
import { Attract, attractMoment } from '../src/ui/attract.js';
import { createAudio, gestureAllowsAudio } from '../src/ui/audio.js';
import { soloTapeRun, tapePaths, tapeRoutes } from '../src/ui/flow.js';
import { finaleLength, finaleMoment } from '../src/ui/model.js';
import { attachKeyboard, attachStagePointer } from '../src/ui/input.js';
import { ICONS, rosette } from '../src/ui/icons.js';
import {
  FinaleRenderer, MAX_TILE, StageRenderer, TitleRenderer, backingScale, drawActor, drawAvatar, drawSymbol, drawTapeBadge, drawThumbnail, fitTiles,
} from '../src/ui/render.js';
import { DOOR_STYLES, ROLE_STYLES, roleStyle } from '../src/ui/theme.js';

/** A 2D context that accepts any call and remembers how many it got. */
function stubContext() {
  const gradient = { addColorStop() {} };
  const target = { globalAlpha: 1, lineWidth: 1, calls: 0 };
  return new Proxy(target, {
    get(obj, key) {
      if (key in obj) return obj[key];
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      return () => {
        obj.calls += 1;
      };
    },
    set(obj, key, value) {
      obj[key] = value;
      return true;
    },
  });
}

function stubCanvas(width = 900, height = 560) {
  const ctx = stubContext();
  return { clientWidth: width, clientHeight: height, width: 0, height: 0, style: {}, getContext: () => ctx, ctx };
}

before(() => {
  globalThis.document = { createElement: () => stubCanvas() };
});

const levels = LEVELS.map((def) => parseLevel(def));

describe('stage renderer', () => {
  test('backingScale caps the backing store by pixel count', () => {
    assert.equal(backingScale(360, 300, 3), 3);
    assert.equal(backingScale(1280, 800, 1), 1);
    const capped = backingScale(1148, 513, 3);
    assert.ok(capped < 3 && 1148 * 513 * capped * capped <= 2.5e6 + 1);
    assert.equal(backingScale(4000, 3000, 2), 1, 'never below one device pixel per CSS pixel');
    assert.ok(backingScale(2560, 1440, 1, 0.5) < 1, 'unless a lower floor is allowed (the title backdrop)');
    assert.equal(backingScale(8000, 6000, 1, 0.5), 0.5);
  });

  test('R03: all-wall edges tuck out of the box, so the tiles in use are larger; an edge with an entrance does not', () => {
    const walled = parseLevel({ id: 'w', beats: 4, map: ['#####', '#1.x#', '#####'] });
    const plain = fitTiles(walled, 500, 300, 0);
    assert.deepEqual(plain, { T: 100, w: 5, h: 3, left: 0, top: 0 });
    const tucked = fitTiles(walled, 500, 300);
    assert.ok(tucked.T > plain.T);
    assert.ok(tucked.T * tucked.w <= 500 && tucked.T * tucked.h <= 300, 'what must be seen still fits');
    assert.ok(tucked.left > 0 && tucked.left <= 0.6 && tucked.top > 0 && tucked.top <= 0.6, 'never much more than half a wall tile is hidden');
    assert.equal(fitTiles(walled, 5000, 3000).T, MAX_TILE);
    assert.equal(fitTiles(walled, 10, 10).T, 12);
    // An entrance in the top row keeps that row whole.
    const open = parseLevel({ id: 'o', beats: 4, map: ['##1##', '##.##', '##x##', '#####'] });
    const fit = fitTiles(open, 400, 400);
    assert.equal(fit.top, 0);
    assert.ok(fit.h < 4 && fit.h > 3, 'only the bottom row is tucked');
    for (const level of levels) {
      for (const [w, h] of [[300, 400], [650, 620], [960, 300]]) {
        const before = fitTiles(level, w, h, 0);
        const after = fitTiles(level, w, h);
        assert.ok(after.T >= before.T, `${level.id} is never drawn smaller`);
        // Every tile that is not bare wall stays inside the box.
        const x0 = (w - after.T * after.w) / 2 - after.T * after.left;
        const y0 = (h - after.T * after.h) / 2 - after.T * after.top;
        level.tiles.forEach((row, y) => row.forEach((tile, x) => {
          if (tile === '#') return;
          assert.ok(x0 + x * after.T >= -0.5 && x0 + (x + 1) * after.T <= w + 0.5 && y0 + y * after.T >= -0.5 && y0 + (y + 1) * after.T <= h + 0.5, `${level.id} tile ${x},${y} in a ${w}x${h} box`);
        }));
      }
    }
    const renderer = new StageRenderer(stubCanvas(374, 539));
    renderer.resize();
    const wide = levels.reduce((a, b) => (b.width > a.width ? b : a));
    renderer.setLevel(wide);
    assert.ok(renderer.T >= 28, `the widest map has tiles of ${renderer.T}px on a 390 px phone`);
  });

  test('every scene draws along its stored solution, in play, preview and opening modes', () => {
    for (const level of levels) {
      const canvas = stubCanvas();
      const renderer = new StageRenderer(canvas);
      renderer.draw({});
      assert.equal(canvas.ctx.calls, 0, 'nothing is drawn before the first resize');
      assert.equal(renderer.resize(), true);
      assert.equal(renderer.resize(), false);
      renderer.setLevel(level);
      const animator = new StageAnimator();
      const replay = replayFrames(level, level.solution);
      const paths = tapePaths(level);
      animator.snap(level, replay.states[0], 0);
      let now = 0;
      for (let beat = 0; beat < level.beats; beat += 1) {
        animator.transition(level, replay.states[beat + 1], replay.events[beat], now, 140);
        for (const [mode, liveRole, reduced] of [['play', level.roles - 1, false], ['opening', -1, false], ['play', level.roles - 1, true]]) {
          renderer.draw({
            sample: animator.sample(now + 60), state: animator.state, liveRole, taped: level.given.length, mode,
            paths, curtain: beat / level.beats, time: now + 60, reduced, applause: 0.5,
          });
        }
        now += 300;
      }
      const solo = soloTapeRun(level);
      if (solo) {
        animator.snap(level, solo.states[solo.states.length - 1], now);
        renderer.draw({ sample: animator.sample(now), state: animator.state, liveRole: -1, taped: level.given.length, mode: 'preview', paths, curtain: 1, time: now, reduced: false });
      }
      assert.ok(canvas.ctx.calls > 500, `${level.id} was drawn`);
    }
  });

  test('wing markers, confetti, flub pops and a closed curtain draw too', () => {
    const level = levels.reduce((best, l) => (l.roles > best.roles ? l : best));
    const canvas = stubCanvas(360, 300);
    const renderer = new StageRenderer(canvas);
    renderer.resize();
    renderer.setLevel(level);
    const animator = new StageAnimator();
    const replay = replayFrames(level, level.solution);
    animator.snap(level, replay.states[0], 0);
    const flubBeat = replay.events.findIndex((events) => events.some((e) => e.type === 'flub'));
    const beat = flubBeat < 0 ? 0 : flubBeat;
    animator.snap(level, replay.states[beat], 0);
    animator.transition(level, replay.states[beat + 1], replay.events[beat], 0, 140);
    renderer.burst(0);
    const before = canvas.ctx.calls;
    renderer.draw({ sample: animator.sample(100), state: animator.state, liveRole: 0, taped: 0, mode: 'play', paths: [], curtain: 0, time: 100, reduced: false });
    renderer.draw({ sample: animator.sample(100), state: animator.state, liveRole: 0, taped: 0, mode: 'play', paths: [], curtain: 0.5, time: 100, reduced: true });
    assert.ok(canvas.ctx.calls > before);
    renderer.draw({ sample: animator.sample(60000), state: animator.state, liveRole: -1, mode: 'opening', curtain: 1, time: 60000, reduced: false });
    assert.equal(renderer.confetti.length, 0, 'confetti that has fallen is forgotten');
    renderer.burst(0);
    renderer.clearConfetti();
    assert.equal(renderer.confetti.length, 0);
    canvas.clientWidth = 700;
    assert.equal(renderer.resize(), true, 'a new size rebuilds the layers');
  });

  test('wing markers stand for the roles that are not on stage, and only for those', () => {
    const level = levels.reduce((best, l) => (l.roles > best.roles ? l : best));
    const renderer = new StageRenderer(stubCanvas(900, 560));
    renderer.resize();
    renderer.setLevel(level);
    const marked = [];
    const draw = renderer.drawWingMarker.bind(renderer);
    renderer.drawWingMarker = (ctx, x, y, role) => {
      marked.push(role);
      draw(ctx, x, y, role);
    };
    const animator = new StageAnimator();
    const view = (state, liveRole) => {
      animator.snap(level, state, 0);
      marked.length = 0;
      renderer.draw({ sample: animator.sample(0), state: animator.state, liveRole, taped: 0, mode: 'play', paths: [], curtain: 1, time: 0, reduced: true });
      return [...marked];
    };
    const full = replayFrames(level, level.solution).states[0];
    const firstOnly = { ...full, actors: full.actors.slice(0, 1) };
    assert.deepEqual(view(firstOnly, 0), Array.from({ length: level.roles - 1 }, (_, i) => i + 1), 'every later role waits in the wings');
    // W01: an earlier role is being re-recorded and the later ones are on stage beside it.
    assert.deepEqual(view(full, 0), []);
    const allButLast = { ...full, actors: full.actors.slice(0, level.roles - 1) };
    assert.deepEqual(view(allButLast, 0), [level.roles - 1], 'only the role without a take is marked');
  });

  test('characters, badges, symbols, portraits and thumbnails', () => {
    const ctx = stubContext();
    ROLE_STYLES.forEach((style, role) => {
      drawActor(ctx, 50, 50, 40, role);
      drawActor(ctx, 50, 50, 40, role, { ghost: true, facing: 'L', wobble: 0.2, squash: 0.05, hop: 3, time: 500 });
      drawActor(ctx, 50, 50, 40, role, { ghost: true, reduced: true, facing: '?' });
      assert.equal(roleStyle(role), style);
    });
    assert.equal(roleStyle(99), ROLE_STYLES[ROLE_STYLES.length - 1]);
    drawTapeBadge(ctx, 10, 10, 6, 100, false);
    drawTapeBadge(ctx, 10, 10, 6);
    for (const { symbol } of Object.values(DOOR_STYLES)) drawSymbol(ctx, symbol, 10, 10, 5);
    assert.ok(ctx.calls > 100);
    const portrait = stubCanvas();
    drawAvatar(portrait, 2);
    assert.equal(portrait.style.width, '30px');
    for (const level of levels) {
      const thumb = stubCanvas();
      drawThumbnail(thumb, level);
      assert.ok(thumb.ctx.calls > 10, level.id);
    }
  });

  test('the title backdrop draws, moving or still', () => {
    const canvas = stubCanvas(1280, 800);
    const title = new TitleRenderer(canvas);
    assert.equal(title.resize(), true);
    assert.equal(title.resize(), false);
    new TitleRenderer(stubCanvas()).draw(0, false); // nothing to draw before the first resize
    const built = title.layer.getContext('2d').calls;
    assert.ok(built > 100, 'the curtain, frame and footlights are drawn once, to a layer');
    const before = canvas.ctx.calls;
    title.draw(1000, false);
    title.draw(1000, true);
    assert.ok(canvas.ctx.calls > before);
    assert.ok(canvas.ctx.calls - before < 60, 'a frame only blits the layer and draws two lights');
    assert.equal(title.layer.getContext('2d').calls, built, 'the layer is not redrawn per frame');
  });

  test('tape routes draw: the real route, its flubs and the faint old route', () => {
    for (const level of levels.filter((l) => l.given.length)) {
      const canvas = stubCanvas();
      const renderer = new StageRenderer(canvas);
      renderer.resize();
      renderer.setLevel(level);
      const animator = new StageAnimator();
      const replay = replayFrames(level, level.solution);
      animator.snap(level, replay.states.at(-1), 0);
      const routes = tapeRoutes(level, level.solution, '');
      assert.ok(routes.some((route) => route.solo && route.flubs.length), `${level.id}: the solved run bends a tape`);
      const view = { sample: animator.sample(0), state: animator.state, liveRole: -1, taped: level.given.length, mode: 'play', curtain: 1, time: 0, reduced: false };
      renderer.draw({ ...view, paths: [] });
      const bare = canvas.ctx.calls;
      canvas.ctx.calls = 0;
      renderer.draw({ ...view, paths: tapePaths(level) });
      const plain = canvas.ctx.calls;
      canvas.ctx.calls = 0;
      renderer.draw({ ...view, paths: routes });
      assert.ok(plain > bare, `${level.id}: paths are drawn`);
      assert.ok(canvas.ctx.calls > bare, `${level.id}: routes are drawn`);
    }
  });

  test('the curtain-call finale draws at every moment, moving or still', () => {
    const canvas = stubCanvas(1280, 800);
    const finale = new FinaleRenderer(canvas);
    finale.draw(finaleMoment(0, 4), 0, false);
    assert.equal(canvas.ctx.calls, 0, 'nothing is drawn before the first resize');
    assert.equal(finale.resize(), true);
    assert.equal(finale.resize(), false);
    const length = finaleLength(4);
    let last = 0;
    for (let t = 0; t <= length + 3000; t += 250) {
      finale.draw(finaleMoment(t, 4), t, false);
      assert.ok(canvas.ctx.calls > last, `drawn at ${t} ms`);
      last = canvas.ctx.calls;
    }
    finale.draw(finaleMoment(0, 4, true), 0, true);
    assert.ok(canvas.ctx.calls > last);
    const phone = new FinaleRenderer(stubCanvas(360, 640));
    phone.resize();
    phone.draw(finaleMoment(3600, 4), 3600, false);
  });

  test('B5 (outside review): the finale reports confetti in the air until the last piece has fallen, on a tall stage too', () => {
    // The loop in main.js used to stop drawing when the applause ended, 8.1 s in. On a
    // stage taller than about 460 px some pieces were still falling then and froze.
    for (const [w, h] of [[1280, 720], [1280, 1000], [900, 1400]]) {
      const tall = new FinaleRenderer(stubCanvas(w, h));
      tall.resize();
      assert.equal(tall.draw(finaleMoment(0, 4), 0, false), false, 'none before the bows');
      assert.equal(tall.draw(finaleMoment(3200, 4), 3200, false), true, 'falling once the bows begin');
      let landed = null;
      for (let t = 3200; t <= 30000 && landed === null; t += 100) {
        if (!tall.draw(finaleMoment(t, 4), t, false)) landed = t;
      }
      assert.ok(landed !== null, `${w}x${h}: every piece leaves the picture in the end`);
      assert.equal(tall.falling, false);
      if (h >= 1000) assert.ok(landed > 8100, `${w}x${h}: pieces are still falling when the applause ends (${landed} ms)`);
      assert.equal(tall.draw(finaleMoment(landed + 5000, 4), landed + 5000, false), false, 'and none comes back');
    }
    const still = new FinaleRenderer(stubCanvas(1280, 1000));
    still.resize();
    assert.equal(still.draw(finaleMoment(4000, 4, true), 4000, true), false, 'no confetti with reduced motion');
  });

  test('icons are inline SVG and rosettes show earned or not', () => {
    for (const icon of Object.values(ICONS)) assert.match(icon, /^<svg class="icon"/);
    assert.match(rosette('clean', true), /rosette-clean earned/);
    assert.doesNotMatch(rosette('brisk', false), /earned/);
    assert.match(rosette('improv', true), /rosette-improv/);
  });
});

describe('attract replay', () => {
  test('attractMoment walks through open, play, bow and close', () => {
    assert.deepEqual(attractMoment(0, 4), { beat: 0, curtain: 0, bow: false, over: false });
    assert.equal(attractMoment(350, 4).curtain, 0.5);
    assert.deepEqual(attractMoment(1200, 4), { beat: 1, curtain: 1, bow: false, over: false });
    assert.equal(attractMoment(1200 + 420 * 2, 4).beat, 3);
    const end = 1200 + 420 * 4;
    assert.deepEqual(attractMoment(end + 100, 4), { beat: 4, curtain: 1, bow: true, over: false });
    assert.ok(attractMoment(end + 2200 + 300, 4).curtain < 1);
    assert.equal(attractMoment(end + 2200 + 600 + 350, 4).over, true);
  });

  test('the loop plays the scene, restarts, and shows one still with reduced motion', () => {
    const level = levels.reduce((best, l) => (l.roles >= best.roles ? l : best));
    const canvas = stubCanvas(520, 320);
    const attract = new Attract(canvas, level);
    let now = 1000;
    const beats = new Set();
    for (let i = 0; i < 2000; i += 1) {
      attract.frame(now, false);
      beats.add(attract.beat);
      now += 16;
    }
    assert.equal(beats.size, level.beats + 1, 'every beat was shown');
    assert.ok(canvas.ctx.calls > 1000);
    attract.frame(now, true);
    assert.equal(attract.still, true);
    const before = canvas.ctx.calls;
    attract.frame(now + 500, true);
    assert.equal(canvas.ctx.calls, before, 'the still is drawn once');
    canvas.clientWidth = 400;
    attract.frame(now + 600, true);
    assert.ok(canvas.ctx.calls > before, 'and again when the box changes');
    attract.restart();
    assert.equal(attract.still, false);
    attract.frame(now + 700, false);
    assert.equal(attract.beat, 0);
  });
});

describe('audio', () => {
  const SOUNDS = ['step', 'echoStep', 'wait', 'bump', 'flub', 'push', 'plate', 'doorOpen', 'doorClose', 'curtain', 'clapper', 'undo', 'ui', 'stuck', 'mark', 'ribbon', 'applause', 'fanfare', 'overture'];

  function fakeAudioContext(log) {
    const param = () => ({ value: 0, setValueCurveAtTime() {}, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
    const node = (kind) => ({
      kind, type: '', loop: false, buffer: null, frequency: param(), gain: param(), Q: param(), detune: param(), pan: param(), delayTime: param(),
      threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), setPeriodicWave() {},
      connect(next) { return next; },
      start() { log.push(kind); },
      stop() {},
    });
    return class {
      constructor() {
        this.state = 'suspended';
        this.sampleRate = 8000;
        this.currentTime = 0;
        this.destination = node('out');
      }
      resume() { this.state = 'running'; return Promise.resolve(); }
      createGain() { return node('gain'); }
      createOscillator() { return node('osc'); }
      createBiquadFilter() { return node('filter'); }
      createBufferSource() { return node('noise'); }
      createBuffer(channels, length) { return { length, getChannelData: () => new Float32Array(length) }; }
      createPeriodicWave() { return {}; }
      createDynamicsCompressor() { return node('limiter'); }
      createWaveShaper() { return node('shaper'); }
      createConvolver() { return node('room'); }
      createStereoPanner() { return node('pan'); }
      createDelay() { return node('delay'); }
      suspend() { this.state = 'suspended'; return Promise.resolve(); }
    };
  }

  test('without WebAudio every call is a harmless no-op', () => {
    delete globalThis.AudioContext;
    delete globalThis.webkitAudioContext;
    const audio = createAudio();
    audio.unlock();
    audio.play('step');
    audio.setMuted(true);
    assert.equal(audio.muted, true);
  });

  test('a context that cannot be made is survived', () => {
    globalThis.AudioContext = class { constructor() { throw new Error('blocked'); } };
    const audio = createAudio();
    assert.doesNotThrow(() => audio.unlock());
    audio.play('step');
    delete globalThis.AudioContext;
  });

  test('every sound plays after unlock, and nothing plays before it or when muted', () => {
    const log = [];
    globalThis.AudioContext = fakeAudioContext(log);
    const audio = createAudio({ muted: false });
    audio.play('step');
    assert.equal(log.length, 0, 'silent until the first gesture');
    audio.unlock();
    audio.unlock();
    for (const name of SOUNDS) {
      const before = log.length;
      audio.play(name, { role: 1, index: 1 });
      audio.play(name);
      assert.ok(log.length > before, `${name} made a sound`);
    }
    audio.play('no-such-sound');
    audio.setMuted(true);
    const quiet = log.length;
    audio.play('step');
    assert.equal(log.length, quiet);
    audio.setMuted(false);
    audio.play('step');
    assert.ok(log.length > quiet);
    const started = createAudio({ muted: true });
    started.unlock();
    started.play('bump');
    assert.equal(started.muted, true);
    delete globalThis.AudioContext;
  });

  test('audio starts only on a gesture the browser counts as an activation', () => {
    // Browsers that report activation are believed.
    assert.equal(gestureAllowsAudio({ type: 'keydown', key: 'Escape' }, { userActivation: { isActive: false, hasBeenActive: false } }), false);
    assert.equal(gestureAllowsAudio({ type: 'keydown', key: 'a' }, { userActivation: { isActive: false, hasBeenActive: false } }), false);
    assert.equal(gestureAllowsAudio({ type: 'keydown', key: 'Escape' }, { userActivation: { isActive: false, hasBeenActive: true } }), true);
    assert.equal(gestureAllowsAudio(undefined, { userActivation: { isActive: true, hasBeenActive: true } }), true);
    // Without that report, keys that are never an activation are turned down.
    for (const key of ['Escape', 'Shift', 'Tab', 'Meta']) assert.equal(gestureAllowsAudio({ type: 'keydown', key }, {}), false, key);
    assert.equal(gestureAllowsAudio({ type: 'keydown', key: 'ArrowLeft' }, {}), true);
    assert.equal(gestureAllowsAudio({ type: 'pointerdown' }, {}), true);
    assert.equal(gestureAllowsAudio(undefined, null), true);

    // Escape as the first key creates no context at all, so nothing can be logged.
    let made = 0;
    const Ctx = fakeAudioContext([]);
    globalThis.AudioContext = class extends Ctx {
      constructor() { super(); made += 1; }
    };
    const nav = { userActivation: { isActive: false, hasBeenActive: false } };
    const audio = createAudio({ allowed: (event) => gestureAllowsAudio(event, nav) });
    audio.unlock({ type: 'keydown', key: 'Escape' });
    audio.play('ui');
    assert.equal(made, 0);
    nav.userActivation.hasBeenActive = true;
    audio.unlock({ type: 'keydown', key: 'Enter' });
    assert.equal(made, 1);
    audio.unlock({ type: 'keydown', key: 'Enter' });
    assert.equal(made, 1, 'one context, however many gestures');
    delete globalThis.AudioContext;
  });

  describe('the band', () => {
    const note = { part: 'clarinet', voice: 'clarinet', midi: 72, at: 0, len: 0.4, vel: 0.5 };
    const drum = { part: 'pluck', voice: 'pluck', midi: 48, at: 0, len: 0.4, vel: 0.5 };
    const setup = (options) => {
      const log = [];
      globalThis.AudioContext = fakeAudioContext(log);
      const audio = createAudio(options);
      audio.unlock();
      return { log, audio };
    };

    test('notes sound on every instrument, and not when the music is off or muted', () => {
      const { log, audio } = setup();
      for (const part of ['clarinet', 'pluck', 'celesta', 'horn', 'pit', 'brush', 'harp', 'tick']) {
        const before = log.length;
        audio.notes([{ ...note, part, voice: part }]);
        assert.ok(log.length > before, part);
      }
      audio.notes([{ ...note, tape: true, bend: -3 }, drum], { beat: 0, pace: 380 });
      audio.setOn('music', false);
      const quiet = log.length;
      audio.notes([note]);
      assert.equal(log.length, quiet);
      audio.play('step');
      assert.ok(log.length > quiet, 'the effects have a switch of their own');
      audio.setOn('effects', false);
      const none = log.length;
      audio.play('step');
      assert.equal(log.length, none);
      audio.setOn('music', true);
      audio.notes([note]);
      assert.ok(log.length > none);
      delete globalThis.AudioContext;
    });

    test('holding a key down never piles notes up', () => {
      const { log, audio } = setup();
      for (let i = 0; i < 400; i += 1) audio.notes([{ ...drum, vel: 0.3, voice: `voice ${i}` }]);
      assert.ok(log.length <= 40, `${log.length} notes started at one moment`);
      delete globalThis.AudioContext;
    });

    test('the tick of the pulse is heard with either switch on', () => {
      const { log, audio } = setup({ music: false });
      audio.tick(performance.now() + 100, 1, true);
      assert.equal(log.length > 0, true);
      audio.setOn('effects', false);
      const none = log.length;
      audio.tick(performance.now() + 100, 1, false);
      assert.equal(log.length, none);
      delete globalThis.AudioContext;
    });

    test('a piece asked for before the first gesture waits for it, and stops when told', (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const log = [];
      globalThis.AudioContext = fakeAudioContext(log);
      const audio = createAudio();
      audio.piece('title');
      t.mock.timers.tick(2000);
      assert.equal(log.length, 0);
      audio.unlock();
      t.mock.timers.tick(400);
      assert.ok(log.length > 0);
      audio.piece(null);
      const stopped = log.length;
      t.mock.timers.tick(3000);
      assert.equal(log.length, stopped);
      audio.piece('curtain');
      assert.ok(log.length > stopped, 'and once sound runs, a piece begins at once');
      audio.piece(null);
      audio.hush();
      delete globalThis.AudioContext;
    });

    test('a hidden tab is suspended and wakes up again', () => {
      let context;
      const Ctx = fakeAudioContext([]);
      globalThis.AudioContext = class extends Ctx { constructor() { super(); context = this; } };
      const audio = createAudio();
      assert.doesNotThrow(() => audio.setHidden(true), 'before there is any sound');
      audio.unlock();
      audio.setHidden(true);
      assert.equal(context.state, 'suspended');
      audio.setHidden(false);
      assert.equal(context.state, 'running');
      delete globalThis.AudioContext;
    });
  });

  test('a sound that throws never breaks the game', () => {
    const Ctx = fakeAudioContext([]);
    globalThis.AudioContext = class extends Ctx {
      createOscillator() { throw new Error('no oscillators today'); }
    };
    const audio = createAudio();
    audio.unlock();
    assert.doesNotThrow(() => audio.play('undo'));
    delete globalThis.AudioContext;
  });
});

describe('input', () => {
  class FakeElement {
    constructor(matches = []) { this.matches = matches; }
    closest(selector) { return this.matches.some((m) => selector.includes(m)) ? this : null; }
  }

  function keyboard(isBlocked = () => false) {
    const commands = [];
    let handler = null;
    globalThis.Element = FakeElement;
    globalThis.window = {
      addEventListener: (type, fn) => { handler = fn; },
      removeEventListener: () => { handler = null; },
    };
    const detach = attachKeyboard({ onCommand: (command, source, repeat) => commands.push(repeat ? [command, source, 'held'] : [command, source]), isBlocked });
    const press = (init) => {
      const event = { key: '', code: '', target: new FakeElement(), prevented: false, preventDefault() { this.prevented = true; }, ...init };
      handler?.(event);
      return event;
    };
    return { commands, press, detach };
  }

  test('keys become commands; modifiers, repeats, dialogs and form fields are respected', () => {
    const { commands, press, detach } = keyboard();
    assert.equal(press({ key: 'ArrowRight', code: 'ArrowRight' }).prevented, true);
    press({ key: 'z', code: 'KeyW' });
    press({ key: 'q', code: 'KeyQ' });
    press({ key: 'r', code: 'KeyR', ctrlKey: true });
    press({ key: 'r', code: 'KeyR', defaultPrevented: true });
    assert.equal(press({ key: 'ArrowUp', code: 'ArrowUp', repeat: true }).prevented, true, 'a held arrow never scrolls');
    assert.equal(press({ key: 'h', code: 'KeyH', repeat: true }).prevented, false);
    press({ key: 'z', code: 'KeyZ', repeat: true });
    press({ key: ' ', code: 'Space', target: new FakeElement(['button']) });
    press({ key: 'Enter', code: 'Enter', target: new FakeElement(['button']) });
    press({ key: 'ArrowLeft', code: 'ArrowLeft', target: new FakeElement(['button']) });
    press({ key: 'm', code: 'KeyM', target: new FakeElement(['input']) });
    press({ key: 't', code: 'KeyT', target: null });
    assert.deepEqual(commands, [['R', 'keyboard'], ['U', 'keyboard'], ['undo', 'keyboard', 'held'], ['L', 'keyboard'], ['tapes', 'keyboard']], 'V04: a held Z is passed on marked as held');
    detach();
    press({ key: 'ArrowRight', code: 'ArrowRight' });
    assert.equal(commands.length, 5);
    const blocked = keyboard(() => true);
    blocked.press({ key: 'ArrowRight', code: 'ArrowRight' });
    assert.deepEqual(blocked.commands, []);
  });

  test('swipes move, taps are reported as taps with their pointer type', () => {
    const handlers = {};
    const element = {
      addEventListener: (type, fn) => { handlers[type] = fn; },
      removeEventListener: (type) => { delete handlers[type]; },
      setPointerCapture() { throw new Error('not capturable'); },
    };
    const commands = [];
    const detach = attachStagePointer(element, (command, source) => commands.push([command, source]));
    const gesture = (from, to, extra = {}) => {
      handlers.pointerdown({ pointerId: 1, clientX: from[0], clientY: from[1], timeStamp: 0, button: 0, ...extra });
      handlers.pointerup({ pointerId: 1, clientX: to[0], clientY: to[1], timeStamp: 120, preventDefault() {}, ...extra });
    };
    gesture([100, 100], [160, 104], { pointerType: 'touch' });
    gesture([100, 100], [101, 99], { pointerType: 'touch' });
    gesture([100, 100], [100, 100], { pointerType: 'mouse' });
    gesture([100, 100], [100, 40], { pointerType: 'mouse' });
    gesture([100, 100], [112, 100], { pointerType: 'touch' });
    handlers.pointerdown({ pointerId: 2, clientX: 0, clientY: 0, timeStamp: 0, button: 2 });
    handlers.pointerup({ pointerId: 2, clientX: 90, clientY: 0, timeStamp: 50, preventDefault() {} });
    handlers.pointerdown({ pointerId: 3, clientX: 0, clientY: 0, timeStamp: 0 });
    handlers.pointercancel({});
    handlers.pointerup({ pointerId: 3, clientX: 90, clientY: 0, timeStamp: 50, preventDefault() {} });
    handlers.pointerdown({ pointerId: 4, clientX: 0, clientY: 0, timeStamp: 0 });
    handlers.pointerup({ pointerId: 5, clientX: 90, clientY: 0, timeStamp: 50, preventDefault() {} });
    assert.deepEqual(commands, [['R', 'touch'], ['tap', 'touch'], ['tap', 'mouse'], ['U', 'mouse']]);
    detach();
    assert.deepEqual(Object.keys(handlers), []);
  });
});
