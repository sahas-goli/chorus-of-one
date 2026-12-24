import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/levels.js';
import {
  SAVE_VERSION, STORAGE_KEY, createStore, defaultSave, parseSave, progressSummary, recordSkip, recordSolve, serialiseSave, setHelp, setProgress,
} from '../src/ui/storage.js';

test('a save survives a round trip', () => {
  let save = defaultSave();
  save = recordSolve(save, 'one', { clean: true, brisk: false }, 7);
  save.settings.muted = true;
  save.settings.reducedMotion = false;
  assert.deepEqual(parseSave(serialiseSave(save)), save);
});

test('parseSave falls back to defaults on anything malformed', () => {
  for (const text of [null, undefined, '', 'not json', '[]', '42', '{"solved":7,"settings":"x"}']) {
    assert.deepEqual(parseSave(text), defaultSave());
  }
  const partial = parseSave('{"solved":{"a":{"clean":"yes","brisk":true,"steps":-3},"b":null},"settings":{"muted":1,"reducedMotion":true}}');
  assert.deepEqual(partial.solved, { a: { clean: false, improv: false, brisk: true, steps: null } });
  assert.equal(partial.settings.muted, false);
  assert.equal(partial.settings.reducedMotion, true);
  assert.equal(partial.settings.unlockAll, false);
});

test('F29: a newer save is not trusted, an unversioned one is read, unknown ids are dropped', () => {
  const body = { solved: { a: { clean: true }, gone: { clean: true }, constructor: { clean: true } }, settings: { muted: true } };
  assert.deepEqual(parseSave(JSON.stringify({ version: 99, ...body })), defaultSave());
  const old = parseSave(JSON.stringify(body));
  assert.deepEqual(Object.keys(old.solved).sort(), ['a', 'constructor', 'gone']);
  assert.equal(old.settings.muted, true);
  const pruned = parseSave(JSON.stringify({ version: 1, ...body, progress: { id: 'gone', recorded: [], live: 'R' } }), ['a', 'b']);
  assert.deepEqual(Object.keys(pruned.solved), ['a']);
  assert.equal(pruned.progress, null);
  const proto = parseSave('{"solved":{"__proto__":{"clean":true},"a":{"clean":true}}}');
  assert.deepEqual(Object.keys(proto.solved), ['a']);
  assert.equal(Object.getPrototypeOf(proto.solved), Object.prototype);
});

