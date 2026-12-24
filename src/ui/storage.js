/**
 * Saved progress and settings, kept under one localStorage key. The serialisation is pure;
 * `createStore` wraps a Storage-like object and never throws when storage is unavailable.
 */

export const STORAGE_KEY = 'chorus-of-one:save';
export const SAVE_VERSION = 2;

/**
 * Scene ids come from a scene's place in its act, so adding scenes moves the ids of the scenes
 * after them. Version 2 put two scenes in front of the last one: what a version 1 save calls
 * a3s8 (Curtain Call) is a3s10 now, and the new a3s8 and a3s9 have never been played.
 */
const RENAMED_SINCE_V1 = Object.freeze({ a3s8: 'a3s10' });

/**
 * @returns {{version: number,
 *   solved: Record<string, {clean: boolean, improv: boolean, brisk: boolean, steps: number|null, inTime?: true, handoff?: true}>,
 *   progress: {id: string, recorded: string[], live: string, amend?: number, pending?: string, marks?: object}|null,
 *   skipped: Record<string, true>,
 *   help: Record<string, {fails: number, shown: number}>,
 *   settings: {muted: boolean, music: boolean, effects: boolean, tempo: boolean,
 *     reducedMotion: boolean|null, unlockAll: boolean, seenControls: boolean}}}
 */
export function defaultSave() {
  return {
    version: SAVE_VERSION,
    solved: {},
    progress: null,
    // Scenes passed over with "Skip scene": open, but not solved (PRD 4.7).
    skipped: {},
    // Failed curtains and nudges already shown, per scene that is not solved yet.
    help: {},
    settings: { muted: false, music: true, effects: true, tempo: false, reducedMotion: null, unlockAll: false, seenControls: false },
  };
}

const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
const count = (value) => (Number.isInteger(value) && value > 0 ? Math.min(value, 999) : 0);

/**
 * How a take sat on the pulse, one mark or null for each action; none at all if the list does
 * not fit. A mark 'free' of an older save (a press after a pause, which was not judged) reads
 * as no mark.
 */
function readMark(m) {
  if (!['in', 'off'].includes(m?.mark) || !Number.isFinite(m.off)) return null;
  return m.mark === 'off' && m.twice === true ? { mark: 'off', off: m.off, twice: true } : { mark: m.mark, off: m.off };
}

function readMarks(raw, script) {
  if (!Array.isArray(raw) || raw.length !== script.length) return Array(script.length).fill(null);
  return raw.map(readMark);
}

function readProgress(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.live !== 'string') return null;
  if (!Array.isArray(raw.recorded) || raw.recorded.some((script) => typeof script !== 'string')) return null;
  const progress = { id: raw.id, recorded: [...raw.recorded], live: raw.live };
  // The role being re-recorded beside the others, when the rehearsal stopped in such a take.
  if (Number.isInteger(raw.amend) && raw.amend >= 0) progress.amend = raw.amend;
  // The unfinished take that was set aside for it, to be picked up again afterwards.
  if (typeof raw.pending === 'string' && raw.pending) progress.pending = raw.pending;
  if (raw.marks && typeof raw.marks === 'object') {
    progress.marks = {
      recorded: progress.recorded.map((script, role) => readMarks(raw.marks.recorded?.[role], script)),
      live: readMarks(raw.marks.live, progress.live),
      pending: readMarks(raw.marks.pending, progress.pending ?? ''),
    };
  }
  return progress;
}

/**
 * Reads a saved string. Anything malformed falls back to defaults, field by field. A save
 * written by a newer version of the game is not trusted and reads as a fresh one. Saves
 * from before versions were checked (no version) are read as version 1, and a version 1
 * save has its scene ids brought up to date (see RENAMED_SINCE_V1).
 * @param {string|null|undefined} text
 * @param {string[]} [ids] the scene ids that exist; entries for any other id are dropped
 */
export function parseSave(text, ids) {
  const save = defaultSave();
  let raw;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    return save;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return save;
  if (typeof raw.version === 'number' && raw.version > SAVE_VERSION) return save;
  const known = (id) => !ids || ids.includes(id);
  const old = !(typeof raw.version === 'number' && raw.version >= 2);
  // An id that was given to a new scene belongs, in an old save, to the scene that had it then.
  const current = (id) => (old && Object.hasOwn(RENAMED_SINCE_V1, id) ? RENAMED_SINCE_V1[id] : id);
  if (raw.solved && typeof raw.solved === 'object' && !Array.isArray(raw.solved)) {
    for (const key of Object.keys(raw.solved)) {
      const entry = raw.solved[key];
      const id = current(key);
      if (!entry || typeof entry !== 'object' || !known(id) || id === '__proto__') continue;
      // A solve says something about itself; an empty or foreign record is not one.
      if (!['clean', 'improv', 'brisk', 'steps'].some((field) => Object.hasOwn(entry, field))) continue;
      save.solved[id] = {
        clean: bool(entry.clean, false),
        improv: bool(entry.improv, false),
        brisk: bool(entry.brisk, false),
        steps: Number.isInteger(entry.steps) && entry.steps >= 0 ? entry.steps : null,
      };
      if (entry.inTime === true) save.solved[id].inTime = true;
      if (entry.handoff === true) save.solved[id].handoff = true;
    }
  }
  if (raw.skipped && typeof raw.skipped === 'object' && !Array.isArray(raw.skipped)) {
    for (const key of Object.keys(raw.skipped)) {
      const id = current(key);
      if (raw.skipped[key] === true && known(id) && id !== '__proto__' && !save.solved[id]) save.skipped[id] = true;
    }
  }
  if (raw.help && typeof raw.help === 'object' && !Array.isArray(raw.help)) {
    for (const key of Object.keys(raw.help)) {
      const entry = raw.help[key];
      const id = current(key);
      if (!entry || typeof entry !== 'object' || !known(id) || id === '__proto__') continue;
      save.help[id] = { fails: count(entry.fails), shown: count(entry.shown) };
    }
  }
  const progress = readProgress(raw.progress);
  if (progress && known(current(progress.id))) save.progress = { ...progress, id: current(progress.id) };
  if (raw.settings && typeof raw.settings === 'object') {
    const s = raw.settings;
    save.settings.muted = bool(s.muted, false);
    save.settings.music = bool(s.music, true);
    save.settings.effects = bool(s.effects, true);
    save.settings.tempo = bool(s.tempo, false);
    save.settings.reducedMotion = typeof s.reducedMotion === 'boolean' ? s.reducedMotion : null;
    save.settings.unlockAll = bool(s.unlockAll, false);
    save.settings.seenControls = bool(s.seenControls, false);
  }
  return save;
}

