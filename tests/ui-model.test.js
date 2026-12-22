import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { createSession, replayFrames } from '../src/core/session.js';
import {
  beatTrackModel, escapeHtml, groupByAct, hintFor, keyToCommand, nextSceneIndex, pickAttractScene,
  roman, runSummary, sceneLabel, swipeDirection, unlockedFlags,
} from '../src/ui/model.js';

test('keyToCommand maps the keys of PRD section 6', () => {
  assert.equal(keyToCommand('ArrowUp'), 'U');
  assert.equal(keyToCommand('w'), 'U');
  assert.equal(keyToCommand('S'), 'D');
  assert.equal(keyToCommand('ArrowLeft'), 'L');
  assert.equal(keyToCommand('d'), 'R');
  assert.equal(keyToCommand(' '), 'W');
  assert.equal(keyToCommand('z'), 'undo');
  assert.equal(keyToCommand('Backspace'), 'undo');
  assert.equal(keyToCommand('R'), 'retake');
  assert.equal(keyToCommand('p'), 'prev');
  assert.equal(keyToCommand('h'), 'hold');
  assert.equal(keyToCommand('Enter'), 'continue');
  assert.equal(keyToCommand('Escape'), 'menu');
  assert.equal(keyToCommand('m'), 'mute');
  assert.equal(keyToCommand('t'), 'tapes');
  assert.equal(keyToCommand('g'), 'paths');
  assert.equal(keyToCommand('q'), null);
  assert.equal(keyToCommand(undefined), null);
});

test('F31: letter keys follow the physical key, whatever the layout prints on it', () => {
  // AZERTY: the key in the W position types "z", the key in the A position types "q".
  assert.equal(keyToCommand('z', 'KeyW'), 'U');
  assert.equal(keyToCommand('q', 'KeyA'), 'L');
  assert.equal(keyToCommand('w', 'KeyZ'), 'undo');
  assert.equal(keyToCommand('a', 'KeyQ'), null);
  assert.equal(keyToCommand('t', 'KeyT'), 'tapes');
  assert.equal(keyToCommand('ArrowUp', 'ArrowUp'), 'U');
  assert.equal(keyToCommand(' ', 'Space'), 'W');
  assert.equal(keyToCommand('Enter', 'Enter'), 'continue');
  assert.equal(keyToCommand(undefined, 'Digit1'), null);
});

test('escapeHtml and pickAttractScene', () => {
  assert.equal(escapeHtml(`<b a="1">Tom & 'Jerry'</b>`), '&lt;b a=&quot;1&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/b&gt;');
  assert.equal(pickAttractScene([]), -1);
  assert.equal(pickAttractScene([{ roles: 4, solution: null }]), -1);
  const levels = [{ roles: 1, solution: ['W'] }, { roles: 3, solution: ['W'] }, { roles: 2, solution: ['W'] }, { roles: 3, solution: ['W'] }, { roles: 4, solution: null }];
  assert.equal(pickAttractScene(levels), 3, 'the last scene with the most roles');
});

test('swipeDirection tells swipes, taps and ambiguous drags apart', () => {
  assert.equal(swipeDirection(40, 5, 120), 'R');
  assert.equal(swipeDirection(-40, 12, 120), 'L');
  assert.equal(swipeDirection(6, -60, 200), 'U');
  assert.equal(swipeDirection(-10, 33, 200), 'D');
  assert.equal(swipeDirection(2, -3, 90), 'W', 'a tap waits');
  assert.equal(swipeDirection(0, 0, 900), null, 'a long press is nothing');
  assert.equal(swipeDirection(14, 3, 100), null, 'too short to be a swipe, too long to be a tap');
  assert.equal(swipeDirection(30, 30, 100), 'R', 'ties go to the horizontal axis');
  assert.equal(swipeDirection(50, 0, 100, { threshold: 80 }), null);
});

