// Fix 4 of the cold play-test (docs/PLAYTEST_COLD.md): the handoff is the award of "Play in
// tempo" and is heard. The result card leads with it, offers every missed role at once and
// counts every landed handoff; opening night plays a flourish on a landed handoff and a thin,
// early or late note where a beat was off the pulse.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { replayFrames } from '../src/core/session.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow } from '../src/ui/flow.js';
import { handoffs } from '../src/ui/handoff.js';
import { PlayScreen } from '../src/ui/play.js';
import { LATE_MS, PARTS, openingNotes } from '../src/ui/score.js';
import { fakeTime } from './fixtures/sounding.js';

/** A scene whose beats get the marks the test hands over: 'in', a number of ms off, or 'none'. */
function scene(id) {
  const level = parseLevel(LEVELS.find((def) => def.id === id));
  const clock = fakeTime();
  const host = { toasts: [], cards: [], music$: [] };
  for (const name of ['sync', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'progress', 'help', 'exit', 'solved', 'hush']) host[name] = () => {};
  host.toast = (text) => host.toasts.push(text);
  host.card = (kind, info) => { if (kind) host.cards.push({ kind, info }); };
  host.music = (notes, replay) => host.music$.push({ notes, replay });
  host.judge = () => (host.mark === 'none' ? null : { mark: host.mark, off: host.off });
  const flow = new PlayFlow({ level, host, clock, pulse: () => 600 });
  flow.start();
  const play = (script, marks = []) => {
    if (flow.phase !== 'play') {
      clock.advance(720);
      flow.command('continue');
      clock.advance(300);
    }
    [...script].forEach((action, i) => {
      const mark = marks[i] ?? 'in';
      [host.mark, host.off] = typeof mark === 'number' ? ['off', mark] : [mark, 0];
      flow.command(action);
    });
  };
  const result = () => { clock.advance(20000); return host.cards.at(-1).info; };
  return { level, clock, host, flow, play, result };
}
const html = (info) => PlayScreen.prototype.resultCardHtml.call({}, info);

describe('fix 4: the result card in tempo', () => {
  test('landed: the handoff is the title of the card, "Bravo!" one line under it, Next scene in hand', () => {
    const run = scene('a1s2');
    run.play('WRWLL');
    run.play('WRRRR');
    const card = html(run.result());
    assert.match(card, /<h3 id="result-title" class="result-title handoff-title earned">.*Handoff landed<\/h3>/s);
    assert.match(card, /<p class="handoff-line">Role A put the plate down and Role B went through its door, both on the pulse\.<\/p>/);
    assert.match(card, /<p class="result-bravo"><b>Bravo!<\/b> <span class="result-summary">/);
    assert.ok(card.indexOf('Handoff landed') < card.indexOf('Bravo!'));
    assert.match(card, /<button class="btn btn-primary" type="button" data-act="next">/);
    assert.doesNotMatch(card, /handoff-again/);
  });

  test('missed: "Record B again" is the button in hand and Next scene is a plain one', () => {
    const run = scene('a1s2');
    run.play('WRWLL');
    run.play('WRRRR', ['in', 'in', 160]);
    const card = html(run.result());
    assert.match(card, /Handoff missed<\/h3>/);
    assert.match(card, /<p class="handoff-again"><button class="btn btn-primary" type="button" data-act="amend1"[^>]*>Record B again<\/button><\/p>/);
    assert.match(card, /<button class="btn" type="button" data-act="next">/);
    assert.ok(card.indexOf('handoff-again') < card.indexOf('data-act="next"'), 'the way to try again comes first, so it is the one that takes the focus');
  });

  test('both roles missed: both are offered at once', () => {
    const run = scene('a1s2');
    run.play('WRWLL', ['in', -200]);
    run.play('WRRRR', ['in', 'in', 160]);
    const info = run.result();
    assert.deepEqual(info.handoff.missed, [{ role: 0, letter: 'A' }, { role: 1, letter: 'B' }]);
    const card = html(info);
    assert.match(card, /data-act="amend0"[^>]*>Record A again<\/button><button class="btn" type="button" data-act="amend1"[^>]*>Record B again/);
  });

  test('with tempo off the card is the old one', () => {
    const info = { label: 'Act I · Scene 2', title: 'x', summary: '9 moves', ribbons: [], tempo: null, handoff: null, last: false };
    const card = html(info);
    assert.match(card, /<h3 id="result-title" class="result-title">Bravo!<\/h3>/);
    assert.doesNotMatch(card, /handoff/);
  });

  test('every landed handoff is counted: a scene whose solution has several', () => {
    const many = LEVELS.map(parseLevel).find((level) => level.given.length === 0 && handoffs(level, level.solution).pairs.length >= 2);
    assert.ok(many, 'there is such a scene');
    const run = scene(many.id);
    for (const script of many.solution) run.play(script);
    const { handoff } = run.result();
    const pairs = handoffs(many, many.solution).pairs.length;
    assert.equal(handoff.landed, pairs);
    assert.equal(handoff.total, pairs);
    assert.match(handoff.line, new RegExp(`^${pairs} handoffs on the pulse: [A-D] to [A-D]`));
  });
});

