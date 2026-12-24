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
  // Opening night: nobody is live, so every blocked move is a flub (PRD 4.3).
  const { states, events, flubs } = runTake(level, scripts, scripts.length - 1, true);
  const steps = countSteps(scripts);
  const solved = isSolved(level, states[states.length - 1], scripts.length);
  const ribbons = solved ? computeRibbons(level, flubs, steps) : null;
  return { states, events, flubs, steps, solved, ribbons };
}

/** A take: its actions and, for each, what the caller noted about that beat (see `note`) or null. */
const takeOf = (script, marks = []) => ({ script, marks: Array.from(script, (_, i) => marks[i] ?? null) });

function checkSaved(level, recorded, live, amend, pending) {
  const amending = amend !== null;
  // While a role is being re-recorded every role may already have a script.
  if (!Array.isArray(recorded) || recorded.length > level.roles - (amending ? 0 : 1)) {
    throw new Error(amending ? `Expected at most ${level.roles} recorded scripts` : `Expected fewer than ${level.roles} recorded scripts`);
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
  if (amending && !(Number.isInteger(amend) && amend >= level.given.length && amend < recorded.length)) {
    throw new Error('The role being re-recorded must be a recorded role that is not on tape');
  }
  if (pending !== '' && !(amending && recorded.length < level.roles && isScript(pending) && pending.length < level.beats)) {
    throw new Error('A take can be set aside only while an earlier role is re-recorded, and only unfinished');
  }
}

/**
 * Starts a rehearsal of the scene, optionally restored from saved scripts.
 *
 * Scripts record the action the player attempted, including bumps, so a move that is
 * blocked in its own take can succeed when replayed beside a later role.
 *
 * Roles are recorded in order. A role that already has a take can also be **amended**:
 * re-recorded on its own while every other recorded role, the later ones included, replays
 * around it (`amend`). The simulation is deterministic, so this is one script being
 * replaced and the scene run again. While a role is being amended its earlier take is
 * kept, so that the amendment can be called off (`cancelAmend`). An unfinished take of the
 * next role that was under way when the amendment began is set aside (`pending`) and comes
 * back, beats and all, when the amendment is recorded or called off.
 *
 * Blocked moves: the live role's are free bumps while part of the cast is still in the
 * wings, because a later role may yet clear the way. Once every role of the scene is on
 * stage the run is the one opening night will play, and every blocked move is a flub, the
 * live role's included (PRD 4.3).
 *
 * @param {Level} level
 * @param {{recorded?: string[], live?: string, amend?: number|null, pending?: string,
 *   marks?: {recorded?: Array[], live?: Array, pending?: Array}}} [saved]
 *   full scripts of the roles already recorded (they must begin with the scene's taped
 *   scripts, `level.given`, which are also the default), the live role's actions so far,
 *   the role being amended, if one is (then `recorded` holds that role's earlier take and
 *   may hold a script for every role), and the unfinished take that was set aside for it;
 *   `marks` are the notes that belong to those scripts, beat by beat
 * @returns {Session}
 */
export function createSession(level, saved = {}) {
  const locked = level.given.length;
  let recorded = [...(saved.recorded ?? level.given)];
  let live = saved.live ?? '';
  /** The role being re-recorded beside the others, or null in the ordinary order. */
  let amend = saved.amend ?? null;
  /** The unfinished take of the next role, set aside while an earlier role is amended. */
  let pending = saved.pending ?? '';
  checkSaved(level, recorded, live, amend, pending);
  recorded = recorded.map((script, role) => takeOf(script, saved.marks?.recorded?.[role]));
  live = takeOf(live, saved.marks?.live);
  pending = takeOf(pending, saved.marks?.pending);

  /** Every take as it stands, in role order: the live one in its role's place. */
  const takes = () => (amend === null ? [...recorded, live] : recorded.map((kept, role) => (role === amend ? live : kept)));
  const scripts = () => takes().map(({ script }) => script);
  const liveRole = () => amend ?? recorded.length;
  const onStage = () => recorded.length + (amend === null ? 1 : 0);
  const run = () => runTake(level, scripts(), liveRole(), onStage() === level.roles);
  let take = run();

  const setTakes = (nextRecorded, nextLive, nextAmend = amend, nextPending = pending) => {
    recorded = nextRecorded;
    live = nextLive;
    amend = nextAmend;
    pending = nextAmend === null ? takeOf('') : nextPending;
    take = run();
  };
  const currentState = () => take.states[take.states.length - 1];
  const atCurtain = () => live.script.length === level.beats;
  const solved = () => atCurtain() && isSolved(level, currentState(), onStage());
  const status = () => {
    if (!atCurtain()) return 'playing';
    return solved() ? 'solved' : 'curtain';
  };
  const canAdvance = () => status() === 'curtain' && onStage() < level.roles;
  const canAmend = (role) => Number.isInteger(role) && role >= locked && role < recorded.length && role !== amend;

  /**
   * @typedef {object} Session
   * @property {Level} level
   * @property {number} locked number of leading roles on tape (level.given.length)
   * @property {number} liveRole 0-based role being played
   * @property {number|null} amending the role being re-recorded beside the others, or null
   * @property {string} pending the unfinished take of the next role that is set aside while
   *   a role is amended ('' when there is none); it is live again when the amendment ends
   * @property {boolean} wholeCast true when every role of the scene is on stage, so that
   *   every blocked move, the live role's included, is a flub
   * @property {number} beat beats played in the current take
   * @property {State} state current state
   * @property {State[]} states states of the current take, states[0] is the initial layout
   * @property {Event[][]} events events of the current take, one list per beat played
   * @property {Event[]} lastEvents events of the most recent beat ([] at beat 0)
   * @property {string[]} recorded scripts of the recorded roles (a copy). While a role is
   *   being amended this still holds its earlier take, at that role's index
   * @property {string} live the live role's actions so far
   * @property {string[]} scripts every script as it stands, in role order, the live one
   *   (which may be unfinished) in its role's place
   * @property {{recorded: Array[], live: Array, pending: Array}} marks what was noted about
   *   each beat (see `note`), in the shape `saved.marks` takes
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
      return liveRole();
    },
    get amending() {
      return amend;
    },
    get pending() {
      return pending.script;
    },
    get marks() {
      return { recorded: recorded.map(({ marks }) => marks), live: live.marks, pending: pending.marks };
    },
    /** The notes of a role's take as it stands, one for each beat (null where there is none). */
    marksOf(role) {
      return takes()[role]?.marks ?? [];
    },
    get wholeCast() {
      return onStage() === level.roles;
    },
    get beat() {
      return live.script.length;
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
      return recorded.map(({ script }) => script);
    },
    get live() {
      return live.script;
    },
    get scripts() {
      return scripts();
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
      return countSteps(scripts());
    },
    /**
     * Ribbons are judged on the scripts as opening night will play them: the whole cast on
     * stage, every blocked move a flub. A solved take is such a run, whichever role was
     * recorded last.
     */
    get ribbons() {
      if (!solved()) return null;
      return computeRibbons(level, this.flubs, this.steps);
    },

    /**
     * Plays one beat: the live action plus every recorded role's scripted action.
     * @param {string} action one of U, D, L, R, W
     * @returns {Event[]|null} the beat's events, or null when the take is already over
     */
    act(action) {
      if (!ACTIONS.includes(action)) throw new Error(`Unknown action ${JSON.stringify(action)}`);
      if (atCurtain()) return null;
      setTakes(recorded, takeOf(live.script + action, live.marks));
      return this.lastEvents;
    },

    /**
     * Keeps a note about the beat just played with the take: it is undone, set aside, kept
     * and saved with it. The rules never look at it.
     */
    note(mark) {
      if (live.marks.length) live.marks[live.marks.length - 1] = mark;
    },

    /**
     * Steps back one beat within the current take (also from curtain or solved).
     * @returns {boolean} false at the start of the take
     */
    undo() {
      if (live.script.length === 0) return false;
      setTakes(recorded, takeOf(live.script.slice(0, -1), live.marks));
      return true;
    },

    /**
     * Fills the rest of the take with waits.
     * @returns {Event[][]} the events of each beat that was added
     */
    hold() {
      const from = live.script.length;
      setTakes(recorded, takeOf(live.script.padEnd(level.beats, WAIT), live.marks));
      return take.events.slice(from);
    },

    /** Restarts the current role's take from beat 0. */
    retake() {
      setTakes(recorded, takeOf(''));
    },

    /**
     * Discards the current take and the previous role's recording; that role is live again.
     * Taped roles are locked: they are never discarded. Refused while a role is being
     * amended (finish that take or call it off first).
     * @returns {boolean} false when the first role the player records is already live
     */
    previousRole() {
      if (amend !== null || recorded.length <= locked) return false;
      setTakes(recorded.slice(0, -1), takeOf(''));
      return true;
    },

    /**
     * At curtain with roles remaining: records the live script and starts the next role.
     * After an amended take this puts the new script in its role's place and goes back to
     * the first role that has no take yet, with the beats of the take that was set aside
     * for the amendment, if there was one.
     * @returns {boolean} false when not at curtain or no role remains
     */
    nextTake() {
      if (!canAdvance()) return false;
      if (amend === null) setTakes([...recorded, live], takeOf(''));
      else setTakes(takes(), pending, null);
      return true;
    },

    /**
     * Whether `amend(role)` would start: the role has a recorded take, is not on tape and
     * is not the one being played.
     * @param {number} role 0-based
     */
    canAmend(role) {
      return canAmend(role);
    },

    /**
     * Starts re-recording one earlier role from beat 0. Every other recorded role keeps its
     * script and replays, the later ones too. What becomes of the take in hand:
     * - a finished take (the curtain has fallen on it) is kept as that role's script;
     * - an unfinished take of a role that had no script yet is set aside (`pending`): the
     *   role is not on stage meanwhile, and its beats are live again when the amendment is
     *   recorded (nextTake) or called off (cancelAmend);
     * - an unfinished amendment is dropped and that role keeps its earlier take. A take
     *   that was set aside for it stays set aside.
     * @param {number} role 0-based
     * @returns {boolean} false when the role cannot be amended (see canAmend)
     */
    amend(role) {
      if (!canAmend(role)) return false;
      let next = recorded;
      let aside = pending;
      if (atCurtain()) next = takes();
      else if (amend === null) aside = live;
      setTakes(next, takeOf(''), role, next.length < level.roles ? aside : takeOf(''));
      return true;
    },

    /**
     * Calls off the amendment: the role keeps its earlier take and play goes back to where
     * it would be without it, which is the first role with no take (with the beats that
     * were set aside for the amendment, or at beat 0) or, when every role has one, the
     * curtain of the last role.
     * @returns {boolean} false when no role is being amended
     */
    cancelAmend() {
      if (amend === null) return false;
      if (recorded.length === level.roles) setTakes(recorded.slice(0, -1), recorded[recorded.length - 1], null);
      else setTakes(recorded, pending, null);
      return true;
    },
  };
}