export function serialiseSave(save) {
  return JSON.stringify({
    version: SAVE_VERSION,
    solved: save.solved,
    progress: save.progress ?? null,
    skipped: save.skipped ?? {},
    help: save.help ?? {},
    settings: save.settings,
  });
}

/**
 * Records a solved scene, keeping the best of every ribbon and the fewest steps. A solved
 * scene is no longer skipped and needs no more help.
 * @returns a new save object; the input is not mutated
 */
export function recordSolve(save, id, ribbons, steps = null) {
  const old = save.solved[id] ?? { clean: false, improv: false, brisk: false, steps: null };
  const best = Number.isInteger(steps) ? (old.steps === null ? steps : Math.min(old.steps, steps)) : old.steps;
  const entry = {
    clean: old.clean || Boolean(ribbons?.clean),
    improv: old.improv || Boolean(ribbons?.improv),
    brisk: old.brisk || Boolean(ribbons?.brisk),
    steps: best,
  };
  // The marks of "Play in tempo" are kept beside the ribbons and are not counted with them.
  if (old.inTime || ribbons?.inTime) entry.inTime = true;
  if (old.handoff || ribbons?.handoff) entry.handoff = true;
  const { [id]: _skip, ...skipped } = save.skipped ?? {};
  const { [id]: _help, ...help } = save.help ?? {};
  return { ...save, solved: { ...save.solved, [id]: entry }, skipped, help };
}

/**
 * Marks a scene as skipped: the next one opens, but this one stays unsolved. A scene that is
 * already solved is left alone.
 * @returns a new save object
 */
export function recordSkip(save, id) {
  if (save.solved[id]) return save;
  return { ...save, skipped: { ...(save.skipped ?? {}), [id]: true } };
}

/**
 * Keeps how stuck the player is in a scene: failed curtains and nudges already shown.
 * @returns a new save object
 */
export function setHelp(save, id, help) {
  return { ...save, help: { ...(save.help ?? {}), [id]: { fails: count(help?.fails), shown: count(help?.shown) } } };
}

/**
 * Keeps (or clears, with null) the rehearsal in progress. One scene at a time is kept.
 * @returns a new save object
 */
export function setProgress(save, id, progress) {
  if (!progress) return { ...save, progress: null };
  const kept = { id, recorded: [...progress.recorded], live: progress.live };
  if (Number.isInteger(progress.amend)) kept.amend = progress.amend;
  if (typeof progress.pending === 'string' && progress.pending) kept.pending = progress.pending;
  if (progress.marks) kept.marks = progress.marks;
  return { ...save, progress: kept };
}

/**
 * Counts solved and skipped scenes and ribbons for the scene-select header and the finale.
 * A scene without a par has one ribbon to win, the others two (the same rule as
 * `ribbonKinds` in flow.js).
 */
export function progressSummary(save, levels) {
  let solved = 0;
  let skipped = 0;
  let ribbons = 0;
  let ribbonTotal = 0;
  for (const level of levels) {
    const hasBrisk = level.par !== null && level.par !== undefined;
    ribbonTotal += hasBrisk ? 2 : 1;
    const entry = save.solved[level.id];
    if (!entry && save.skipped?.[level.id]) skipped += 1;
    if (!entry) continue;
    solved += 1;
    ribbons += (entry.clean || entry.improv ? 1 : 0) + (hasBrisk && entry.brisk ? 1 : 0);
  }
  return { solved, skipped, total: levels.length, ribbons, ribbonTotal };
}

/**
 * @param {Storage|null|undefined} storage e.g. window.localStorage; may be missing or throw
 */
export function createStore(storage) {
  return {
    /** @param {string[]} [ids] scene ids that exist */
    load(ids) {
      try {
        return parseSave(storage ? storage.getItem(STORAGE_KEY) : null, ids);
      } catch {
        return defaultSave();
      }
    },
    /** @returns {boolean} false when the save could not be written */
    save(save) {
      try {
        if (!storage) return false;
        storage.setItem(STORAGE_KEY, serialiseSave(save));
        return true;
      } catch {
        return false;
      }
    },
  };
}
