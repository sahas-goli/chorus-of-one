/**
 * The small things the three cold play-testers reported (docs/PLAYTEST_COLD.md, "Smaller
 * things"): a stray key on opening night, a tap in the count-in, R on an empty take, the
 * title's "Play in tempo" button, the ways on from the ending, the tape that moves first,
 * and the icons in the scene list.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow, TAP_IN_COUNT, skipsOpening } from '../src/ui/flow.js';
import { PlayScreen } from '../src/ui/play.js';
import { createPulse } from '../src/ui/tempo.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

/** A clock whose timers fire only when the test advances it. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    set(fn, ms) {
      timers.set(nextId, { fn, at: now + ms });
      nextId += 1;
      return nextId - 1;
    },
    clear: (id) => timers.delete(id),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = end;
    },
  };
}

/** A host that records what it is asked to show; `counting` and `recount` stand in for the pulse. */
function fakeHost(extra = {}) {
  const host = { toasts: [], sounds: [], exits: [], cardKind: null, recounts: 0, ...extra };
  for (const name of ['sync', 'announce', 'snap', 'move', 'curtain', 'celebrate', 'solved', 'progress', 'help']) host[name] = () => {};
  host.card = (kind) => { host.cardKind = kind; };
  host.toast = (text) => host.toasts.push(text);
  host.sound = (name) => host.sounds.push(name);
  host.exit = (where) => host.exits.push(where);
  return host;
}

function setup(level, { host = {}, ...options } = {}) {
  const clock = fakeClock();
  const made = fakeHost(host);
  const flow = new PlayFlow({ level, host: made, clock, label: 'Act I · Scene 1', ...options });
  flow.start();
  flow.command('continue');
  return { flow, host: made, clock };
}

const SOLO = parseLevel({ id: 'solo', act: 1, title: 'Solo', direction: 'Walk to your mark.', beats: 4, par: 2, map: ['#####', '#1.x#', '#####'] });
const DOOR = parseLevel({ id: 'door', act: 1, title: 'Door', direction: 'Hold it.', beats: 5, par: 5, map: ['#######', '#1.A.x#', '#2a####', '#######'] });

/** A solved scene, at the curtain before the replay or in the replay itself. */
function onOpeningNight(phase) {
  const game = setup(SOLO);
  for (const action of 'RRWW') game.flow.command(action);
  assert.equal(game.flow.phase, 'solved-intro');
  for (let i = 0; i < 5000 && game.flow.phase !== phase; i += 1) game.clock.advance(1);
  assert.equal(game.flow.phase, phase);
  return game;
}

describe('a stray key on opening night', () => {
  const STRAY = [
    ['U', 'keyboard'], ['D', 'keyboard'], ['L', 'keyboard'], ['R', 'keyboard'], ['W', 'keyboard'],
    // The Wait button, and on a touch screen a swipe or a tap on the stage.
    ['W', 'pointer'], ['R', 'touch'], ['tap', 'touch'],
    ['hold', 'keyboard'], ['tapes', 'keyboard'], ['nudge', 'keyboard'], ['hide-nudge', 'keyboard'], ['amend0', 'keyboard'],
  ];

  for (const phase of ['solved-intro', 'opening']) {
    test(`what plays a beat in a take does nothing (${phase})`, () => {
      const { flow, host } = onOpeningNight(phase);
      for (const [command, source] of STRAY) {
        flow.command(command, source);
        assert.equal(flow.phase, phase, `${command} by ${source}`);
      }
      assert.deepEqual(host.exits, []);
      assert.equal(flow.session.status, 'solved', 'and no take was touched');
    });

    test(`Enter, the Skip button and a mouse click still skip to the result card (${phase})`, () => {
      for (const [command, source] of [['continue', 'keyboard'], ['continue', 'pointer'], ['tap', 'mouse']]) {
        const { flow, host } = onOpeningNight(phase);
        flow.command(command, source);
        assert.equal(flow.phase, 'result', `${command} by ${source}`);
        assert.equal(host.cardKind, 'result');
      }
    });
  }

  test('the replay runs to its end by itself after stray presses', () => {
    const { flow, clock } = onOpeningNight('opening');
    for (const command of 'RRLW') flow.command(command);
    clock.advance(10000);
    assert.equal(flow.phase, 'result');
  });

  test('Undo still leads back into rehearsal', () => {
    const { flow } = onOpeningNight('opening');
    flow.command('undo');
    assert.equal(flow.phase, 'play');
  });

  test('skipsOpening names the presses that skip', () => {
    assert.equal(skipsOpening('continue', 'keyboard'), true);
    assert.equal(skipsOpening('tap', 'mouse'), true);
    assert.equal(skipsOpening('tap', 'touch'), false);
    for (const command of ['U', 'D', 'L', 'R', 'W', 'hold']) assert.equal(skipsOpening(command, 'keyboard'), false, command);
  });

  test('the play screen has a Skip button that sends Enter, and shows it only on opening night', () => {
    assert.match(read('index.html'), /<button id="btn-skip"[^>]*data-cmd="continue"[^>]*hidden>Skip<kbd>Enter<\/kbd><\/button>/);
    assert.match(read('src/ui/play.js'), /\$\('btn-skip'\)\.hidden = !\['solved-intro', 'opening'\]\.includes\(this\.flow\.phase\)/);
  });
});