test('a version 1 save keeps its place: the old a3s8 (Curtain Call) is read as a3s10, and the new a3s8 is unplayed', () => {
  const ids = LEVELS.map((level) => level.id);
  const v1 = {
    version: 1,
    solved: { a2s6: { clean: true, brisk: true, steps: 21 }, a3s7: { improv: true, steps: 18 }, a3s8: { improv: true, brisk: true, steps: 23 } },
    skipped: { a3s8: true, a3s6: true },
    help: { a3s8: { fails: 3, shown: 1 } },
    progress: { id: 'a3s8', recorded: ['RRWWWRRWRRRDD'], live: 'WW' },
    settings: { muted: true },
  };
  const save = parseSave(JSON.stringify(v1), ids);
  assert.deepEqual(Object.keys(save.solved).sort(), ['a2s6', 'a3s10', 'a3s7']);
  assert.deepEqual(save.solved.a3s10, { clean: false, improv: true, brisk: true, steps: 23 });
  assert.equal(save.solved.a3s8, undefined, 'the new scene with the old id is not solved');
  assert.deepEqual(save.skipped, { a3s6: true }, 'a solved scene is not skipped, under either id');
  assert.deepEqual(save.help, { a3s10: { fails: 3, shown: 1 } });
  assert.deepEqual(save.progress, { id: 'a3s10', recorded: ['RRWWWRRWRRRDD'], live: 'WW' });
  assert.equal(save.settings.muted, true);
  // The saved rehearsal still fits the scene it was recorded in.
  const finale = LEVELS.find((level) => level.id === 'a3s10');
  assert.equal(finale.title, 'Curtain Call');
  assert.equal(save.progress.recorded[0].length, finale.beats);
  // A save with no version is as old as version 1; a skip and a count move with the scene too.
  const unversioned = parseSave(JSON.stringify({ skipped: { a3s8: true }, help: { a3s8: { fails: 2, shown: 0 } } }), ids);
  assert.deepEqual([unversioned.skipped, unversioned.help], [{ a3s10: true }, { a3s10: { fails: 2, shown: 0 } }]);
  // Written back, it is a version 2 save and is not renamed a second time.
  const again = parseSave(serialiseSave(save), ids);
  assert.deepEqual(again, save);
  assert.equal(JSON.parse(serialiseSave(save)).version, SAVE_VERSION);
  const fresh = parseSave(JSON.stringify({ version: 2, solved: { a3s8: { improv: true } } }), ids);
  assert.deepEqual(Object.keys(fresh.solved), ['a3s8'], 'a3s8 in a new save is the new scene');
  // The scenes an old save has never seen are open or locked like any others, and nothing is lost.
  const oldIds = [6, 6, 8].flatMap((size, act) => Array.from({ length: size }, (_, i) => `a${act + 1}s${i + 1}`));
  const every = Object.fromEntries(oldIds.map((id) => [id, { clean: true }]));
  const done = parseSave(JSON.stringify({ version: 1, solved: every }), ids);
  assert.equal(Object.keys(done.solved).length, 20);
  assert.deepEqual(ids.filter((id) => !done.solved[id]), ['a2s7', 'a2s8', 'a3s8', 'a3s9']);
});

test('F11: the rehearsal in progress is saved, read back and validated', () => {
  let save = setProgress(defaultSave(), 'a', { recorded: ['RRW'], live: 'R' });
  assert.deepEqual(save.progress, { id: 'a', recorded: ['RRW'], live: 'R' });
  assert.deepEqual(parseSave(serialiseSave(save), ['a']).progress, save.progress);
  save = setProgress(save, 'a', null);
  assert.equal(save.progress, null);
  assert.equal(parseSave(serialiseSave(save)).progress, null);
  for (const bad of [7, { id: 3, recorded: [], live: '' }, { id: 'a', recorded: 'RR', live: '' }, { id: 'a', recorded: [1], live: '' }, { id: 'a', recorded: [] }]) {
    assert.equal(parseSave(JSON.stringify({ progress: bad })).progress, null);
  }
  assert.equal(parseSave(serialiseSave({ ...defaultSave(), progress: undefined })).progress, null);
});

test('recordSolve keeps the best ribbons and fewest steps without mutating', () => {
  const start = defaultSave();
  const first = recordSolve(start, 's', { clean: false, brisk: true }, 12);
  assert.deepEqual(start.solved, {});
  const second = recordSolve(first, 's', { clean: true, brisk: false }, 15);
  assert.deepEqual(second.solved.s, { clean: true, improv: false, brisk: true, steps: 12 });
  const third = recordSolve(second, 's', { improv: true, brisk: false }, 9);
  assert.deepEqual(third.solved.s, { clean: true, improv: true, brisk: true, steps: 9 });
  assert.equal(recordSolve(start, 't', null).solved.t.steps, null);
});

test('W01: a rehearsal that stopped while one role was being re-recorded keeps that role', () => {
  const progress = { recorded: ['WWW', 'RRW', 'LLW'], live: 'R', amend: 0 };
  const save = setProgress(defaultSave(), 'a', progress);
  assert.deepEqual(save.progress, { id: 'a', ...progress });
  assert.notEqual(save.progress.recorded, progress.recorded);
  assert.deepEqual(parseSave(serialiseSave(save), ['a']).progress, save.progress);
  // Anything that is not a role number is dropped, and so the take reads as an ordinary one.
  for (const bad of [-1, 1.5, '0', null, {}]) {
    const raw = JSON.stringify({ version: 2, progress: { id: 'a', recorded: ['WWW'], live: '', amend: bad } });
    assert.deepEqual(parseSave(raw, ['a']).progress, { id: 'a', recorded: ['WWW'], live: '' });
  }
  assert.deepEqual(setProgress(save, 'a', { recorded: ['WWW'], live: '', amend: null }).progress, { id: 'a', recorded: ['WWW'], live: '' });
});

