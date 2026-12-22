import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDoor, isPlate, isScript, parseLevel, tileAt } from '../src/core/level.js';
import * as fixtures from './fixtures/levels.js';

const base = (overrides = {}) => ({
  id: 'lvl',
  act: 2,
  title: 'Title',
  direction: 'Direction',
  beats: 6,
  par: 7,
  map: ['#######', '#1.aAx#', '#2oBbc#', '#C....#'],
  ...overrides,
});

test('parseLevel reads tiles, objects and metadata', () => {
  const level = parseLevel(base({ solution: ['RRRRRR', 'WWWWWW'] }));
  assert.equal(level.id, 'lvl');
  assert.equal(level.act, 2);
  assert.equal(level.title, 'Title');
  assert.equal(level.direction, 'Direction');
  assert.equal(level.beats, 6);
  assert.equal(level.par, 7);
  assert.equal(level.improv, false);
  assert.equal(level.width, 7);
  assert.equal(level.height, 4);
  assert.equal(level.roles, 2);
  assert.deepEqual(level.tiles[1], ['#', '.', '.', 'a', 'A', 'x', '#']);
  assert.deepEqual(level.tiles[2], ['#', '.', '.', 'B', 'b', 'c', '#']);
  assert.deepEqual(level.entrances, [[1, 1], [1, 2]]);
  assert.deepEqual(level.crates, [[2, 2]]);
  assert.deepEqual(level.marks, [[5, 1]]);
  assert.deepEqual(level.plates, [[3, 1, 'a'], [4, 2, 'b'], [5, 2, 'c']]);
  assert.deepEqual(level.doors, [[4, 1, 'a'], [3, 2, 'b'], [1, 3, 'c']]);
  assert.deepEqual(level.solution, ['RRRRRR', 'WWWWWW']);
});

test('parseLevel applies defaults for optional fields', () => {
  const level = parseLevel({ beats: 4, map: ['1x'] });
  assert.equal(level.id, '');
  assert.equal(level.act, 0);
  assert.equal(level.title, '');
  assert.equal(level.direction, '');
  assert.equal(level.par, null);
  assert.equal(level.improv, false);
  assert.equal(level.solution, null);
  assert.equal(parseLevel(base({ improv: true })).improv, true);
});

test('short rows are padded and spaces are walls', () => {
  const level = parseLevel(base({ map: ['#####', '#1 x', '##'] }));
  assert.equal(level.width, 5);
  assert.deepEqual(level.tiles, [
    ['#', '#', '#', '#', '#'],
    ['#', '.', '#', 'x', '#'],
    ['#', '#', '#', '#', '#'],
  ]);
});

test('entrances may appear in any map order but are stored by role', () => {
  const level = parseLevel(base({ map: ['3x2', '.1.'] }));
  assert.deepEqual(level.entrances, [[1, 1], [2, 0], [0, 0]]);
});

test('the parsed level is deeply frozen and does not alias the definition', () => {
  const def = base({ solution: ['RRRRRR', 'WWWWWW'] });
  const level = parseLevel(def);
  assert.ok(Object.isFrozen(level));
  assert.ok(Object.isFrozen(level.tiles[0]));
  assert.ok(Object.isFrozen(level.marks[0]));
  assert.throws(() => {
    level.tiles[1][1] = '#';
  }, TypeError);
  def.solution[0] = 'changed';
  assert.equal(level.solution[0], 'RRRRRR');
});

test('parsing is deterministic', () => {
  assert.deepEqual(parseLevel(base()), parseLevel(base()));
});

test('every fixture parses', () => {
  for (const def of Object.values(fixtures)) assert.equal(parseLevel(def).id, def.id);
});

