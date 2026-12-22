import { parseLevel } from '../src/core/level.js';
import { initialState, step } from '../src/core/sim.js';

/**
 * Parses a bare map into a level with every role on stage.
 * @param {string[]} map
 * @param {number} [beats]
 */
export function stage(map, beats = 8) {
  return parseLevel({ id: 'test', beats, map });
}

/**
 * Plays a sequence of beats (one action string per beat, one character per role) with all
 * roles on stage and the last role live.
 * @returns {{state: object, events: object[][]}} final state and the events of each beat
 */
export function play(level, beats, liveRole) {
  let state = initialState(level, level.roles - 1);
  const events = [];
  for (const actions of beats) {
    const result = step(level, state, actions, liveRole ?? level.roles - 1);
    state = result.state;
    events.push(result.events);
  }
  return { state, events };
}

/** Positions of things as [x, y] pairs. */
export function positions(things) {
  return things.map(({ x, y }) => [x, y]);
}

/** Recursively freezes a value so that any mutation attempt throws in strict mode. */
export function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}