test('X02: the unfinished take set aside for a re-recording is kept with the rehearsal', () => {
  const progress = { recorded: ['WWW', 'RRW'], live: 'R', amend: 0, pending: 'LL' };
  const save = setProgress(defaultSave(), 'a', progress);
  assert.deepEqual(save.progress, { id: 'a', ...progress });
  assert.deepEqual(parseSave(serialiseSave(save), ['a']).progress, save.progress);
  for (const bad of ['', 7, null, ['L']]) {
    const raw = JSON.stringify({ version: 2, progress: { id: 'a', recorded: ['WWW'], live: '', amend: 0, pending: bad } });
    assert.deepEqual(parseSave(raw, ['a']).progress, { id: 'a', recorded: ['WWW'], live: '', amend: 0 });
    assert.deepEqual(setProgress(save, 'a', { recorded: ['WWW'], live: '', amend: 0, pending: bad }).progress, { id: 'a', recorded: ['WWW'], live: '', amend: 0 });
  }
});

test('progressSummary counts scenes and ribbons', () => {
  let save = defaultSave();
  save = recordSolve(save, 'a', { clean: true, brisk: true }, 3);
  save = recordSolve(save, 'b', { improv: true, brisk: false }, 3);
  save = recordSolve(save, 'gone', { clean: true, brisk: true }, 3);
  const levels = [{ id: 'a', par: 3 }, { id: 'b', par: 5 }, { id: 'c', par: 2 }];
  assert.deepEqual(progressSummary(save, levels), { solved: 2, skipped: 0, total: 3, ribbons: 3, ribbonTotal: 6 });
  // A scene without a par has only one ribbon to win.
  const single = [{ id: 'a', par: null }, { id: 'b' }, { id: 'c', par: 2 }];
  assert.deepEqual(progressSummary(save, single), { solved: 2, skipped: 0, total: 3, ribbons: 2, ribbonTotal: 4 });
});

test('createStore reads and writes one key and survives broken storage', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
  };
  const store = createStore(storage);
  assert.deepEqual(store.load(), defaultSave());
  const save = recordSolve(defaultSave(), 'x', { clean: true, brisk: true }, 2);
  assert.equal(store.save(save), true);
  assert.deepEqual([...map.keys()], [STORAGE_KEY]);
  assert.deepEqual(store.load(), save);
  assert.deepEqual(store.load(['other']).solved, {});

  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
  };
  const guarded = createStore(broken);
  assert.deepEqual(guarded.load(), defaultSave());
  assert.equal(guarded.save(save), false);
  const none = createStore(null);
  assert.deepEqual(none.load(), defaultSave());
  assert.equal(none.save(save), false);
});