const invalid = [
  ['a non-object definition', null, /must be an object/],
  ['a missing map', base({ map: undefined }), /Level "lvl": map must be a non-empty array/],
  ['an empty map', base({ map: [] }), /non-empty array/],
  ['non-string rows', base({ map: ['1x', 7] }), /array of strings/],
  ['empty rows', base({ map: ['', ''] }), /rows are empty/],
  ['a map that is too wide', base({ map: ['1x..........'] }), /12x1; the stage is at most 11x8/],
  ['a map that is too tall', base({ map: ['1', 'x', '.', '.', '.', '.', '.', '.', '.'] }), /1x9/],
  ['too few beats', base({ beats: 3 }), /beats must be an integer from 4 to 16, got 3/],
  ['too many beats', base({ beats: 17 }), /got 17/],
  ['fractional beats', base({ beats: 4.5 }), /got 4.5/],
  ['missing beats', base({ beats: undefined }), /got undefined/],
  ['a negative par', base({ par: -1 }), /par must be a non-negative integer, got -1/],
  ['a fractional par', base({ par: 1.5 }), /par must be/],
  ['an unknown character', base({ map: ['1x?'] }), /unknown character "\?" at column 2, row 0/],
  ['a fifth role', base({ map: ['1x5'] }), /unknown character "5"/],
  ['a lowercase d plate', base({ map: ['1xd'] }), /unknown character "d"/],
  ['a duplicate entrance', base({ map: ['1x1'] }), /entrance 1 appears more than once/],
  ['no entrance', base({ map: ['.x.'] }), /at least one entrance/],
  ['entrances not starting at 1', base({ map: ['2x.'] }), /numbered 1\.\.1 with no gaps; 1 is missing/],
  ['a gap in entrances', base({ map: ['1x3'] }), /numbered 1\.\.2 with no gaps; 2 is missing/],
  ['no mark', base({ map: ['1..'] }), /at least one mark/],
  ['more marks than roles', base({ map: ['1xx'] }), /2 marks cannot be covered by 1 role/],
  ['a solution that is not an array', base({ solution: 'RRRRRR' }), /one script per role \(2\)/],
  ['too few solution scripts', base({ solution: ['RRRRRR'] }), /one script per role \(2\)/],
  ['a solution script of the wrong length', base({ solution: ['RRRRRR', 'RR'] }), /script 2 has 2 actions; expected 6/],
  ['a solution script with bad actions', base({ solution: ['RRRRRX', 'WWWWWW'] }), /script 1 may only contain/],
  ['a non-string solution script', base({ solution: [null, 'WWWWWW'] }), /script 1 may only contain/],
  ['given that is not a list', base({ given: 'RRRRRR' }), /given must be an array of fewer than 2 scripts/],
  ['given for every role', base({ given: ['RRRRRR', 'WWWWWW'] }), /one role must be left to play/],
  ['a given script of the wrong length', base({ given: ['RR'] }), /given script 1 has 2 actions; expected 6/],
  ['a given script with bad actions', base({ given: ['RRRRR?'] }), /given script 1 may only contain/],
];

for (const [name, def, pattern] of invalid) {
  test(`parseLevel rejects ${name}`, () => {
    assert.throws(() => parseLevel(def), pattern);
  });
}

test('errors name the level, or "?" when it has no id', () => {
  assert.throws(() => parseLevel({ beats: 4, map: ['1'] }), /^Error: Level "\?": /);
});

test('tile queries', () => {
  const level = parseLevel(base());
  assert.equal(tileAt(level, 3, 1), 'a');
  assert.equal(tileAt(level, -1, 0), '#');
  assert.equal(tileAt(level, 0, -1), '#');
  assert.equal(tileAt(level, 7, 0), '#');
  assert.equal(tileAt(level, 0, 4), '#');
  assert.ok(isPlate('a') && isPlate('b') && isPlate('c'));
  assert.ok(!isPlate('A') && !isPlate('.') && !isPlate('x'));
  assert.ok(isDoor('A') && isDoor('B') && isDoor('C'));
  assert.ok(!isDoor('a') && !isDoor('#'));
  assert.ok(isScript('UDLRW') && isScript(''));
  assert.ok(!isScript('udlr') && !isScript(5) && !isScript('RX'));
});

test('given tapes are validated, copied and default to none', () => {
  assert.deepEqual(parseLevel(base()).given, []);
  assert.deepEqual(parseLevel(base({ given: null })).given, []);
  const given = ['RRRRRR'];
  const level = parseLevel(base({ given }));
  assert.deepEqual(level.given, ['RRRRRR']);
  assert.notEqual(level.given, given);
  assert.ok(Object.isFrozen(level.given));
});
