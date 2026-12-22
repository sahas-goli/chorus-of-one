/**
 * Saved progress and settings, kept under one localStorage key. The serialisation is pure;
 * `createStore` wraps a Storage-like object and never throws when storage is unavailable.
 */

export const STORAGE_KEY = 'chorus-of-one:save';
export const SAVE_VERSION = 1;

/** @returns {{version: number, solved: Record<string, {clean: boolean, improv: boolean, brisk: boolean, steps: number|null}>, settings: {muted: boolean, reducedMotion: boolean|null, unlockAll: boolean, seenControls: boolean}}} */
export function defaultSave() {
  return {
    version: SAVE_VERSION,
    solved: {},
    settings: { muted: false, reducedMotion: null, unlockAll: false, seenControls: false },
  };
}

const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);

/**
 * Reads a saved string. Anything malformed falls back to defaults, field by field.
 * @param {string|null|undefined} text
 */
export function parseSave(text) {
  const save = defaultSave();
  let raw;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    return save;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return save;
  if (raw.solved && typeof raw.solved === 'object' && !Array.isArray(raw.solved)) {
    for (const [id, entry] of Object.entries(raw.solved)) {
      if (!entry || typeof entry !== 'object') continue;
      save.solved[id] = {
        clean: bool(entry.clean, false),
        improv: bool(entry.improv, false),
        brisk: bool(entry.brisk, false),
        steps: Number.isInteger(entry.steps) && entry.steps >= 0 ? entry.steps : null,
      };
    }
  }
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
  return JSON.stringify({ version: SAVE_VERSION, solved: save.solved, settings: save.settings });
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

/** Counts solved scenes and ribbons for the scene-select header. */
export function progressSummary(save, levels) {
  let solved = 0;
  let ribbons = 0;
  for (const level of levels) {
    const entry = save.solved[level.id];
    if (!entry) continue;
    solved += 1;
    ribbons += (entry.clean || entry.improv ? 1 : 0) + (entry.brisk ? 1 : 0);
  }
  return { solved, total: levels.length, ribbons, ribbonTotal: levels.length * 2 };
}

/**
 * @param {Storage|null|undefined} storage e.g. window.localStorage; may be missing or throw
 */
export function createStore(storage) {
  return {
    load() {
      try {
        return parseSave(storage ? storage.getItem(STORAGE_KEY) : null);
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
    clear() {
      try {
        storage?.removeItem(STORAGE_KEY);
      } catch {
        /* storage unavailable: nothing to clear */
      }
    },
  };
}
