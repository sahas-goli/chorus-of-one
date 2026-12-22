/**
 * Design-time search with pre-recorded ("given") leading roles.
 *
 * Same layered search as tools/solver.mjs (it uses the core `step`, so the rules cannot
 * drift), with one addition: `fixed` scripts for roles 0..k-1 are replayed as written and
 * only the remaining roles are searched. With `fixed: []` it answers the same questions as
 * the stock solver.
 */
import { tileAt } from '../../src/core/level.js';
import { ACTIONS, WAIT, initialState, isSolved, step, totalFlubs } from '../../src/core/sim.js';

const DELTAS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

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

function reachable(search, state, limit, mark = 0, used = 0) {
  if (mark === search.distances.length) return true;
  for (let role = 0; role < state.actors.length; role += 1) {
    if (used & (1 << role)) continue;
    const actor = state.actors[role];
    const walk = search.distances[mark].get(actor.x + actor.y * search.level.width) ?? Infinity;
    if (walk > limit) continue;
    if (reachable(search, state, limit, mark + 1, used | (1 << role))) return true;
  }
  return false;
}

const positionKey = (state) =>
  [...state.actors, ...state.crates].map((thing) => thing.x + thing.y * 16).join(',');

function freeChoices(level, state, from) {
  let combos = [''];
  for (let role = from; role < state.actors.length; role += 1) {
    const actor = state.actors[role];
    const options = ACTIONS.filter(
      (action) =>
        action === WAIT ||
        tileAt(level, actor.x + DELTAS[action][0], actor.y + DELTAS[action][1]) !== '#',
    );
    combos = combos.flatMap((combo) => options.map((option) => combo + option));
  }
  return combos;
}

/**
 * @param {object} level parsed level
 * @param {{fixed?: string[], flub?: 'any'|'forbid'|'require', minSteps?: boolean,
 *   maxStates?: number}} [options] maxStates caps a layer; beyond it the search stops and
 *   reports exhaustive: false
 */
export function dsolve(level, options = {}) {
  const { fixed = [], flub = 'any', minSteps = false, maxStates = 3_000_000 } = options;
  const primary = minSteps ? 'steps' : 'flubs';
  const secondary = minSteps ? 'flubs' : 'steps';
  const better = (a, b) => a[primary] - b[primary] || a[secondary] - b[secondary];
  const search = { level, distances: markDistances(level) };
  const fixedSteps = fixed.reduce((sum, script) => sum + script.replaceAll(WAIT, '').length, 0);
  let layer = [{ state: initialState(level, level.roles - 1), steps: fixedSteps, flubs: 0, parent: null, actions: '' }];
  let nodes = 0;
  let exhaustive = true;
  for (let beat = 0; beat < level.beats; beat += 1) {
    const next = new Map();
    const prefix = fixed.map((script) => script[beat]).join('');
    const remaining = level.beats - beat - 1;
    for (const node of layer) {
      for (const free of freeChoices(level, node.state, fixed.length)) {
        nodes += 1;
        const actions = prefix + free;
        const { state } = step(level, node.state, actions);
        const flubs = totalFlubs(state);
        if (flub === 'forbid' && flubs > 0) continue;
        if (!reachable(search, state, remaining)) continue;
        const child = {
          state,
          steps: node.steps + free.replaceAll(WAIT, '').length,
          flubs,
          parent: node,
          actions,
        };
        const key = positionKey(state) + (flub === 'require' && flubs > 0 ? '!' : '');
        const known = next.get(key);
        if (!known || better(child, known) < 0) next.set(key, child);
      }
    }
    layer = [...next.values()];
    if (layer.length > maxStates) {
      exhaustive = false;
      layer.sort(better);
      layer = layer.slice(0, maxStates);
    }
  }
  const winners = layer
    .filter((node) => isSolved(level, node.state, level.roles))
    .filter((node) => flub !== 'require' || node.flubs > 0)
    .sort(better);
  const scriptsOf = (node) => {
    const beats = [];
    for (let at = node; at.parent; at = at.parent) beats.unshift(at.actions);
    return Array.from({ length: level.roles }, (_, role) => beats.map((a) => a[role]).join(''));
  };
  const seen = new Set();
  const all = [];
  for (const node of winners) {
    const key = positionKey(node.state);
    if (seen.has(key)) continue;
    seen.add(key);
    all.push({ scripts: scriptsOf(node), flubs: node.flubs, steps: node.steps });
  }
  const endings = all.length;
  if (winners.length === 0) return { solved: false, scripts: null, flubs: 0, steps: 0, nodes, exhaustive, endings, all };
  const [best] = winners;
  return { solved: true, scripts: scriptsOf(best), flubs: best.flubs, steps: best.steps, nodes, exhaustive, endings, all };
}
