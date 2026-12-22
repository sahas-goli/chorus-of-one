import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY, createStore, defaultSave, parseSave, progressSummary, recordSolve, serialiseSave,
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

test('progressSummary counts scenes and ribbons', () => {
  let save = defaultSave();
  save = recordSolve(save, 'a', { clean: true, brisk: true }, 3);
  save = recordSolve(save, 'b', { improv: true, brisk: false }, 3);
  save = recordSolve(save, 'gone', { clean: true, brisk: true }, 3);
  const levels = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(progressSummary(save, levels), { solved: 2, total: 3, ribbons: 3, ribbonTotal: 6 });
});

test('createStore reads and writes one key and survives broken storage', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  const store = createStore(storage);
  assert.deepEqual(store.load(), defaultSave());
  const save = recordSolve(defaultSave(), 'x', { clean: true, brisk: true }, 2);
  assert.equal(store.save(save), true);
  assert.deepEqual([...map.keys()], [STORAGE_KEY]);
  assert.deepEqual(store.load(), save);
  store.clear();
  assert.equal(map.size, 0);

  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('denied'); },
  };
  const guarded = createStore(broken);
  assert.deepEqual(guarded.load(), defaultSave());
  assert.equal(guarded.save(save), false);
  assert.doesNotThrow(() => guarded.clear());
  const none = createStore(null);
  assert.deepEqual(none.load(), defaultSave());
  assert.equal(none.save(save), false);
  assert.doesNotThrow(() => none.clear());
});
