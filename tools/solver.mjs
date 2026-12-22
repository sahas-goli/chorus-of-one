/**
 * Solution search for a scene.
 *
 * Scripts record attempted actions, bumps included, so any script can be entered in any
 * take and a scene is solvable exactly when some tuple of scripts solves the final run
 * (all roles on stage, last role live). The search therefore explores the final run
 * directly: one layer of deduplicated states per beat, every role choosing an action.
 * This also finds scripts that bump in their own take and only work once a later role
 * holds a door, which a take-by-take search over deduplicated trajectories cannot see.
 */
import { tileAt } from '../src/core/level.js';
import { ACTIONS, WAIT, initialState, isSolved, step, totalFlubs } from '../src/core/sim.js';

const DELTAS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const DEFAULT_MAX_NODES = 2_000_000;

/**
 * @typedef {object} SolveOptions
 * @property {number} [maxNodes] budget of simulated beats; when a layer would exceed its
 *   share, only its most promising states are kept and the result is not exhaustive
 * @property {boolean} [minSteps] prefer fewest non-wait actions (default: fewest flubs first)
 * @property {'any'|'require'|'forbid'} [flub] constrain flubs in the final run
 * @property {number} [count] cap for the number of distinct solved endings to count
 *
 * @typedef {object} SolveResult
 * @property {boolean} solved
 * @property {string[]|null} scripts one script per role
 * @property {number} flubs
 * @property {number} steps non-wait actions across all roles
 * @property {number} nodes simulated beats
 * @property {boolean} exhaustive false when the node budget forced states to be dropped;
 *   then "not solved", the optimum and the count are not proofs
 * @property {number} endings distinct solved final states (actor and crate positions),
 *   capped at `count` when given
 */

/** Walking distance to each mark through anything that is not a wall, doors included. */
function markDistances(level) {
  return level.marks.map(([mx, my]) => {
    const dist = new Map([[mx + my * level.width, 0]]);
    const queue = [[mx, my]];
    for (const [x, y] of queue) {
      for (const [dx, dy] of Object.values(DELTAS)) {
        const key = x + dx + (y + dy) * level.width;
        if (tileAt(level, x + dx, y + dy) === '#' || dist.has(key)) continue;
        dist.set(key, dist.get(x + y * level.width) + 1);
        queue.push([x + dx, y + dy]);
      }
    }
    return dist;
  });
}

/**
 * The fewest total moves that put a different actor on every mark, with no actor walking
 * further than `limit`; Infinity when no such assignment exists. A lower bound: it ignores
 * doors, crates and other actors.
 */
function movesNeeded(search, state, limit, mark = 0, used = 0) {
  if (mark === search.distances.length) return 0;
  let best = Infinity;
  state.actors.forEach((actor, role) => {
    const walk = search.distances[mark].get(actor.x + actor.y * search.level.width) ?? Infinity;
    if (walk > limit || used & (1 << role)) return;
    best = Math.min(best, walk + movesNeeded(search, state, limit, mark + 1, used | (1 << role)));
  });
  return best;
}

function positionKey(state) {
  const cells = [...state.actors, ...state.crates].map((thing) => `${thing.x},${thing.y}`);
  return cells.join(';');
}

/**
 * Action choices for every actor. Walking into a wall never helps unless a flub is the
 * goal, so those actions are skipped in the other modes.
 */
function actionChoices(level, state, keepWallBumps) {
  return state.actors.map((actor) =>
    ACTIONS.filter((action) => {
      if (action === WAIT || keepWallBumps) return true;
      return tileAt(level, actor.x + DELTAS[action][0], actor.y + DELTAS[action][1]) !== '#';
    }),
  );
}

function product(choices) {
  return choices.reduce(
    (combos, options) => combos.flatMap((combo) => options.map((option) => combo + option)),
    [''],
  );
}

/** Orders candidates by the chosen cost; ties go to the scripts that move earliest. */
function makeComparator(minSteps) {
  const primary = minSteps ? 'steps' : 'flubs';
  const secondary = minSteps ? 'flubs' : 'steps';
  return (a, b) => a[primary] - b[primary] || a[secondary] - b[secondary] || a.lateness - b.lateness;
}

/** Keeps the states closest to covering the marks when a layer is over budget. */
function trimLayer(search, layer, limit) {
  search.exhaustive = false;
  const ranked = [...layer].sort((a, b) => a.need - b.need || search.better(a, b));
  return ranked.slice(0, Math.max(1, limit));
}

function expandNode(search, node, next) {
  const { level, flub, better } = search;
  const remaining = level.beats - node.state.beat - 1;
  for (const actions of product(actionChoices(level, node.state, flub === 'require'))) {
    search.nodes += 1;
    const { state } = step(level, node.state, actions);
    const flubs = totalFlubs(state);
    if (flub === 'forbid' && flubs > 0) continue;
    const need = movesNeeded(search, state, remaining);
    if (need === Infinity) continue;
    const moves = actions.replaceAll(WAIT, '').length;
    const lateness = node.lateness + moves * node.state.beat;
    const child = { state, steps: node.steps + moves, flubs, lateness, need, parent: node, actions };
    const key = positionKey(state) + (flub === 'require' && flubs > 0 ? '!' : '');
    const known = next.get(key);
    if (!known || better(child, known) < 0) next.set(key, child);
  }
}

function scriptsOf(level, node) {
  const beats = [];
  for (let at = node; at.parent; at = at.parent) beats.unshift(at.actions);
  return Array.from({ length: level.roles }, (_, role) => beats.map((actions) => actions[role]).join(''));
}

/**
 * Searches for scripts for every role that solve the scene.
 * @param {import('../src/core/level.js').Level} level
 * @param {SolveOptions} [options]
 * @returns {SolveResult}
 */
export function solve(level, options = {}) {
  const { maxNodes = DEFAULT_MAX_NODES, minSteps = false, flub = 'any', count = Infinity } = options;
  const search = {
    level,
    flub,
    distances: markDistances(level),
    better: makeComparator(minSteps),
    nodes: 0,
    exhaustive: true,
  };
  const layerLimit = Math.floor(maxNodes / level.beats / ACTIONS.length ** level.roles);
  const start = initialState(level, level.roles - 1);
  let layer = [{ state: start, steps: 0, flubs: 0, lateness: 0, need: 0, parent: null, actions: '' }];
  for (let beat = 0; beat < level.beats; beat += 1) {
    if (layer.length > layerLimit) layer = trimLayer(search, layer, layerLimit);
    const next = new Map();
    for (const node of layer) expandNode(search, node, next);
    layer = [...next.values()];
  }
  return summarise(search, layer, count);
}

function summarise(search, finalLayer, count) {
  const { level, flub, better, nodes, exhaustive } = search;
  const winners = finalLayer
    .filter((node) => isSolved(level, node.state, level.roles))
    .filter((node) => flub !== 'require' || node.flubs > 0)
    .sort(better);
  const endings = Math.min(count, new Set(winners.map((node) => positionKey(node.state))).size);
  if (winners.length === 0) {
    return { solved: false, scripts: null, flubs: 0, steps: 0, nodes, exhaustive, endings };
  }
  const [best] = winners;
  const scripts = scriptsOf(level, best);
  return { solved: true, scripts, flubs: best.flubs, steps: best.steps, nodes, exhaustive, endings };
}
