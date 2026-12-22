/**
 * Pure helpers for the interface: key mapping, swipe detection, the beat-track model,
 * scene unlocking and labels. No browser APIs, so `node --test` can cover them.
 */

const KEY_COMMANDS = Object.freeze({
  arrowup: 'U', w: 'U',
  arrowdown: 'D', s: 'D',
  arrowleft: 'L', a: 'L',
  arrowright: 'R', d: 'R',
  ' ': 'W', spacebar: 'W',
  z: 'undo', backspace: 'undo',
  r: 'retake',
  p: 'prev',
  h: 'hold',
  t: 'tapes',
  g: 'paths',
  enter: 'continue',
  escape: 'menu', esc: 'menu',
  m: 'mute',
});

/** Letter keys by physical position, so WASD and Z sit in the same place on any layout. */
const CODE_COMMANDS = Object.freeze({
  KeyW: 'U', KeyA: 'L', KeyS: 'D', KeyD: 'R',
  KeyZ: 'undo', KeyR: 'retake', KeyP: 'prev', KeyH: 'hold', KeyT: 'tapes', KeyG: 'paths', KeyM: 'mute',
});

export const MOVES = Object.freeze(['U', 'D', 'L', 'R', 'W']);

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for use inside HTML. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * Maps a key press to a game command (PRD section 6), or null. Letter keys are matched on
 * `event.code` (the physical key) when the browser gives one, everything else on
 * `event.key`.
 * @param {string} key KeyboardEvent.key
 * @param {string} [code] KeyboardEvent.code
 * @returns {string|null}
 */
export function keyToCommand(key, code) {
  if (typeof code === 'string' && code.startsWith('Key')) return CODE_COMMANDS[code] ?? null;
  if (typeof key !== 'string') return null;
  return KEY_COMMANDS[key.toLowerCase()] ?? null;
}

/**
 * Classifies a pointer gesture on the stage.
 * @param {number} dx horizontal travel in CSS pixels
 * @param {number} dy vertical travel
 * @param {number} [ms] duration of the gesture
 * @param {{threshold?: number, slop?: number, maxTapMs?: number}} [options]
 * @returns {'U'|'D'|'L'|'R'|'W'|null} a direction for a swipe, 'W' for a tap, null when the
 *   gesture is ambiguous (a long press, or a drag too short to be a swipe)
 */
export function swipeDirection(dx, dy, ms = 0, options = {}) {
  const { threshold = 22, slop = 9, maxTapMs = 600 } = options;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax <= slop && ay <= slop) return ms <= maxTapMs ? 'W' : null;
  if (Math.max(ax, ay) < threshold) return null;
  if (ax >= ay) return dx > 0 ? 'R' : 'L';
  return dy > 0 ? 'D' : 'U';
}

function outcomeOf(beatEvents, role) {
  if (!beatEvents) return null;
  const event = beatEvents.find(
    (e) => e.role === role && (e.type === 'move' || e.type === 'bump' || e.type === 'flub'),
  );
  return event ? event.type : null;
}

/**
 * Builds the rows of the beat track.
 * @param {object} input
 * @param {number} input.roles roles in the scene
 * @param {number} input.beats beats per take
 * @param {number} input.liveRole 0-based live role, or -1 when every role is replaying
 * @param {string[]} input.recorded full scripts of recorded roles
 * @param {string} [input.live] the live role's actions so far
 * @param {object[][]} [input.events] events per played beat of the current run
 * @param {number} [input.playhead] beats shown as played; defaults to the live length
 * @returns {{role: number, status: 'recorded'|'live'|'waiting',
 *   cells: {action: string|null, kind: string, played: boolean, now: boolean}[]}[]}
 *   kind is 'move', 'wait', 'bump', 'flub' or 'empty'
 */
