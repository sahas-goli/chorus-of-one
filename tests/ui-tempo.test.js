/** "Play in tempo": the pulse and how a press is judged against it (src/ui/tempo.js). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPulse, streakOf, verdict, windowFor } from '../src/ui/tempo.js';

const started = (at = 1000, period = 600) => {
  const pulse = createPulse();
  pulse.start(at, period);
  return pulse;
};
// 'f' is a beat without a mark: played with tempo switched off, or filled in by Hold.
const marks = (text) => [...text].map((c) => ({ i: { mark: 'in' }, o: { mark: 'off' } })[c] ?? null);

describe('the pulse', () => {
  test('nothing is judged while no pulse runs', () => {
    const pulse = createPulse();
    assert.equal(pulse.running, false);
    assert.equal(pulse.press(500), null);
    assert.equal(pulse.level(500), 0);
    assert.equal(pulse.glow(500), 0);
    pulse.start(0, 600);
    assert.equal(pulse.running, true);
    pulse.stop();
    assert.equal(pulse.press(600), null);
  });

  test('the window is 120 ms either side at 100 beats a minute and grows with the beat', () => {
    assert.equal(windowFor(600), 120);
    assert.equal(windowFor(500), 100);
    for (const [late, mark] of [[0, 'in'], [115, 'in'], [-115, 'in'], [125, 'off'], [-125, 'off']]) {
      assert.equal(started().press(1600 + late).mark, mark, `${late} ms`);
    }
  });

  test('a steady player is in time, beat after beat, and knows how late each press was', () => {
    const pulse = started();
    assert.deepEqual(pulse.press(1640), { mark: 'in', off: 40 });
    for (let i = 2; i < 12; i += 1) assert.equal(pulse.press(1000 + i * 600 + (i % 2 ? 50 : -50)).mark, 'in');
  });

  test('a press between two ticks is off, and the pulse does not move for it', () => {
    const pulse = started();
    pulse.press(1600);
    assert.equal(pulse.press(1900).mark, 'off');
    assert.equal(pulse.press(2200).mark, 'in');
  });

  test('one press for a tick: mashing the keys does not keep time', () => {
    const pulse = started();
    const got = [];
    for (let at = 1600; at < 1600 + 600 * 4; at += 60) got.push(pulse.press(at).mark);
    assert.ok(got.filter((m) => m === 'in').length <= 5, got.join(' '));
    assert.ok(got.filter((m) => m === 'off').length > 30);
  });

  test('thinking does not stop the pulse: after a pause a press is judged against the same grid', () => {
    const pulse = started();
    pulse.press(1600);
    assert.deepEqual(pulse.press(9850), { mark: 'off', off: -150 });
    assert.equal(pulse.press(10600).mark, 'in', 'the grid is where it was');
    assert.equal(pulse.press(10600 + 600 * 5).mark, 'in', 'coming back on the pulse counts');
  });

  test('every second tick is still in time, and a rest changes nothing', () => {
    const pulse = started();
    pulse.press(1600);
    assert.equal(pulse.press(2800).mark, 'in');
    assert.equal(pulse.press(2800 + 900).mark, 'off', 'one and a half beats later');
    assert.equal(pulse.press(3700 + 1800).mark, 'off', 'and three beats after that, still between two ticks');
  });

  test('the pulse does not lean towards the player: a steady lag stays what it is', () => {
    const pulse = started();
    for (let i = 1; i <= 20; i += 1) assert.deepEqual(pulse.press(1000 + i * 600 + 90), { mark: 'in', off: 90 });
  });

  test('ticks: the next one, how loud and how bright', () => {
    const pulse = started();
    assert.equal(pulse.next(1000), 1600);
    assert.equal(pulse.next(1599), 1600);
    assert.equal(pulse.next(1601), 2200);
    assert.equal(pulse.level(1000 + 600 * 8), 1, 'full for the count-in and four beats more without a press');
    assert.ok(Math.abs(pulse.level(1000 + 600 * 10) - 0.9) < 1e-9);
    assert.equal(pulse.level(1000 + 600 * 12), 0.8, 'four fifths after four more');
    assert.equal(pulse.level(1000 + 600 * 800), 0.8, 'and never less');
    pulse.press(6400);
    assert.equal(pulse.level(6400), 1, 'and back with the next press');
    assert.equal(pulse.glow(6400), 1);
    assert.ok(pulse.glow(6700) < 0.2);
    assert.equal(pulse.glow(6900), 0);
  });
});

describe('judging a performance', () => {
  test('the running count: back to the last beat that was off, across beats without a mark', () => {
    assert.equal(streakOf([]), 0);
    assert.equal(streakOf(marks('iii')), 3);
    assert.equal(streakOf(marks('ioifi')), 2);
    assert.equal(streakOf(marks('iio')), 0);
    assert.equal(streakOf(marks('ii-')), 2, 'a beat that Hold filled in is not judged');
  });

  test('four of five judged beats earn the mark; beats without a mark are left out', () => {
    assert.deepEqual(verdict(marks('iiiio'), 'RRRRR'), { inTime: 4, judged: 5, short: 0, unjudged: 0, earned: true });
    assert.equal(verdict(marks('iiioo'), 'RRRRR').earned, false);
    assert.deepEqual(verdict(marks('fiiffi'), 'RRRRRR'), { inTime: 3, judged: 3, short: 0, unjudged: 3, earned: true });
  });

  test('a scene played with tempo off for nearly every beat has no tempo to judge', () => {
    assert.deepEqual(verdict(marks('fffffi'), 'RRRRRR'), { inTime: 1, judged: 1, short: 2, unjudged: 5, earned: false });
    assert.equal(verdict(marks('ffff'), 'RRRR'), null);
    assert.equal(verdict(marks('----'), 'RRRR'), null);
  });

  test('half of the moves must be judged, and waits are no moves (outside review, finding 5)', () => {
    assert.equal(verdict(marks('ffffiiii'), 'RRRRWWWW').short, 2, 'waiting in time does not stand in for moving in time');
    assert.equal(verdict(marks('ffffiiii'), 'RRRRWWWW').earned, false);
    assert.equal(verdict(marks('ffii----'), 'RRRRWWWW').earned, true, 'nor do waits that Hold filled in count against it');
    assert.equal(verdict(marks('iiii'), 'WWWW').short, 0, 'a take with no move in it has no half to reach');
  });

  test('the count-in: four ticks, gone with the first press', () => {
    const pulse = started();
    assert.deepEqual([1000, 1599, 1600, 2200, 3400, 3999, 4000].map((now) => pulse.countIn(now)), [0, 0, 1, 2, 4, 4, null]);
    const early = started();
    early.press(1600);
    assert.equal(early.countIn(1700), null);
  });
});
