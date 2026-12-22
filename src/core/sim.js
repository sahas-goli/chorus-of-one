/**
 * Deterministic beat-by-beat simulation. Pure functions: `step` never mutates its input.
 */
import { COLOURS, isDoor, isScript, tileAt } from './level.js';

/** Every action a script may contain, in a fixed order. */
export const ACTIONS = Object.freeze(['U', 'D', 'L', 'R', 'W']);
export const WAIT = 'W';

const DELTAS = Object.freeze({ U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] });

/**
 * @typedef {import('./level.js').Level} Level
 * @typedef {{x: number, y: number, flubs: number}} Actor
 * @typedef {{x: number, y: number}} Crate
 * @typedef {object} State
 * @property {number} beat   beats played so far
 * @property {Actor[]} actors   one per on-stage role, in role order
 * @property {Crate[]} crates   same order as level.crates
 * @property {{a: boolean, b: boolean, c: boolean}} openDoors   colours whose plates are
 *   pressed in this state, i.e. the doors that are open during the next beat
 * @typedef {object} Event
 * @property {'move'|'bump'|'flub'|'push'|'door'} type
 * @property {number} [role]   0-based role (move, bump, flub, push)
 * @property {string} [action]   the action attempted (move, bump, flub, push)
 * @property {[number, number]} [from]   actor tile, or crate tile for a push
 * @property {[number, number]} [to]   tile entered or attempted; crate destination for a push
 * @property {number} [crate]   crate index (push)
 * @property {string} [colour]   'a' | 'b' | 'c' (door)
 * @property {boolean} [open]   new door state (door)
 */

const at = (things, x, y) => things.findIndex((thing) => thing.x === x && thing.y === y);

function pressedColours(level, actors, crates) {
  const pressed = { a: false, b: false, c: false };
  for (const [x, y, colour] of level.plates) {
    if (at(actors, x, y) >= 0 || at(crates, x, y) >= 0) pressed[colour] = true;
  }
  return pressed;
}

/**
 * The state at the start of a take in which roles 0..liveRole are on stage.
 * @param {Level} level
 * @param {number} liveRole 0-based index of the role being played
 * @returns {State}
 */
export function initialState(level, liveRole) {
  if (!Number.isInteger(liveRole) || liveRole < 0 || liveRole >= level.roles) {
    throw new Error(`liveRole must be 0..${level.roles - 1}, got ${liveRole}`);
  }
  const actors = level.entrances.slice(0, liveRole + 1).map(([x, y]) => ({ x, y, flubs: 0 }));
  const crates = level.crates.map(([x, y]) => ({ x, y }));
  return { beat: 0, actors, crates, openDoors: pressedColours(level, actors, crates) };
}

/**
 * Whether the door tile at (x, y) is open in this state (and so during the next beat):
 * its colour is pressed, or something is standing in the doorway and holding it open.
 * @param {Level} level
 * @param {State} state
 * @param {number} x
 * @param {number} y
 * @returns {boolean} false for tiles that are not doors
 */
export function isDoorOpen(level, state, x, y) {
  const tile = tileAt(level, x, y);
  if (!isDoor(tile)) return false;
  if (state.openDoors[tile.toLowerCase()]) return true;
  return at(state.actors, x, y) >= 0 || at(state.crates, x, y) >= 0;
}

/**
 * Doors are evaluated once, from the state at the start of the beat, so the answer for a
 * tile does not change while the actors of that beat resolve one after another.
 */
function passableAtBeatStart(level, start) {
  return (x, y) => {
    const tile = tileAt(level, x, y);
    if (tile === '#') return false;
    return !isDoor(tile) || isDoorOpen(level, start, x, y);
  };
}

/** Resolves one actor's action against the positions as they stand right now. */
function resolveActor(ctx, role, action) {
  const actor = ctx.actors[role];
  const from = [actor.x, actor.y];
  const to = [actor.x + DELTAS[action][0], actor.y + DELTAS[action][1]];
  if (canEnter(ctx, role, action, from, to)) {
    ctx.actors[role] = { ...actor, x: to[0], y: to[1] };
    ctx.events.push({ type: 'move', role, action, from, to });
  } else if (role === ctx.liveRole) {
    ctx.events.push({ type: 'bump', role, action, from, to });
  } else {
    ctx.actors[role] = { ...actor, flubs: actor.flubs + 1 };
    ctx.events.push({ type: 'flub', role, action, from, to });
  }
}

function canEnter(ctx, role, action, from, to) {
  if (!ctx.passable(to[0], to[1]) || at(ctx.actors, to[0], to[1]) >= 0) return false;
  const crate = at(ctx.crates, to[0], to[1]);
  return crate < 0 || pushCrate(ctx, role, action, crate, to);
}

/** Crates move one tile and never push another crate or an actor. */
function pushCrate(ctx, role, action, crate, from) {
  const to = [from[0] + DELTAS[action][0], from[1] + DELTAS[action][1]];
  const blocked =
    !ctx.passable(to[0], to[1]) ||
    at(ctx.crates, to[0], to[1]) >= 0 ||
    at(ctx.actors, to[0], to[1]) >= 0;
  if (blocked) return false;
  ctx.crates[crate] = { x: to[0], y: to[1] };
  ctx.events.push({ type: 'push', role, action, crate, from, to });
  return true;
}

function doorEvents(before, after) {
  return COLOURS.filter((colour) => before[colour] !== after[colour]).map((colour) => ({
    type: 'door',
    colour,
    open: after[colour],
  }));
}