describe('fix 4: opening night keeps the player\'s timing', () => {
  const level = parseLevel(LEVELS.find((def) => def.id === 'a1s2'));
  const scripts = ['WRWLL', 'WRRRR'];
  const replay = replayFrames(level, scripts);
  const given = { act: level.act, events: replay.events, roles: 2, pace: 600 };
  const tune = (score, beat, role) => score[beat].find((n) => n.voice === PARTS[role]);

  test('a landed handoff has a flourish on its beat: four rising notes high on the celesta, and nowhere else', () => {
    const score = openingNotes({ ...given, rings: [{ beat: 2, roles: [0, 1] }] });
    const run = score[2].filter((n) => n.flourish && n.part === 'celesta');
    assert.equal(run.length, 4);
    assert.deepEqual(run.map((n) => n.midi), [...run.map((n) => n.midi)].sort((a, b) => a - b));
    assert.ok(run.every((n) => n.midi >= 84 && n.vel >= 0.85));
    assert.ok(run[3].at > run[0].at && run[3].at < 0.3);
    assert.ok(score.every((notes, beat) => beat === 2 || !notes.some((n) => n.flourish)));
    assert.ok(!openingNotes(given).flat().some((n) => n.flourish), 'none without a landed handoff');
  });

  test('a beat that was 200 ms late is heard late and thin; one on the pulse is not', () => {
    const marks = (off) => [[null, { mark: 'off', off }, null, null, null], [null, { mark: 'in', off: 20 }, null, null, null]];
    const late = openingNotes({ ...given, timing: marks(200) });
    const plain = openingNotes(given);
    assert.ok(Math.abs(tune(late, 1, 0).at - 0.1) < 1e-9, 'half of 200 ms');
    assert.equal(tune(late, 1, 0).thin, true);
    assert.ok(tune(late, 1, 0).vel <= tune(plain, 1, 0).vel * 0.5 + 1e-9);
    assert.ok(tune(late, 1, 0).len <= 0.21 + 1e-9);
    assert.ok(Math.abs(tune(late, 1, 1).at - 0.007) < 1e-9, 'in time: a third of its lean');
    assert.equal(tune(late, 1, 1).thin, undefined);
    const early = openingNotes({ ...given, timing: marks(-290) });
    assert.equal(tune(early, 1, 0).at, -LATE_MS / 1000);
  });

  test('in the game: the missed take sounds thin on opening night, and the landed one gets its flourish and is named', () => {
    const miss = scene('a1s2');
    miss.play('WRWLL');
    miss.play('WRRRR', ['in', 'in', 160]);
    miss.result();
    const heard = miss.host.music$.filter(({ replay }) => replay).map(({ notes }) => notes);
    assert.equal(heard[2].find((n) => n.voice === 'pluck').thin, true);
    assert.ok(!heard.flat().some((n) => n.flourish));
    assert.ok(!miss.host.toasts.some((text) => /^Handoff landed: Role A, then Role B$/.test(text)));

    const hit = scene('a1s2');
    hit.play('WRWLL');
    hit.play('WRRRR');
    hit.result();
    const sung = hit.host.music$.filter(({ replay }) => replay).map(({ notes }) => notes);
    assert.equal(sung[2].filter((n) => n.flourish).length, 5);
    assert.equal(hit.host.toasts.filter((text) => text === 'Handoff landed: Role A, then Role B').length, 1);
  });
});

describe('fix 5: every later take in tempo has a handoff line', () => {
  const solve = (id) => parseLevel(LEVELS.find((def) => def.id === id)).solution;
  const goalOfTake2 = (id, marks = []) => {
    const run = scene(id);
    run.play(solve(id)[0], marks);
    run.clock.advance(720);
    return run.host.cards.at(-1).info;
  };

  test('the first card says "then" and "each", not "together"', () => {
    const card = scene('a1s2').host.cards[0].info;
    assert.equal(card.goal, 'Play as the lights pulse. Your goal is the handoff: one role steps on a plate, then another goes through its door, each on the pulse.');
  });

  test('Act I 4, where the second role owns the plate: the handoff is still to land', () => {
    const level = parseLevel(LEVELS.find((def) => def.id === 'a1s4'));
    assert.equal(handoffs(level, [level.solution[0]]).holds.length, 0, 'the first take puts no plate down');
    const card = goalOfTake2('a1s4');
    assert.equal(card.goal, 'The handoff is still to land: a step onto a plate, then the walk through its door, each on the pulse.');
    assert.ok(card.notes.includes(card.goal));
  });

  test('the crate scene, Act II 1: push it on; and when the first push was off, record that role again', () => {
    assert.equal(goalOfTake2('a2s1').goal, 'An earlier role pushes the crate: push it on, on the pulse.');
    const first = solve('a2s1')[0];
    const off = goalOfTake2('a2s1', [...first].map(() => 200));
    assert.equal(off.goal, "Role A's crate push was off the pulse: press 1 to record A again and the handoff can be landed.");
  });

  test('tempo switched on in the middle of a take: the goal is said in a toast, once asked', () => {
    const run = scene('a1s2');
    run.play('W');
    run.flow.noteTempo();
    assert.equal(run.host.toasts.at(-1), 'Play as the lights pulse. Your goal is the handoff: one role steps on a plate, then another goes through its door, each on the pulse.');
    run.play('RWLL');
    run.play('W');
    run.flow.noteTempo();
    assert.equal(run.host.toasts.at(-1), 'A ringed beat puts a plate down: go through its door on the pulse.');
    const plain = scene('a1s1');
    plain.play('R');
    const before = plain.host.toasts.length;
    plain.flow.noteTempo();
    assert.equal(plain.host.toasts.length, before, 'nothing in a scene without a handoff');
  });
});

describe('fix 5: the card', () => {
  test('"In time" is never broken over two lines', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.tempo-mark b \{[^}]*white-space: nowrap/);
  });
});
