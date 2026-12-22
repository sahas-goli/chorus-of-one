/**
 * Level parsing and static tile queries. Pure data, no browser or Node APIs.
 *
 * Map legend: '#' wall, '.' floor, 'x' mark, 'a' 'b' 'c' plates, 'A' 'B' 'C' doors,
 * 'o' crate, '1'..'4' role entrances (on floor), ' ' outside (treated as wall).
 */

export const MAX_WIDTH = 11;
export const MAX_HEIGHT = 8;
export const MIN_BEATS = 4;
export const MAX_BEATS = 16;
export const MAX_ROLES = 4;
export const COLOURS = Object.freeze(['a', 'b', 'c']);

const WALL = '#';
const FLOOR = '.';
const MARK = 'x';
const CRATE = 'o';
const SCRIPT_PATTERN = /^[UDLRW]*$/;

/**
 * @typedef {object} Level
 * @property {string} id
 * @property {number} act
 * @property {string} title
 * @property {string} direction
 * @property {number} beats   actions per take
 * @property {number|null} par   non-wait action budget for the Brisk ribbon
 * @property {boolean} improv   true when the scene can only be solved with a flub
 * @property {number} width
 * @property {number} height
 * @property {string[][]} tiles   tiles[y][x], one of '#', '.', 'x', 'a'..'c', 'A'..'C'
 * @property {[number, number][]} marks
 * @property {[number, number][]} crates   initial crate positions
 * @property {[number, number][]} entrances   entrances[role] for 0-based roles
 * @property {[number, number, string][]} plates   [x, y, colour]
 * @property {[number, number, string][]} doors   [x, y, colour]
 * @property {number} roles
 * @property {string[]|null} solution
 * @property {string[]} given   taped scripts of the leading roles, locked; [] for most scenes
 */

/**
 * True when the tile character is a pressure plate.
 * @param {string} tile
 * @returns {boolean}
 */
export function isPlate(tile) {
  return COLOURS.includes(tile);
}

/**
 * True when the tile character is a door.
 * @param {string} tile
 * @returns {boolean}
 */
export function isDoor(tile) {
  return tile === 'A' || tile === 'B' || tile === 'C';
}

/**
 * The tile at (x, y); anything outside the stage is a wall.
 * @param {Level} level
 * @param {number} x
 * @param {number} y
 * @returns {string}
 */
export function tileAt(level, x, y) {
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return WALL;
  return level.tiles[y][x];
}

/**
 * True when every character of the script is one of U, D, L, R, W.
 * @param {unknown} script
 * @returns {boolean}
 */
export function isScript(script) {
  return typeof script === 'string' && SCRIPT_PATTERN.test(script);
}

function fail(def, message) {
  const id = def && typeof def.id === 'string' ? def.id : '?';
  throw new Error(`Level "${id}": ${message}`);
}

function checkMapShape(def) {
  const { map } = def;
  if (!Array.isArray(map) || map.length === 0 || map.some((row) => typeof row !== 'string')) {
    fail(def, 'map must be a non-empty array of strings');
  }
  const width = Math.max(...map.map((row) => row.length));
  if (width === 0) fail(def, 'map rows are empty');
  if (width > MAX_WIDTH || map.length > MAX_HEIGHT) {
    fail(def, `map is ${width}x${map.length}; the stage is at most ${MAX_WIDTH}x${MAX_HEIGHT}`);
  }
  return width;
}

function checkBeats(def) {
  const { beats } = def;
  if (!Number.isInteger(beats) || beats < MIN_BEATS || beats > MAX_BEATS) {
    fail(def, `beats must be an integer from ${MIN_BEATS} to ${MAX_BEATS}, got ${beats}`);
  }
}

function checkPar(def) {
  const { par } = def;
  if (par === undefined || par === null) return null;
  if (!Number.isInteger(par) || par < 0) fail(def, `par must be a non-negative integer, got ${par}`);
  return par;
}

/** Reads the map into tiles and object lists; entrances are keyed by their digit for now. */
function scanMap(def, width) {
  const scan = { tiles: [], marks: [], crates: [], plates: [], doors: [], entranceByDigit: new Map() };
  def.map.forEach((row, y) => {
    const cells = [...row.padEnd(width, ' ')];
    scan.tiles.push(cells.map((ch, x) => scanCell(def, scan, ch, x, y)));
  });
  return scan;
}

