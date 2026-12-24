// The handoff, the goal of "Play in tempo" (src/ui/handoff.js): which scenes have one, that no
// solution goes without it, when it is landed, what is said when it is not, and that with
// tempo off nothing of it is there.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isDoor, parseLevel, tileAt } from '../src/core/level.js';
import { WAIT, initialState, isSolved, step } from '../src/core/sim.js';
import { LEVELS } from '../src/levels.js';
import { PlayFlow, TEMPO_GOAL } from '../src/ui/flow.js';
import { goalOf, handoffs, missesOf } from '../src/ui/handoff.js';
import { defaultSave, parseSave, recordSolve, serialiseSave } from '../src/ui/storage.js';
import { fakeTime } from './fixtures/sounding.js';

const WITHOUT = ['a1s1', 'a1s3', 'a3s1', 'a3s4'];
const levels = LEVELS.map(parseLevel);

describe('which scenes have a handoff', () => {
  test('20 of the 24, on the supplied solutions', () => {
    assert.deepEqual(levels.filter((level) => !goalOf(level)).map(({ id }) => id), WITHOUT);
    assert.deepEqual(levels.filter((level) => goalOf(level) === 'crate').map(({ id }) => id), ['a2s1', 'a2s5']);
  });

  /** Searches every way to play a scene and drops each at its first handoff; what is left solves it without one. */
  function solutionWithout(level) {
    const taped = level.given.length;
    const far = level.marks.map(([mx, my]) => {
      const steps = new Map([[`${mx},${my}`, 0]]);
      const queue = [[mx, my]];
      for (const [x, y] of queue) {
        for (const [nx, ny] of [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]]) {
          if (tileAt(level, nx, ny) === '#' || steps.has(`${nx},${ny}`)) continue;
          steps.set(`${nx},${ny}`, steps.get(`${x},${y}`) + 1);
          queue.push([nx, ny]);
        }
      }
      return steps;
    });
    const canEnd = (actors, left, mark = 0, used = 0) =>
      mark === far.length || actors.some(({ x, y }, i) => !(used & (1 << i)) && (far[mark].get(`${x},${y}`) ?? Infinity) <= left && canEnd(actors, left, mark + 1, used | (1 << i)));
    const counts = (a, b) => a !== undefined && a !== b && Math.max(a, b) >= taped;
    let layer = [{ state: initialState(level, level.roles - 1), pushed: [] }];
    for (let beat = 0; beat < level.beats; beat += 1) {
      const next = new Map();
      for (const { state, pushed } of layer) {
        let beatsToTry = [''];
        for (let role = 0; role < level.roles; role += 1) {
          // Walking into a wall is waiting.
          const { x, y } = state.actors[role];
          const free = { U: [x, y - 1], D: [x, y + 1], L: [x - 1, y], R: [x + 1, y] };
          const own = role < taped ? [level.given[role][beat]] : [WAIT, ...Object.keys(free).filter((action) => tileAt(level, ...free[action]) !== '#')];
          beatsToTry = beatsToTry.flatMap((so) => own.map((action) => so + action));
        }
        for (const actions of beatsToTry) {
          const after = step(level, state, actions, -1);
          const nowPushed = [...pushed];
          const handed = after.events.some((event) => {
            if (event.type === 'push') {
              const before = nowPushed[event.crate];
              nowPushed[event.crate] = event.role;
              return counts(before, event.role);
            }
            if (event.type !== 'move' || !isDoor(tileAt(level, ...event.to))) return false;
            const colour = tileAt(level, ...event.to).toLowerCase();
            return level.plates.some(([x, y, c]) => {
              if (c !== colour) return false;
              const on = ({ x: ax, y: ay }) => ax === x && ay === y;
              const actor = state.actors.findIndex(on);
              const crate = state.crates.findIndex(on);
              return counts(actor >= 0 ? actor : crate >= 0 ? pushed[crate] : undefined, event.role);
            });
          });
          if (handed || !canEnd(after.state.actors, level.beats - beat - 1)) continue;
          next.set(JSON.stringify([after.state.actors, after.state.crates, nowPushed]), { state: after.state, pushed: nowPushed });
        }
      }
      layer = [...next.values()];
    }
    return layer.some(({ state }) => isSolved(level, state, level.roles));
  }

  test('in those 20 no solution at all goes without one, and in the other four one does', () => {
    for (const level of levels) assert.equal(solutionWithout(level), WITHOUT.includes(level.id), level.id);
  });

  test('two tapes are no handoff, and a role passes no door for itself', () => {
    for (const level of levels) {
      for (const { give, take } of handoffs(level, level.solution).pairs) {
        assert.notEqual(give.role, take.role);
        assert.ok(Math.max(give.role, take.role) >= level.given.length && give.beat <= take.beat, level.id);
      }
    }
  });
});

/** a1s2 on a fake clock: the Lead steps on the plate on beat 2, the Rival goes through on beat 3. */
function duet({ tempo = true, id = 'a1s2' } = {}) {
  const level = levels.find((one) => one.id === id);
  const clock = fakeTime();
  const host = { toasts: [], cards: [], solves: [], music$: [], mark: 'in', off: 0 };
  for (const name of ['sync', 'announce', 'sound', 'snap', 'move', 'curtain', 'celebrate', 'progress', 'help', 'exit']) host[name] = () => {};
  host.toast = (text) => host.toasts.push(text);
  host.card = (kind, info) => { if (kind) host.cards.push({ kind, info }); };
  host.solved = (ribbons) => host.solves.push(ribbons);
  host.music = (notes, replay) => host.music$.push({ notes, replay });
  if (tempo) host.judge = () => (host.mark === 'none' ? null : { mark: host.mark, off: host.off });
  const flow = new PlayFlow({ level, host, clock, pulse: () => (tempo ? 600 : null) });
  flow.start();
  /** Plays a script; `marks` is how each beat sat on the pulse, `-160` for 160 ms early. */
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
  const result = () => { clock.advance(12000); return host.cards.at(-1).info; };
  return { level, clock, host, flow, play, result };
}