describe('a tap in the count-in (touch)', () => {
  test('a tap on the stage while the take is counted in records no beat and says why', () => {
    const { flow, host } = setup(DOOR, { host: { counting: () => true }, isTouch: () => true, pulse: () => 600 });
    flow.command('tap', 'touch');
    assert.equal(flow.session.beat, 0);
    assert.equal(flow.session.live, '');
    assert.equal(host.toasts.at(-1), TAP_IN_COUNT);
  });

  test('the Wait button and a swipe are played during the count-in', () => {
    const { flow } = setup(DOOR, { host: { counting: () => true }, isTouch: () => true, pulse: () => 600 });
    flow.command('W', 'pointer');
    flow.command('R', 'touch');
    assert.equal(flow.session.live, 'WR');
  });

  test('once the count-in is over, and with tempo off, a tap on the stage waits a beat as before', () => {
    const over = setup(DOOR, { host: { counting: () => false }, isTouch: () => true, pulse: () => 600 });
    over.flow.command('tap', 'touch');
    assert.equal(over.flow.session.live, 'W');
    const plain = setup(DOOR, { isTouch: () => true });
    plain.flow.command('tap', 'touch');
    assert.equal(plain.flow.session.live, 'W');
  });

  test('"Record B again" on the result card: the tap to begin costs no beat', () => {
    let counting = false;
    const { flow, host } = setup(DOOR, { host: { counting: () => counting }, isTouch: () => true, pulse: () => 600 });
    // Role B was recorded last, so its take is run again; Role A is re-recorded beside B's.
    for (const [action, amending] of [['amend1', null], ['amend0', 0]]) {
      counting = false;
      flow.solveWith(['RRRRW', 'RWWWW']);
      flow.skip();
      flow.cardAction(action);
      assert.equal(flow.phase, 'play', action);
      assert.equal(host.cardKind, null, 'there is no card to lift');
      counting = true;
      flow.command('tap', 'touch');
      assert.equal(flow.session.beat, 0, action);
      assert.equal(flow.session.amending, amending);
      assert.equal(host.toasts.at(-1), TAP_IN_COUNT);
    }
  });

  test('a mouse click on the stage never was a wait', () => {
    const { flow } = setup(DOOR, { host: { counting: () => true }, pulse: () => 600 });
    flow.command('tap', 'mouse');
    assert.equal(flow.session.beat, 0);
  });
});