/**
 * Plays one beat: every on-stage actor acts once, in role order.
 * @param {Level} level
 * @param {State} state not mutated
 * @param {string[]|string} actions one action per on-stage actor, in role order
 * @param {number} [liveRole] the role whose blocked moves are bumps rather than flubs;
 *   defaults to the last actor on stage. Pass -1 to treat every role as replaying.
 * @returns {{state: State, events: Event[]}}
 */
export function step(level, state, actions, liveRole = state.actors.length - 1) {
  if (actions.length !== state.actors.length) {
    throw new Error(`Expected ${state.actors.length} action(s), got ${actions.length}`);
  }
  const ctx = {
    actors: [...state.actors],
    crates: [...state.crates],
    passable: passableAtBeatStart(level, state),
    liveRole,
    events: [],
  };
  for (let role = 0; role < ctx.actors.length; role += 1) {
    const action = actions[role];
    if (!ACTIONS.includes(action)) throw new Error(`Unknown action ${JSON.stringify(action)}`);
    if (action !== WAIT) resolveActor(ctx, role, action);
  }
  const openDoors = pressedColours(level, ctx.actors, ctx.crates);
  ctx.events.push(...doorEvents(state.openDoors, openDoors));
  const next = { beat: state.beat + 1, actors: ctx.actors, crates: ctx.crates, openDoors };
  return { state: next, events: ctx.events };
}

/**
 * Total flubs recorded in a state.
 * @param {State} state
 * @returns {number}
 */
export function totalFlubs(state) {
  return state.actors.reduce((sum, actor) => sum + actor.flubs, 0);
}

/**
 * Number of non-wait actions across the given scripts.
 * @param {string[]} scripts
 * @returns {number}
 */
export function countSteps(scripts) {
  return scripts.reduce((sum, script) => sum + script.replaceAll(WAIT, '').length, 0);
}

function checkScripts(level, scripts) {
  if (!Array.isArray(scripts) || scripts.length === 0 || scripts.length > level.roles) {
    throw new Error(`Expected 1..${level.roles} scripts`);
  }
  scripts.forEach((script, role) => {
    if (!isScript(script)) throw new Error(`Script ${role + 1} may only contain U, D, L, R, W`);
    if (script.length > level.beats) {
      throw new Error(`Script ${role + 1} is longer than ${level.beats} beats`);
    }
  });
}

/**
 * Runs a take in which one script belongs to the live role and the others replay. The live
 * role is the last one unless `live` says otherwise: an earlier role is live while it is
 * being re-recorded beside the later ones (PRD 4.4, "amend"). Roles still act in role order.
 * The take runs for as many beats as the live script has, so a partial live script gives
 * the take so far. A replaying script that is too short waits once it runs out.
 * @param {Level} level
 * @param {string[]} scripts scripts for roles 0..k, all of them on stage
 * @param {number} [live] the live role, 0..k; defaults to k
 * @param {boolean} [wholeCast] true when this is the run opening night will play (every
 *   role of the scene is on stage). Then nobody's blocked move is a free bump: the live
 *   role's count as flubs too (PRD 4.3). `live` still says whose script sets the length
 * @returns {{states: State[], events: Event[][], flubs: number}} states[i] is the state
 *   after i beats (states[0] is the initial layout); events[i] belongs to beat i
 */
export function runTake(level, scripts, live = Array.isArray(scripts) ? scripts.length - 1 : 0, wholeCast = false) {
  checkScripts(level, scripts);
  if (!Number.isInteger(live) || live < 0 || live >= scripts.length) {
    throw new Error(`live must be 0..${scripts.length - 1}, got ${live}`);
  }
  const states = [initialState(level, scripts.length - 1)];
  const events = [];
  for (let beat = 0; beat < scripts[live].length; beat += 1) {
    const actions = scripts.map((script) => script[beat] ?? WAIT);
    const result = step(level, states[beat], actions, wholeCast ? -1 : live);
    states.push(result.state);
    events.push(result.events);
  }
  return { states, events, flubs: totalFlubs(states[states.length - 1]) };
}

/**
 * True when every declared role is on stage and every mark has an actor on it.
 * Does not look at the beat: the caller decides when the curtain falls.
 * @param {Level} level
 * @param {State} state
 * @param {number} rolesOnStage
 * @returns {boolean}
 */
export function isSolved(level, state, rolesOnStage) {
  if (rolesOnStage !== level.roles) return false;
  return level.marks.every(([x, y]) => at(state.actors, x, y) >= 0);
}

/**
 * Replays a complete solution (one full-length script per role) and reports the outcome.
 * @param {Level} level
 * @param {string[]} scripts
 * @returns {{solved: boolean, flubs: number, steps: number}} solved is false when the
 *   scripts are not one full-length, well-formed script per role
 */
export function verifySolution(level, scripts) {
  const complete =
    Array.isArray(scripts) &&
    scripts.length === level.roles &&
    scripts.every((script) => isScript(script) && script.length === level.beats);
  if (!complete) return { solved: false, flubs: 0, steps: 0 };
  // Every role is on stage, so every blocked move is a flub (PRD 4.3).
  const { states, flubs } = runTake(level, scripts, scripts.length - 1, true);
  const solved = isSolved(level, states[states.length - 1], scripts.length);
  return { solved, flubs, steps: countSteps(scripts) };
}