describe('a handoff in tempo', () => {
  test('landed: said on the beat, lit on the track, rung by both in the replay, counted once', () => {
    const { flow, host, play, result } = duet();
    assert.ok(host.cards[0].info.notes.includes(TEMPO_GOAL.door), 'the first card says what to do');
    play('WRWLL');
    assert.equal(flow.hud().hands.get('0/1'), 'ring', 'the plate is waiting for somebody');
    play('WRR');
    assert.match(host.toasts.at(-1), /^Handoff landed: Role A, then Role B, both on the pulse$/);
    assert.equal(flow.hud().hands.get('0/1'), 'landed');
    assert.equal(flow.hud().hands.get('1/2'), 'landed');
    play('RR');
    assert.equal(host.solves[0].handoff, true);
    assert.deepEqual(result().handoff, { together: true, line: 'Role A put the plate down and Role B went through its door, both on the pulse.', landed: 1, total: 1, again: null, missed: [] });
    const rung = host.music$.filter(({ replay }) => replay).map(({ notes }) => notes.filter(({ voice, len }) => voice.endsWith('!') && len > 1).map(({ part }) => part));
    assert.deepEqual(rung, [[], [], ['clarinet', 'pluck'], [], []]);
  });

  test('missed: the card names the role, how far off it was, and offers that take again', () => {
    const { flow, host, play, result } = duet();
    play('WRWLL');
    play('WRRRR', ['in', 'in', 160]);
    assert.match(host.toasts.at(-1), /^Handoff missed: Role B was 160 ms late through the door \(beat 3\)/);
    assert.equal('handoff' in host.solves[0], false);
    assert.deepEqual(result().handoff, { together: false, line: 'Role B was 160 ms late through the door (beat 3).', landed: 0, total: 1, again: { role: 1, letter: 'B' }, missed: [{ role: 1, letter: 'B' }] });
    flow.cardAction('amend1');
    assert.deepEqual([flow.phase, flow.session.liveRole, flow.session.scripts], ['play', 1, ['WRWLL', '']]);
    play('WRRRR');
    assert.equal(host.solves[1].handoff, true);
  });

  test('an earlier role can be recorded again from the result card, and the other keeps its marks', () => {
    const { flow, host, play, result } = duet();
    play('WRWLL', ['in', -200]);
    play('WRRRR');
    const { handoff } = result();
    assert.deepEqual(handoff, { together: false, line: 'Role A was 200 ms early onto the plate (beat 2).', landed: 0, total: 1, again: { role: 0, letter: 'A' }, missed: [{ role: 0, letter: 'A' }] });
    flow.cardAction('amend0');
    assert.equal(flow.session.liveRole, 0);
    play('WRWLL');
    assert.equal(host.solves[1].handoff, true);
    assert.equal(result().tempo.inTime, 10);
  });

  test('a move with no mark was played without the pulse, and is said to be', () => {
    const { play, result } = duet();
    play('WRWLL', ['in', 'none']);
    play('WRRRR', ['in', 'in', -140]);
    assert.equal(result().handoff.line, 'Role A was played without the pulse onto the plate (beat 2). Role B was 140 ms early through the door (beat 3).');
  });

  test('a tape keeps time by itself: only the live role is asked', () => {
    const level = levels.find(({ id }) => id === 'a3s2');
    const pair = { kind: 'door', give: { role: 0, beat: 0 }, take: { role: 1, beat: 1 } };
    assert.equal(level.given.length, 1);
    const live = (mark) => (role) => (role ? [null, { mark, off: 130 }] : []);
    assert.deepEqual(missesOf(level, pair, live('in')), []);
    assert.deepEqual(missesOf(level, pair, live('off')).map(({ role }) => role), [1]);
  });

  test('all supplied solutions, played on the pulse, land it in all 20 scenes', () => {
    for (const { id, solution, given } of levels) {
      const { host, play } = duet({ id });
      for (const script of solution.slice(given.length)) play(script);
      assert.equal(host.solves[0]?.handoff ?? false, !WITHOUT.includes(id), id);
    }
  });
});

describe('with tempo off', () => {
  test('no goal, no rings, no line, no mark, and the save as it always was', () => {
    for (const { id, solution, given } of levels) {
      const { flow, host, play, result } = duet({ id, tempo: false });
      assert.ok(host.cards[0].info.notes.every((note) => !/tempo/i.test(note)));
      play('W');
      assert.equal('marks' in flow.progress(), false);
      flow.command('undo');
      for (const script of solution.slice(given.length)) play(script);
      assert.equal(flow.hud().hands.size, 0);
      assert.deepEqual(Object.keys(host.solves[0]).filter((key) => ['inTime', 'handoff'].includes(key)), []);
      assert.ok(host.toasts.every((text) => !/handoff/i.test(text)));
      assert.equal(result().handoff, null);
    }
  });
});

test('a landed handoff is kept with the scene, and a later plain solve does not take it away', () => {
  const landed = recordSolve(defaultSave(), 'a1s2', { clean: true, handoff: true }, 6);
  const later = recordSolve(landed, 'a1s2', { clean: true }, 6);
  assert.equal(parseSave(serialiseSave(later), ['a1s2']).solved.a1s2.handoff, true);
  assert.equal('handoff' in recordSolve(defaultSave(), 'a1s2', { clean: true }, 6).solved.a1s2, false);
});