describe('R on an empty take', () => {
  const recounting = (running) => ({
    recount() {
      this.recounts += 1;
      return running;
    },
  });

  test('in tempo it counts the take in again', () => {
    const { flow, host } = setup(DOOR, { host: recounting(true), pulse: () => 600 });
    host.sounds.length = 0;
    flow.command('retake');
    assert.equal(host.recounts, 1);
    assert.deepEqual(host.sounds, ['clapper'], 'heard as a retake, not as a refusal');
    assert.equal(flow.phase, 'play');
    assert.equal(flow.session.beat, 0);
  });

  test('without a pulse it is turned down as before', () => {
    for (const host of [recounting(false), {}]) {
      const game = setup(DOOR, { host });
      game.host.sounds.length = 0;
      game.flow.command('retake');
      assert.deepEqual(game.host.sounds, ['bump']);
    }
  });

  test('a take with beats in it is cleared as before, and is not counted in by the flow', () => {
    const { flow, host } = setup(DOOR, { host: recounting(true), pulse: () => 600 });
    flow.command('R');
    flow.command('retake');
    assert.equal(flow.session.beat, 0);
    assert.equal(host.recounts, 0, 'the pulse starts again by itself there');
    assert.match(host.toasts.at(-1), /Take cleared/);
  });

  /** A play screen with a pulse and stand-ins for the rest, as in music-review.test.js. */
  function screen(t, tempo = true) {
    let now = 1000;
    t.mock.method(performance, 'now', () => now);
    const cancelled = [];
    const play = Object.create(PlayScreen.prototype);
    Object.assign(play, {
      flow: { phase: 'play', session: { beat: 0, status: 'playing' } },
      level: { act: 1, beats: 5 }, pausedAt: null, tickedAt: -Infinity, pressAt: 0,
      getSettings: () => ({ tempo, reduced: false }), pulse: createPulse(),
      audio: { cancelTicks: (at) => cancelled.push(at) },
    });
    return { play, cancelled, advance: (ms) => { now += ms; } };
  }

  test('the play screen starts the pulse again from the top, by the way it always starts', (t) => {
    const { play, cancelled, advance } = screen(t);
    play.syncPulse();
    const period = play.pulse.period;
    assert.equal(play.pulse.countIn(performance.now()), 0);
    advance(period * 6);
    assert.equal(play.pulse.countIn(performance.now()), null, 'the count-in is over');
    assert.equal(play.recount(), true);
    assert.equal(play.pulse.running, true);
    assert.equal(play.pulse.period, period);
    assert.equal(play.pulse.countIn(performance.now()), 0, 'and begins again');
    assert.equal(play.tickedAt, performance.now());
    assert.deepEqual(cancelled, [performance.now()], 'the ticks of the old count are taken back');
    advance(period * 2 + 10);
    assert.equal(play.pulse.countIn(performance.now()), 2);
  });

  test('the play screen has nothing to count in while no pulse runs', (t) => {
    const { play } = screen(t, false);
    play.syncPulse();
    assert.equal(play.recount(), false);
    assert.equal(play.pulse.running, false);
  });

  test('counting() is true through the count-in at the moment of the press, and false after a beat', (t) => {
    const { play, advance } = screen(t);
    assert.equal(play.counting(), false, 'no pulse, no count-in');
    play.syncPulse();
    play.pressAt = performance.now() + play.pulse.period * 2;
    assert.equal(play.counting(), true);
    advance(play.pulse.period * 2);
    play.pulse.press(performance.now());
    assert.equal(play.counting(), false);
  });
});

describe('Act III: a tape moves before the player does', () => {
  const tapeScene = () => parseLevel(LEVELS.find((def) => def.id === 'a3s1'));

  test('a tape stopped on the tile the player is leaving is said once, with the reason', () => {
    const { flow, host } = setup(tapeScene());
    flow.command('U');
    assert.deepEqual(host.toasts, [], 'nothing is blocked on the first beat');
    // The tape wants the tile the player stands on, and the player steps off it on this beat.
    flow.command('R');
    assert.equal(flow.session.state.actors[0].flubs, 1);
    assert.equal(host.toasts.length, 1);
    assert.match(host.toasts[0], /^Role A lost a step: you were still on that tile\. A tape moves before you do$/);
    // The same thing again, after a retake: said once a visit to the scene.
    flow.command('retake');
    flow.command('U');
    flow.command('R');
    assert.equal(flow.session.state.actors[0].flubs, 1);
    assert.equal(host.toasts.filter((line) => /lost a step/.test(line)).length, 1);
  });

  test('a tape stopped by a player who stays where they are gets no line: that is plain to see', () => {
    const { flow, host } = setup(tapeScene());
    flow.command('U');
    flow.command('W');
    assert.equal(flow.session.state.actors[0].flubs, 1);
    assert.deepEqual(host.toasts, []);
  });
});