test('beatTrackModel shows recorded, live and waiting rows', () => {
  const level = parseLevel({ id: 't', beats: 5, map: ['#######', '#1.A.x#', '#2a####', '#3....#', '#######'] });
  const session = createSession(level);
  for (const a of 'RRRRW') session.act(a);
  session.nextTake();
  session.act('W');
  session.act('W');
  const rows = beatTrackModel({
    roles: level.roles, beats: level.beats, liveRole: session.liveRole,
    recorded: session.recorded, live: session.live, events: session.events,
  });
  assert.deepEqual(rows.map((r) => r.status), ['recorded', 'live', 'waiting']);
  // Role 1 walked into the closed door on beats 2 and 3 of the take so far: one flub seen.
  assert.deepEqual(rows[0].cells.map((c) => c.kind), ['move', 'flub', 'move', 'move', 'wait']);
  assert.deepEqual(rows[0].cells.map((c) => c.played), [true, true, false, false, false]);
  assert.deepEqual(rows[1].cells.map((c) => c.kind), ['wait', 'wait', 'empty', 'empty', 'empty']);
  assert.deepEqual(rows[1].cells.map((c) => c.now), [false, false, true, false, false]);
  assert.ok(rows[2].cells.every((c) => c.kind === 'empty' && !c.now && !c.played));
});

test('beatTrackModel marks a live bump and follows an explicit playhead', () => {
  const level = parseLevel({ id: 't', beats: 4, map: ['####', '#1x#', '####'] });
  const session = createSession(level);
  session.act('L');
  session.act('R');
  const rows = beatTrackModel({
    roles: 1, beats: 4, liveRole: 0, recorded: [], live: session.live, events: session.events,
  });
  assert.deepEqual(rows[0].cells.map((c) => c.kind), ['bump', 'move', 'empty', 'empty']);
  const replay = replayFrames(level, ['LRWW']);
  const all = beatTrackModel({ roles: 1, beats: 4, liveRole: -1, recorded: ['LRWW'], events: replay.events, playhead: 1 });
  assert.equal(all[0].status, 'recorded');
  assert.deepEqual(all[0].cells.map((c) => c.played), [true, false, false, false]);
  assert.deepEqual(all[0].cells.map((c) => c.now), [false, true, false, false]);
});

test('scenes unlock one at a time, or all at once', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(unlockedFlags(ids, {}), [true, false, false, false]);
  assert.deepEqual(unlockedFlags(ids, { a: {} }), [true, true, false, false]);
  assert.deepEqual(unlockedFlags(ids, { a: {}, c: {} }), [true, true, true, true]);
  assert.deepEqual(unlockedFlags(ids, {}, true), [true, true, true, true]);
  assert.equal(nextSceneIndex(ids, {}), 0);
  assert.equal(nextSceneIndex(ids, { a: {} }), 1);
  assert.equal(nextSceneIndex(ids, { a: {}, b: {}, c: {}, d: {} }), 0);
  assert.equal(nextSceneIndex(ids, { b: {} }, true), 0);
});

test('acts, labels and numerals', () => {
  const levels = [{ act: 1 }, { act: 1 }, { act: 2 }, { act: 3 }, { act: 2 }];
  const groups = groupByAct(levels);
  assert.deepEqual(groups.map((g) => g.act), [1, 2, 3]);
  assert.deepEqual(groups[1].scenes.map((s) => [s.index, s.number]), [[2, 1], [4, 2]]);
  assert.equal(sceneLabel(levels, 4), 'Act II · Scene 2');
  assert.equal(sceneLabel(levels, 9), '');
  assert.equal(roman(3), 'III');
  assert.equal(roman(42), '42');
});

test('hintFor prefers the hint and falls back to the direction', () => {
  assert.equal(hintFor({ direction: 'Walk.' }), 'Walk.');
  assert.equal(hintFor({ direction: 'Walk.', hint: 'Use the arrows.' }), 'Use the arrows.');
  assert.equal(hintFor({ direction: 'Walk.', hint: '' }), 'Walk.');
  assert.equal(hintFor({ hint: 7 }), '');
});

test('runSummary reads naturally', () => {
  assert.equal(runSummary({ steps: 1, par: 4, flubs: 0 }), '1 step (par 4) · no flubs');
  assert.equal(runSummary({ steps: 9, par: null, flubs: 1 }), '9 steps · 1 flub');
  assert.equal(runSummary({ steps: 9, par: 8, flubs: 2 }), '9 steps (par 8) · 2 flubs');
});
