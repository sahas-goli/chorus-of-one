/**
 * Saved progress and settings, kept under one localStorage key. The serialisation is pure;
 * `createStore` wraps a Storage-like object and never throws when storage is unavailable.
 */

export const STORAGE_KEY = 'chorus-of-one:save';
export const SAVE_VERSION = 1;

/**
 * @returns {{version: number,
 *   solved: Record<string, {clean: boolean, improv: boolean, brisk: boolean, steps: number|null}>,
 *   progress: {id: string, recorded: string[], live: string}|null,
 *   settings: {muted: boolean, reducedMotion: boolean|null, unlockAll: boolean, seenControls: boolean}}}
 */
export function defaultSave() {
  return {
    version: SAVE_VERSION,
    solved: {},
    progress: null,
    settings: { muted: false, reducedMotion: null, unlockAll: false, seenControls: false },
  };
}

const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);

function readProgress(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.live !== 'string') return null;
  if (!Array.isArray(raw.recorded) || raw.recorded.some((script) => typeof script !== 'string')) return null;
  return { id: raw.id, recorded: [...raw.recorded], live: raw.live };
}

/**
 * Reads a saved string. Anything malformed falls back to defaults, field by field. A save
 * written by a newer version of the game is not trusted and reads as a fresh one. Saves
 * from before versions were checked (no version) are read as version 1.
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
  if (raw.solved && typeof raw.solved === 'object' && !Array.isArray(raw.solved)) {
    for (const id of Object.keys(raw.solved)) {
      const entry = raw.solved[id];
      if (!entry || typeof entry !== 'object' || !known(id) || id === '__proto__') continue;
      save.solved[id] = {
        clean: bool(entry.clean, false),
        improv: bool(entry.improv, false),
        brisk: bool(entry.brisk, false),
        steps: Number.isInteger(entry.steps) && entry.steps >= 0 ? entry.steps : null,
      };
    }
  }
  const progress = readProgress(raw.progress);
  if (progress && known(progress.id)) save.progress = progress;
  if (raw.settings && typeof raw.settings === 'object') {
    const s = raw.settings;
    save.settings.muted = bool(s.muted, false);
    save.settings.reducedMotion = typeof s.reducedMotion === 'boolean' ? s.reducedMotion : null;
    save.settings.unlockAll = bool(s.unlockAll, false);
    save.settings.seenControls = bool(s.seenControls, false);
  }
  return save;
}

export function serialiseSave(save) {
  return JSON.stringify({ version: SAVE_VERSION, solved: save.solved, progress: save.progress ?? null, settings: save.settings });
}

/**
 * Records a solved scene, keeping the best of every ribbon and the fewest steps.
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
  return { ...save, solved: { ...save.solved, [id]: entry } };
}

/**
 * Keeps (or clears, with null) the rehearsal in progress. One scene at a time is kept.
 * @returns a new save object
 */
export function setProgress(save, id, progress) {
  return { ...save, progress: progress ? { id, recorded: [...progress.recorded], live: progress.live } : null };
}

/**
 * Counts solved scenes and ribbons for the scene-select header. A scene without a par has
 * one ribbon to win, the others two.
 */
export function progressSummary(save, levels) {
  let solved = 0;
  let ribbons = 0;
  let ribbonTotal = 0;
  for (const level of levels) {
    const hasBrisk = level.par !== null && level.par !== undefined;
    ribbonTotal += hasBrisk ? 2 : 1;
    const entry = save.solved[level.id];
    if (!entry) continue;
    solved += 1;
    ribbons += (entry.clean || entry.improv ? 1 : 0) + (hasBrisk && entry.brisk ? 1 : 0);
  }
  return { solved, total: levels.length, ribbons, ribbonTotal };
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