describe('the title, the ending and the scene list (markup and styles)', () => {
  const html = read('index.html');
  const css = read('styles.css');
  const main = read('src/ui/main.js');

  test('"Play in tempo" is a button of the title menu, right under Play, and still a switch', () => {
    const menu = /<nav class="title-menu"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
    const ids = [...menu.matchAll(/<button id="([\w-]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, ['btn-play', 'btn-tempo', 'btn-scenes', 'btn-settings', 'btn-credits']);
    const button = /<button id="btn-tempo"[^>]*>/.exec(menu)[0];
    assert.match(button, /class="btn btn-tempo"/);
    assert.doesNotMatch(button, /link-btn/);
    assert.match(button, /role="switch" aria-checked="true"/, "on for a first visit, as the default setting is");
    assert.match(css, /\.title-menu \.btn-tempo \{[^}]*grid-column: 1 \/ -1/);
    assert.match(css, /\.btn-tempo\[aria-checked="true"\] \{/, 'it shows when it is on');
  });

  test('the title button and the Settings switch are kept in step by one function', () => {
    const sync = /const syncTempo = \(\) => \{([\s\S]*?)\n {2}\};/.exec(main)[1];
    for (const part of ["$('btn-tempo').setAttribute('aria-checked'", "$('tempo-state').textContent", "$('set-tempo').checked"]) assert.ok(sync.includes(part), part);
    assert.match(main, /\$\('set-tempo'\)\.addEventListener\('change', \(event\) => setTempo\(event\.target\.checked\)\)/);
    assert.match(main, /id="tempo-state"/);
  });

  test('the curtain call has Scenes and Title beside Credits, after the first button in tab order', () => {
    const nav = /<nav class="finale-actions"[^>]*>([\s\S]*?)<\/nav>/.exec(html)[1];
    assert.deepEqual([...nav.matchAll(/<button id="([\w-]+)"[^>]*>(\w+)</g)].map((m) => [m[1], m[2]]), [['btn-finale', 'Skip'], ['btn-finale-scenes', 'Scenes'], ['btn-finale-title', 'Title']]);
    assert.doesNotMatch(nav, /tabindex/);
    assert.match(main, /\['btn-finale-scenes', 'select'\], \['btn-finale-title', 'title'\]/);
    // They come with "Credits", when the bows are taken, and go when the curtain call starts again.
    assert.match(main, /for \(const id of \['btn-finale-scenes', 'btn-finale-title'\]\) \$\(id\)\.hidden = !done;/);
    assert.match(main, /setFinaleDone\(false\);/);
    assert.match(main, /if \(moment\.done && !finale\.done\) setFinaleDone\(true\);/);
  });

  test('the credits after the curtain call lead to the scenes as well as to the title', () => {
    const actions = /<div class="credits-actions">([\s\S]*?)<\/div>/.exec(html)[1];
    assert.match(actions, /data-nav="title">Back to title</);
    assert.match(actions, /<button id="btn-credits-scenes" class="btn" type="button">Scenes</);
    assert.match(main, /\['btn-credits-scenes', 'select'\]/);
  });

  test('the note in the scene list is centred on the row like the handoff rings, at their size', () => {
    const note = /\.card-ribbons > \.icon \{([^}]*)\}/.exec(css)[1];
    assert.match(note, /align-self: center/);
    assert.match(/\.card-handoff \{([^}]*)\}/.exec(css)[1], /align-self: center/);
    const size = (rule) => /width: (\d+px); height: (\d+px)/.exec(rule).slice(1);
    assert.deepEqual(size(note), size(/\.card-handoff \.icon \{([^}]*)\}/.exec(css)[1]));
  });
});
