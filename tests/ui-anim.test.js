import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { createSession } from '../src/core/session.js';
import { StageAnimator, clamp, easeInOutCubic, easeOutCubic, lerp, progress } from '../src/ui/anim.js';

const level = parseLevel({ id: 'a', beats: 6, map: ['######', '#1oAx#', '#2a..#', '######'] });

test('easing helpers stay in range', () => {
  assert.equal(clamp(2), 1);
  assert.equal(clamp(-1), 0);
  assert.equal(lerp(2, 4, 0.5), 3);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(progress(50, 0, 100), 0.5);
  assert.equal(progress(50, 0, 0), 1, 'a zero-length tween is already finished');
  assert.equal(progress(500, 0, 100), 1);
});

test('the animator eases towards the session state and ends exactly on it', () => {
  const session = createSession(level);
  const animator = new StageAnimator();
  animator.snap(level, session.state, 0);
  assert.deepEqual(animator.sample(0).actors.map((a) => [a.x, a.y]), [[1, 1]]);
  const events = session.act('D');
  animator.transition(level, session.state, events, 1000, 100);
  const mid = animator.sample(1050).actors[0];
  assert.ok(mid.y > 1 && mid.y < 2, 'half way down');
  assert.ok(mid.moving > 0 && mid.moving < 1);
  assert.ok(animator.busy(1050));
  const end = animator.sample(1100).actors[0];
  assert.deepEqual([end.x, end.y, end.moving, end.facing], [1, 2, -1, 'D']);
  assert.ok(!animator.busy(1100));
});

test('a new action mid-tween starts from where things are drawn; dur 0 snaps', () => {
  const session = createSession(level);
  const animator = new StageAnimator();
  animator.snap(level, session.state, 0);
  animator.transition(level, (session.act('D'), session.state), session.lastEvents, 0, 100);
  animator.transition(level, (session.act('R'), session.state), session.lastEvents, 50, 100);
  const start = animator.sample(50).actors[0];
  assert.ok(start.y > 1 && start.y < 2 && start.x === 1);
  session.undo();
  animator.transition(level, session.state, [], 60, 0);
  const snapped = animator.sample(60).actors[0];
  assert.deepEqual([snapped.x, snapped.y], [1, 2]);
});

test('bumps nudge, flubs pop a bang, doors and crates tween', () => {
  const first = createSession(level);
  const animator = new StageAnimator();
  animator.snap(level, first.state, 0);
  // Live bump into the wall above.
  animator.transition(level, (first.act('U'), first.state), first.lastEvents, 0, 140);
  const bump = animator.sample(80).actors[0];
  assert.ok(bump.y < 1, 'nudged towards the wall');
  assert.equal(bump.bang, -1);
  assert.equal(animator.sample(400).actors[0].y, 1, 'and back');

  // Role 1 pushes the crate into the closed door: blocked. Recorded, it flubs in take 2.
  const session = createSession(level, { recorded: ['RWWWWW'], live: '' });
  animator.snap(level, session.state, 0);
  assert.equal(animator.sample(0).doors.get('3,1'), 0);
  const events = session.act('R');
  assert.ok(events.some((e) => e.type === 'flub' && e.role === 0));
  assert.ok(events.some((e) => e.type === 'door' && e.open));
  animator.transition(level, session.state, events, 1000, 140);
  const flubbed = animator.sample(1100).actors[0];
  assert.ok(flubbed.bang >= 0 && flubbed.bang < 1);
  assert.ok(flubbed.x > 1, 'lurches at the crate');
  const door = animator.sample(1100).doors.get('3,1');
  assert.ok(door > 0 && door < 1, 'door is part way open');
  assert.equal(animator.sample(2000).doors.get('3,1'), 1);
  assert.equal(animator.sample(2000).actors[0].bang, -1);
  assert.deepEqual(animator.sample(2000).crates, [{ x: 2, y: 1 }]);
});

test('a change in the cast snaps instead of tweening', () => {
  const session = createSession(level);
  const animator = new StageAnimator();
  animator.snap(level, session.state, 0);
  session.hold();
  session.nextTake();
  animator.transition(level, session.state, [], 10, 140);
  assert.equal(animator.sample(10).actors.length, 2);
  assert.deepEqual(animator.sample(10).actors.map((a) => [a.x, a.y]), [[1, 1], [1, 2]]);
});
