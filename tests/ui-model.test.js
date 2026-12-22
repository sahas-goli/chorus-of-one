import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { createSession, replayFrames } from '../src/core/session.js';
import {
  ACTS, NUDGE_AFTER, SKIP_AFTER, actCardFor, beatTrackModel, escapeHtml, finaleLength, finaleLine, finaleMoment, groupByAct, helpOffer, hintFor,
  keyToCommand, nextSceneIndex, nudgesOf, pickAttractScene, placeClear, resumeIndex, roman, runSummary, sceneLabel, statusLine, swipeDirection, unlockedFlags,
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

test('W01 and W07: 1 to 4 pick a role to re-record, X hides the nudge', () => {
  assert.deepEqual(['1', '2', '3', '4'].map((key) => keyToCommand(key)), ['amend0', 'amend1', 'amend2', 'amend3']);
  assert.equal(keyToCommand('1', 'Digit1'), 'amend0');
  assert.equal(keyToCommand('3', 'Numpad3'), 'amend2');
  assert.equal(keyToCommand('5'), null);
  assert.equal(keyToCommand('0'), null);
  assert.equal(keyToCommand('x'), 'hide-nudge');
  assert.equal(keyToCommand('X', 'KeyX'), 'hide-nudge');
});

test('W08: placeClear keeps a card off the actors, on the stage when it can and inside the window always', () => {
  const stage = { left: 0, top: 0, right: 800, bottom: 600 };
  const base = { w: 400, h: 200, vw: 1200, vh: 600, stage };
  const hits = (spot, r, w = 400, h = 200) => r.left < spot.left + w && r.right > spot.left && r.top < spot.top + h && r.bottom > spot.top;
  // Nobody in the way: the middle of the stage.
  assert.deepEqual(placeClear({ ...base, avoid: [] }), { left: 200, top: 200, clear: true });
  const corner = [{ left: 20, top: 20, right: 80, bottom: 90 }];
  assert.deepEqual(placeClear({ ...base, avoid: corner }), { left: 200, top: 200, clear: true });
  // An actor in the middle: the card moves, stays on the stage and covers nobody.
  const middle = [{ left: 380, top: 260, right: 440, bottom: 340 }];
  const moved = placeClear({ ...base, avoid: middle });
  assert.equal(moved.clear, true);
  assert.equal(hits(moved, middle[0]), false);
  assert.ok(moved.left >= 8 && moved.left + 400 <= 800 && moved.top >= 8 && moved.top + 200 <= 600 - 8, JSON.stringify(moved));
  // Actors across the whole stage (a phone): the card leaves the stage rather than cover one.
  const phone = { w: 370, h: 300, vw: 390, vh: 844, stage: { left: 8, top: 90, right: 382, bottom: 560 } };
  const row = [0, 1, 2, 3].map((i) => ({ left: 30 + i * 80, top: 280, right: 90 + i * 80, bottom: 370 }));
  const below = placeClear({ ...phone, avoid: row });
  assert.equal(below.clear, true);
  assert.ok(row.every((r) => !hits(below, r, 370, 300)));
  assert.ok(below.top >= 370 && below.top + 300 <= 844 - 8, JSON.stringify(below));
  assert.ok(below.top < 400, 'as near the stage as it can be');
  // Nowhere is clear: the middle, and it says so.
  const everywhere = [{ left: 0, top: 0, right: 1200, bottom: 600 }];
  assert.deepEqual(placeClear({ ...base, avoid: everywhere }), { left: 200, top: 200, clear: false });
  // A card larger than the window is still pinned to its edge.
  assert.deepEqual(placeClear({ w: 500, h: 900, vw: 390, vh: 844, stage: phone.stage, avoid: [] }), { left: 8, top: 8, clear: true });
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
  // Role A of two, alone on stage: a blocked move is a bump.
  const pair = createSession(parseLevel({ id: 'p', beats: 4, map: ['####', '#1x#', '#2x#', '####'] }));
  pair.act('L');
  pair.act('R');
  const rows = beatTrackModel({
    roles: 1, beats: 4, liveRole: 0, recorded: [], live: pair.live, events: pair.events,
  });
  assert.deepEqual(rows[0].cells.map((c) => c.kind), ['bump', 'move', 'empty', 'empty']);
  // The whole cast on stage (here a cast of one): the same move is a flub (X05).
  const session = createSession(level);
  session.act('L');
  session.act('R');
  const whole = beatTrackModel({ roles: 1, beats: 4, liveRole: 0, recorded: [], live: session.live, events: session.events });
  assert.deepEqual(whole[0].cells.map((c) => c.kind), ['flub', 'move', 'empty', 'empty']);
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

test('V08: only the first scene of a later act has a title card', () => {
  const levels = [{ act: 1 }, { act: 1 }, { act: 2 }, { act: 3 }, { act: 2 }, { act: 4 }];
  assert.equal(actCardFor(levels, 0), null, 'the first act has none');
  assert.equal(actCardFor(levels, 1), null);
  assert.deepEqual(actCardFor(levels, 2), { label: 'Act II', name: 'Props', line: ACTS[2].line });
  assert.deepEqual(actCardFor(levels, 3), { label: 'Act III', name: 'Tapes', line: ACTS[3].line });
  assert.equal(actCardFor(levels, 4), null, 'not the second scene of an act');
  assert.equal(actCardFor(levels, 5), null, 'an act without a name has no card');
  assert.equal(actCardFor(levels, 9), null);
  for (const act of Object.values(ACTS)) {
    assert.match(act.name, /^[A-Z][a-z]+$/);
    assert.match(act.line, /^[A-Z].*\.$/);
  }
});

test('V02: a status line can only wrap at its separators', () => {
  assert.equal(statusLine([]), '');
  assert.equal(statusLine(['Beat 1/7']), '<span class="seg">Beat 1/7</span>');
  assert.equal(
    statusLine(['<b>Take 1</b> of 2', '', 'Role B', null, '2 flubs']),
    '<span class="seg"><b>Take 1</b> of 2 ·</span> <span class="seg">Role B ·</span> <span class="seg">2 flubs</span>',
  );
  // No text is left outside a part, and the visible text is unchanged.
  const html = statusLine(['Beat 7/13', 'Your moves 10', 'Par 13', '2 flubs']);
  assert.equal(html.replace(/<span class="seg">[^<]*<\/span>/g, '').trim(), '');
  assert.equal(html.replace(/<[^>]+>/g, ''), 'Beat 7/13 · Your moves 10 · Par 13 · 2 flubs');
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
  assert.equal(runSummary({ steps: 1, par: 4, flubs: 0 }), '1 move (par 4) · no flubs');
  assert.equal(runSummary({ steps: 9, par: null, flubs: 1 }), '9 moves · 1 flub');
  assert.equal(runSummary({ steps: 9, par: 8, flubs: 2 }), '9 moves (par 8) · 2 flubs');
});

test('N asks for a nudge, on any keyboard layout', () => {
  assert.equal(keyToCommand('n'), 'nudge');
  assert.equal(keyToCommand('N'), 'nudge');
  assert.equal(keyToCommand('b', 'KeyN'), 'nudge');
});

test('a skipped scene opens the next one but still counts as unsolved', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(unlockedFlags(ids, {}, false, { a: true }), [true, true, false, false]);
  assert.deepEqual(unlockedFlags(ids, { a: {} }, false, { b: true }), [true, true, true, false]);
  // Play goes to the first scene that is neither solved nor skipped...
  assert.equal(nextSceneIndex(ids, {}, false, { a: true }), 1);
  assert.equal(nextSceneIndex(ids, { b: {} }, false, { a: true }), 2);
  // ...and back to a skipped one once everything else is done.
  assert.equal(nextSceneIndex(ids, { b: {}, c: {}, d: {} }, false, { a: true }), 0);
  assert.equal(nextSceneIndex(ids, { a: {}, c: {}, d: {} }, false, { b: true }), 1);
  assert.equal(nextSceneIndex(ids, { a: {}, b: {}, c: {}, d: {} }, false, {}), 0);
});

test('helpOffer: a nudge after two failed curtains, the skip after four', () => {
  assert.equal(NUDGE_AFTER, 2);
  assert.equal(SKIP_AFTER, 4);
  assert.deepEqual(helpOffer(0, 2), { nudge: false, more: false, skip: false });
  assert.deepEqual(helpOffer(1, 2), { nudge: false, more: false, skip: false });
  assert.deepEqual(helpOffer(2, 2), { nudge: true, more: true, skip: false });
  assert.deepEqual(helpOffer(3, 2, 1), { nudge: true, more: true, skip: false });
  assert.deepEqual(helpOffer(3, 2, 2), { nudge: true, more: false, skip: false });
  assert.deepEqual(helpOffer(4, 2, 2), { nudge: true, more: false, skip: true });
  assert.deepEqual(helpOffer(9, 0), { nudge: false, more: false, skip: true }, 'no nudges to give, but the skip stands');
});

test('nudgesOf and the touch hint', () => {
  assert.deepEqual(nudgesOf({ nudge: 'one', nudge2: 'two' }), ['one', 'two']);
  assert.deepEqual(nudgesOf({ nudge: 'one' }), ['one']);
  assert.deepEqual(nudgesOf({ nudge2: 7 }), []);
  const def = { direction: 'Walk.', hint: 'Arrow keys move.', hintTouch: 'Swipe to move.' };
  assert.equal(hintFor(def), 'Arrow keys move.');
  assert.equal(hintFor(def, true), 'Swipe to move.');
  assert.equal(hintFor({ direction: 'Walk.', hint: 'Doors open.' }, true), 'Doors open.');
  assert.equal(hintFor({ direction: 'Walk.' }, true), 'Walk.');
});

test('finaleMoment: the cast walks on from both wings, bows twice and comes to rest', () => {
  const length = finaleLength(4);
  assert.ok(length > 4000 && length < 9000, 'short enough to sit through');
  const start = finaleMoment(0, 4);
  assert.equal(start.curtain, 0);
  assert.equal(start.done, false);
  assert.equal(start.line, false);
  assert.equal(start.applause, 0);
  assert.deepEqual(start.actors.map((a) => a.x < 0 || a.x > 1), [true, true, true, true], 'everybody starts in the wings');
  assert.deepEqual(start.actors.map((a) => a.x < 0.5), [true, true, false, false], 'two from each side');
  assert.equal(finaleMoment(-50, 4).curtain, 0);
  const walking = finaleMoment(1200, 4);
  assert.equal(walking.curtain, 1);
  assert.ok(walking.actors.some((a) => a.walking > 0 && a.walking < 1));
  assert.deepEqual(walking.actors.map((a) => a.facing), ['R', 'R', 'L', 'L']);
  assert.ok(walking.actors.every((a) => a.bow === 0));
  const bowing = finaleMoment(3100 + 450, 4);
  assert.ok(bowing.actors.every((a) => a.bow > 0.9 && a.walking === -1 && a.facing === 'D'), 'one bow, all together');
  assert.deepEqual(bowing.actors.map((a) => Number(a.x.toFixed(2))), [0.2, 0.4, 0.6, 0.8], 'in a line across the stage');
  assert.ok(bowing.applause > 0 && bowing.party >= 0 && bowing.line);
  assert.equal(finaleMoment(3100 + 900, 4).actors[0].bow < 0.01, true, 'upright between the bows');
  assert.ok(finaleMoment(3100 + 1350, 4).actors[0].bow > 0.9, 'and down again');
  const end = finaleMoment(length, 4);
  assert.equal(end.done, true);
  assert.ok(end.actors.every((a) => a.bow === 0));
  assert.equal(finaleMoment(length + 60000, 4).applause, 0, 'the applause dies away');
  assert.equal(finaleMoment(100, 3).actors.length, 3);
});

test('finaleMoment with reduced motion is one finished still', () => {
  assert.equal(finaleLength(4, true), 0);
  const still = finaleMoment(0, 4, true);
  assert.deepEqual(still, finaleMoment(9999, 4, true));
  assert.equal(still.done, true);
  assert.equal(still.line, true);
  assert.equal(still.curtain, 1);
  assert.equal(still.party, -1, 'no confetti');
  assert.ok(still.actors.every((a) => a.bow === 0 && a.walking === -1 && a.x > 0 && a.x < 1));
});

test('finaleLine counts the ribbons and owns up to skipped scenes', () => {
  assert.equal(finaleLine({ ribbons: 40, ribbonTotal: 40, solved: 20, total: 20 }), 'Every part played and all 40 ribbons won. A full house, on its feet.');
  assert.equal(finaleLine({ ribbons: 31, ribbonTotal: 40, solved: 20, total: 20 }), 'Every part played, and 31 of 40 ribbons won. The rest are still on offer.');
  assert.equal(finaleLine({ ribbons: 32, ribbonTotal: 33, solved: 20, total: 20 }), 'Every part played, and 32 of 33 ribbons won. The last one is still on offer.', 'R05');
  assert.match(finaleLine({ ribbons: 30, ribbonTotal: 40, solved: 19, total: 20 }), /30 of 40 ribbons\. One scene is still waiting to be solved\./);
  assert.match(finaleLine({ ribbons: 10, ribbonTotal: 40, solved: 17, total: 20 }), /3 scenes are still waiting/);
});

test('R06: a saved rehearsal decides where the title button leads, if its scene is open', () => {
  const ids = ['a', 'b', 'c'];
  const all = [true, true, true];
  assert.equal(resumeIndex(ids, { id: 'c', recorded: [], live: 'R' }, all), 2);
  assert.equal(resumeIndex(ids, { id: 'c' }, [true, true, false]), -1, 'a locked scene is not offered');
  assert.equal(resumeIndex(ids, null, all), -1);
  assert.equal(resumeIndex(ids, undefined, all), -1);
  assert.equal(resumeIndex(ids, { id: 'gone' }, all), -1);
  assert.equal(resumeIndex(ids, {}, all), -1);
});