test('PRD 4.7: a skipped scene is saved as skipped, not solved, until it is solved', () => {
  let save = recordSkip(defaultSave(), 'a');
  assert.deepEqual(save.skipped, { a: true });
  assert.deepEqual(save.solved, {});
  const back = parseSave(serialiseSave(save), ['a', 'b']);
  assert.deepEqual(back.skipped, { a: true }, 'the skip survives a reload');
  const levels = [{ id: 'a', par: 3 }, { id: 'b', par: 3 }];
  assert.deepEqual(progressSummary(back, levels), { solved: 0, skipped: 1, total: 2, ribbons: 0, ribbonTotal: 4 });
  // Solving it later clears the skip and the help count.
  save = setHelp(back, 'a', { fails: 4, shown: 2 });
  save = recordSolve(save, 'a', { clean: true, brisk: false }, 5);
  assert.deepEqual(save.skipped, {});
  assert.deepEqual(save.help, {});
  assert.deepEqual(progressSummary(save, levels), { solved: 1, skipped: 0, total: 2, ribbons: 1, ribbonTotal: 4 });
  // Skipping a scene that is already solved changes nothing.
  assert.equal(recordSkip(save, 'a'), save);
  // The input is never mutated.
  const start = defaultSave();
  recordSkip(start, 'z');
  setHelp(start, 'z', { fails: 1, shown: 0 });
  assert.deepEqual(start, defaultSave());
});

test('failed curtains and shown nudges are saved per scene and read back with care', () => {
  let save = setHelp(defaultSave(), 'a', { fails: 3, shown: 1 });
  save = setHelp(save, 'b', { fails: -2, shown: 'x' });
  assert.deepEqual(save.help, { a: { fails: 3, shown: 1 }, b: { fails: 0, shown: 0 } });
  assert.deepEqual(parseSave(serialiseSave(save), ['a', 'b']).help, save.help);
  const odd = parseSave(JSON.stringify({
    solved: { s: { clean: true } },
    skipped: { s: true, a: true, b: 'yes', gone: true, __proto__: true },
    help: { a: { fails: 2.5, shown: 1 }, b: null, gone: { fails: 9, shown: 9 }, c: { fails: 5000, shown: 2 } },
  }), ['a', 'b', 'c', 's']);
  assert.deepEqual(odd.skipped, { a: true }, 'only true, only known scenes, never a solved one');
  assert.deepEqual(odd.help, { a: { fails: 0, shown: 1 }, c: { fails: 999, shown: 2 } });
  assert.deepEqual(parseSave(JSON.stringify({ skipped: [1], help: 'no' })).skipped, {});
  // A save from before these fields existed reads as nothing skipped.
  const old = parseSave(JSON.stringify({ version: 1, solved: {}, progress: null, settings: {} }));
  assert.deepEqual([old.skipped, old.help], [{}, {}]);
  assert.deepEqual(setHelp({ ...defaultSave(), help: undefined }, 'a', null).help, { a: { fails: 0, shown: 0 } });
  assert.deepEqual(recordSkip({ ...defaultSave(), skipped: undefined }, 'a').skipped, { a: true });
});

test('music, effects and tempo are settings; a save from before them has music and effects on and tempo off', () => {
  const old = parseSave(JSON.stringify({ version: 2, solved: {}, settings: { muted: true } })).settings;
  assert.deepEqual([old.muted, old.music, old.effects, old.tempo], [true, true, true, false]);
  const save = defaultSave();
  Object.assign(save.settings, { music: false, effects: false, tempo: true });
  assert.deepEqual(parseSave(serialiseSave(save)).settings, save.settings);
  assert.equal(parseSave('{"version":2,"settings":{"music":"no","tempo":1}}').settings.music, true);
});

test('the mark for a scene played in time is kept beside the ribbons and never counted with them', () => {
  const plain = recordSolve(defaultSave(), 'a1s1', { clean: true, brisk: false }, 5);
  assert.equal('inTime' in plain.solved.a1s1, false);
  const timed = recordSolve(plain, 'a1s1', { clean: true, inTime: true }, 5);
  assert.equal(timed.solved.a1s1.inTime, true);
  assert.equal(recordSolve(timed, 'a1s1', { clean: true }, 5).solved.a1s1.inTime, true, 'a later plain run does not take it away');
  assert.deepEqual(parseSave(serialiseSave(timed)).solved, timed.solved);
  assert.deepEqual(progressSummary(timed, [{ id: 'a1s1', par: 5 }]), progressSummary(plain, [{ id: 'a1s1', par: 5 }]));
});