function scanCell(def, scan, ch, x, y) {
  if (ch === ' ' || ch === WALL) return WALL;
  if (ch === FLOOR) return FLOOR;
  if (ch === MARK) {
    scan.marks.push([x, y]);
    return MARK;
  }
  if (ch === CRATE) {
    scan.crates.push([x, y]);
    return FLOOR;
  }
  if (isPlate(ch)) {
    scan.plates.push([x, y, ch]);
    return ch;
  }
  if (isDoor(ch)) {
    scan.doors.push([x, y, ch.toLowerCase()]);
    return ch;
  }
  if (ch >= '1' && ch <= String(MAX_ROLES)) {
    if (scan.entranceByDigit.has(ch)) fail(def, `entrance ${ch} appears more than once`);
    scan.entranceByDigit.set(ch, [x, y]);
    return FLOOR;
  }
  return fail(def, `unknown character ${JSON.stringify(ch)} at column ${x}, row ${y}`);
}

function orderEntrances(def, entranceByDigit) {
  const roles = entranceByDigit.size;
  if (roles === 0) fail(def, 'map needs at least one entrance (1)');
  const entrances = [];
  for (let n = 1; n <= roles; n += 1) {
    const at = entranceByDigit.get(String(n));
    if (!at) fail(def, `entrances must be numbered 1..${roles} with no gaps; ${n} is missing`);
    entrances.push(at);
  }
  return entrances;
}

function checkMarks(def, marks, roles) {
  if (marks.length === 0) fail(def, 'map needs at least one mark (x)');
  if (marks.length > roles) {
    fail(def, `${marks.length} marks cannot be covered by ${roles} role(s)`);
  }
}

function checkSolution(def, roles) {
  const { solution } = def;
  if (solution === undefined || solution === null) return null;
  if (!Array.isArray(solution) || solution.length !== roles) {
    fail(def, `solution needs exactly one script per role (${roles})`);
  }
  solution.forEach((script, role) => {
    if (!isScript(script)) fail(def, `solution script ${role + 1} may only contain U, D, L, R, W`);
    if (script.length !== def.beats) {
      fail(def, `solution script ${role + 1} has ${script.length} actions; expected ${def.beats}`);
    }
  });
  return [...solution];
}

/**
 * Taped scripts for the leading roles (PRD 4.5): full-length, well-formed, and at least
 * one role left for the player.
 */
function checkGiven(def, roles) {
  const { given } = def;
  if (given === undefined || given === null) return [];
  if (!Array.isArray(given) || given.length >= roles) {
    fail(def, `given must be an array of fewer than ${roles} scripts (one role must be left to play)`);
  }
  given.forEach((script, role) => {
    if (!isScript(script)) fail(def, `given script ${role + 1} may only contain U, D, L, R, W`);
    if (script.length !== def.beats) {
      fail(def, `given script ${role + 1} has ${script.length} actions; expected ${def.beats}`);
    }
  });
  return [...given];
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Validates a level definition and turns it into an immutable Level.
 * @param {object} def `{ id, act, title, direction, beats, par, improv?, given?, map, solution? }`
 * @returns {Level}
 * @throws {Error} with a message naming the level and the problem
 */
export function parseLevel(def) {
  if (def === null || typeof def !== 'object') throw new Error('Level definition must be an object');
  const width = checkMapShape(def);
  checkBeats(def);
  const par = checkPar(def);
  const scan = scanMap(def, width);
  const entrances = orderEntrances(def, scan.entranceByDigit);
  checkMarks(def, scan.marks, entrances.length);
  return deepFreeze({
    id: String(def.id ?? ''),
    act: def.act ?? 0,
    title: def.title ?? '',
    direction: def.direction ?? '',
    beats: def.beats,
    par,
    improv: Boolean(def.improv),
    width,
    height: def.map.length,
    tiles: scan.tiles,
    marks: scan.marks,
    crates: scan.crates,
    entrances,
    plates: scan.plates,
    doors: scan.doors,
    roles: entrances.length,
    solution: checkSolution(def, entrances.length),
    given: checkGiven(def, entrances.length),
  });
}
