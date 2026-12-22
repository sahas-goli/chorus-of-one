/**
 * The rehearsal session the UI drives: takes, undo, retake, curtain and ribbons.
 * No browser APIs. All state is derived from the scripts by replaying them.
 */
import { isScript } from './level.js';
import { ACTIONS, WAIT, countSteps, isSolved, runTake, totalFlubs } from './sim.js';

/**
 * @typedef {import('./level.js').Level} Level
 * @typedef {import('./sim.js').State} State
 * @typedef {import('./sim.js').Event} Event
 * @typedef {{clean: boolean, brisk: boolean} | {improv: true, brisk: boolean}} Ribbons
 */

/**
 * Ribbons for a solved scene (PRD 4.5). Scenes flagged `improv` award Improv for solving
 * at all, in place of Clean.
 * @param {Level} level
 * @param {number} flubs flubs in the final run
 * @param {number} steps non-wait actions across all roles
 * @returns {Ribbons}
 */
export function computeRibbons(level, flubs, steps) {
  const brisk = level.par !== null && steps <= level.par;
  return level.improv ? { improv: true, brisk } : { clean: flubs === 0, brisk };
}

/**
 * Replays complete scripts for every role: the frames for the opening-night replay.
 * @param {Level} level
 * @param {string[]} scripts one full-length script per role
 * @returns {{states: State[], events: Event[][], flubs: number, steps: number,
 *   solved: boolean, ribbons: Ribbons|null}} states has beats + 1 entries
 */
export function replayFrames(level, scripts) {
  const complete =
    Array.isArray(scripts) &&
    scripts.length === level.roles &&
    scripts.every((script) => isScript(script) && script.length === level.beats);
  if (!complete) {
    throw new Error(`Replay needs ${level.roles} scripts of ${level.beats} actions of U, D, L, R, W`);
  }
  const { states, events, flubs } = runTake(level, scripts);
  const steps = countSteps(scripts);
  const solved = isSolved(level, states[states.length - 1], scripts.length);
  const ribbons = solved ? computeRibbons(level, flubs, steps) : null;
  return { states, events, flubs, steps, solved, ribbons };
}

function checkSaved(level, recorded, live) {
  if (!Array.isArray(recorded) || recorded.length >= level.roles) {
    throw new Error(`Expected fewer than ${level.roles} recorded scripts`);
  }
  if (recorded.some((script) => !isScript(script) || script.length !== level.beats)) {
    throw new Error(`Recorded scripts must be ${level.beats} actions of U, D, L, R, W`);
  }
  if (level.given.some((script, role) => recorded[role] !== script)) {
    throw new Error(`Recorded scripts must begin with the scene's ${level.given.length} taped script(s)`);
  }
  if (!isScript(live) || live.length > level.beats) {
    throw new Error(`Live script must be at most ${level.beats} actions of U, D, L, R, W`);
  }
}

/**
 * Starts a rehearsal of the scene, optionally restored from saved scripts.
 *
 * Scripts record the action the player attempted, including bumps, so a move that is
 * blocked in its own take can succeed when replayed beside a later role.
 *
 * @param {Level} level
 * @param {{recorded?: string[], live?: string}} [saved] full scripts of the roles already
 *   recorded (they must begin with the scene's taped scripts, `level.given`, which are also
 *   the default), and the live role's actions so far
 * @returns {Session}
 */
export function createSession(level, saved = {}) {
  const locked = level.given.length;
  let recorded = [...(saved.recorded ?? level.given)];
  let live = saved.live ?? '';
  checkSaved(level, recorded, live);
  let take = runTake(level, [...recorded, live]);

  const setScripts = (nextRecorded, nextLive) => {
    recorded = nextRecorded;
    live = nextLive;
    take = runTake(level, [...recorded, live]);
  };
  const currentState = () => take.states[take.states.length - 1];
  const atCurtain = () => live.length === level.beats;
  const solved = () => atCurtain() && isSolved(level, currentState(), recorded.length + 1);
  const status = () => {
    if (!atCurtain()) return 'playing';
    return solved() ? 'solved' : 'curtain';
  };
  const canAdvance = () => status() === 'curtain' && recorded.length < level.roles - 1;

  /**
   * @typedef {object} Session
   * @property {Level} level
   * @property {number} locked number of leading roles on tape (level.given.length)
   * @property {number} liveRole 0-based role being played
   * @property {number} beat beats played in the current take
   * @property {State} state current state
   * @property {State[]} states states of the current take, states[0] is the initial layout
   * @property {Event[][]} events events of the current take, one list per beat played
   * @property {Event[]} lastEvents events of the most recent beat ([] at beat 0)
   * @property {string[]} recorded scripts of the recorded roles (a copy)
   * @property {string} live the live role's actions so far
   * @property {'playing'|'curtain'|'solved'} status
   * @property {boolean} canAdvance true when nextTake() would start a new take
   * @property {number} flubs flubs in the current run
   * @property {number} steps non-wait actions across recorded roles and the live take
   * @property {Ribbons|null} ribbons null until solved
   */
  return {
    level,
    /** Number of leading roles that are on tape and cannot be re-recorded. */
    get locked() {
      return locked;
    },
    get liveRole() {
      return recorded.length;
    },
    get beat() {
      return live.length;
    },
    get state() {
      return currentState();
    },
    get states() {
      return [...take.states];
    },
    get events() {
      return [...take.events];
    },
    get lastEvents() {
      return take.events[take.events.length - 1] ?? [];
    },
    get recorded() {
      return [...recorded];
    },
    get live() {
      return live;
    },
    get status() {
      return status();
    },
    get canAdvance() {
      return canAdvance();
    },
    get flubs() {
      return totalFlubs(currentState());
    },
    get steps() {
      return countSteps([...recorded, live]);
    },
    get ribbons() {
      return solved() ? computeRibbons(level, this.flubs, this.steps) : null;
    },

    /**
     * Plays one beat: the live action plus every recorded role's scripted action.
     * @param {string} action one of U, D, L, R, W
     * @returns {Event[]|null} the beat's events, or null when the take is already over
     */
    act(action) {
      if (!ACTIONS.includes(action)) throw new Error(`Unknown action ${JSON.stringify(action)}`);
      if (atCurtain()) return null;
      setScripts(recorded, live + action);
      return this.lastEvents;
    },

    /**
     * Steps back one beat within the current take (also from curtain or solved).
     * @returns {boolean} false at the start of the take
     */
    undo() {
      if (live.length === 0) return false;
      setScripts(recorded, live.slice(0, -1));
      return true;
    },

    /**
     * Fills the rest of the take with waits.
     * @returns {Event[][]} the events of each beat that was added
     */
    hold() {
      const from = live.length;
      setScripts(recorded, live.padEnd(level.beats, WAIT));
      return take.events.slice(from);
    },

    /** Restarts the current role's take from beat 0. */
    retake() {
      setScripts(recorded, '');
    },

    /**
     * Discards the current take and the previous role's recording; that role is live again.
     * Taped roles are locked: they are never discarded.
     * @returns {boolean} false when the first role the player records is already live
     */
    previousRole() {
      if (recorded.length <= locked) return false;
      setScripts(recorded.slice(0, -1), '');
      return true;
    },

    /**
     * At curtain with roles remaining: records the live script and starts the next role.
     * @returns {boolean} false when not at curtain or no role remains
     */
    nextTake() {
      if (!canAdvance()) return false;
      setScripts([...recorded, live], '');
      return true;
    },
  };
}