export function beatTrackModel({ roles, beats, liveRole, recorded, live = '', events = [], playhead }) {
  const head = playhead ?? live.length;
  const rows = [];
  for (let role = 0; role < roles; role += 1) {
    const isLive = role === liveRole;
    const script = isLive ? live : recorded[role];
    const status = isLive ? 'live' : script === undefined ? 'waiting' : 'recorded';
    const cells = [];
    for (let beat = 0; beat < beats; beat += 1) {
      const action = script?.[beat] ?? null;
      const played = beat < head;
      let kind = 'empty';
      if (action === 'W') kind = 'wait';
      else if (action) {
        const outcome = played ? outcomeOf(events[beat], role) : null;
        kind = outcome === 'bump' || outcome === 'flub' ? outcome : 'move';
      }
      cells.push({ action, kind, played: played && action !== null, now: beat === head && status !== 'waiting' });
    }
    rows.push({ role, status, cells });
  }
  return rows;
}

/**
 * Which scenes are open: the first one, any solved one, and the one after a solved one.
 * @param {string[]} ids scene ids in play order
 * @param {Record<string, unknown>} solved map of solved scene ids
 * @param {boolean} [unlockAll]
 * @returns {boolean[]}
 */
export function unlockedFlags(ids, solved, unlockAll = false) {
  return ids.map((id, index) => unlockAll || index === 0 || Boolean(solved[id]) || Boolean(solved[ids[index - 1]]));
}

/**
 * The scene "Play" should open: the first open scene that is not solved yet, or the
 * first scene when everything is solved.
 */
export function nextSceneIndex(ids, solved, unlockAll = false) {
  const open = unlockedFlags(ids, solved, unlockAll);
  const index = ids.findIndex((id, i) => open[i] && !solved[id]);
  return index < 0 ? 0 : index;
}

const NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Roman numeral for small numbers (acts); falls back to digits. */
export function roman(n) {
  return NUMERALS[n] ?? String(n);
}

/**
 * Groups scenes by act, numbering scenes within each act from 1.
 * @param {{act?: number}[]} levels
 * @returns {{act: number, scenes: {index: number, number: number, level: object}[]}[]}
 */
export function groupByAct(levels) {
  const groups = [];
  levels.forEach((level, index) => {
    const act = Number.isInteger(level.act) ? level.act : 1;
    let group = groups.find((g) => g.act === act);
    if (!group) {
      group = { act, scenes: [] };
      groups.push(group);
    }
    group.scenes.push({ index, number: group.scenes.length + 1, level });
  });
  return groups.sort((a, b) => a.act - b.act);
}

/** "Act II · Scene 3" for the scene at `index`. */
export function sceneLabel(levels, index) {
  for (const group of groupByAct(levels)) {
    const scene = group.scenes.find((s) => s.index === index);
    if (scene) return `Act ${roman(group.act)} · Scene ${scene.number}`;
  }
  return '';
}

/** The hint line for a scene: its optional `hint`, falling back to the stage direction. */
export function hintFor(def) {
  if (typeof def.hint === 'string' && def.hint) return def.hint;
  return typeof def.direction === 'string' ? def.direction : '';
}

/**
 * The scene shown on the title screen: the last one with the most roles.
 * @param {{roles: number, solution: string[]|null}[]} levels parsed levels
 * @returns {number} index, or -1 when no scene has a stored solution
 */
export function pickAttractScene(levels) {
  let best = -1;
  levels.forEach((level, index) => {
    if (!level.solution) return;
    if (best < 0 || level.roles >= levels[best].roles) best = index;
  });
  return best;
}

/** One-line summary of a finished run for the result card. */
export function runSummary({ steps, par, flubs }) {
  const stepText = `${steps} step${steps === 1 ? '' : 's'}`;
  const parText = par === null || par === undefined ? '' : ` (par ${par})`;
  const flubText = flubs === 0 ? 'no flubs' : `${flubs} flub${flubs === 1 ? '' : 's'}`;
  return `${stepText}${parText} · ${flubText}`;
}
