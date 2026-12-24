/**
 * The handoff, the goal of "Play in tempo": two roles do one thing together. One steps onto a
 * plate (or pushes a crate onto it) and another goes through its door, or one pushes a crate
 * and another pushes it on. When both of those moves are on the pulse, they are "together".
 * Pure logic, read off the run: it holds for whatever solution the player finds, and the
 * puzzle knows nothing of it. A taped role keeps time by itself; two tapes are no handoff.
 */
import { isDoor, tileAt } from '../core/level.js';
import { WAIT, runTake } from '../core/sim.js';
import { offNote } from './tempo.js';
import { roleStyle } from './theme.js';

/**
 * @param {object} level
 * @param {string[]} scripts the takes as they stand; a short one waits once it runs out
 * @returns {{holds: {role: number, beat: number}[], pushes: {role: number, beat: number}[],
 *   pairs: {kind: 'door'|'crate', give: {role: number, beat: number}, take: {role: number, beat: number}}[]}}
 *   holds: every move that puts a role or a crate onto a plate; pushes: every push of a crate;
 *   pairs in the order they are taken up
 */
export function handoffs(level, scripts) {
  const { states, events } = runTake(level, scripts.map((script) => script.padEnd(level.beats, WAIT)));
  const taped = level.given.length;
  const plates = level.plates.map(([x, y, colour]) => ({ x, y, colour, by: null }));
  const pushed = [];
  const holds = [];
  const pushes = [];
  const pairs = [];
  const pair = (kind, give, take) => {
    if (give && give.role !== take.role && Math.max(give.role, take.role) >= taped) pairs.push({ kind, give, take });
  };
  events.forEach((beatEvents, beat) => {
    const { actors, crates } = states[beat];
    // Doors go by the plates as the beat finds them, so these moves are read before the arrivals.
    for (const event of beatEvents) {
      if (event.type !== 'move' || !isDoor(tileAt(level, ...event.to))) continue;
      const colour = tileAt(level, ...event.to).toLowerCase();
      const held = plates.find((plate) => plate.colour === colour && plate.by?.role !== event.role && [...actors, ...crates].some((thing) => thing.x === plate.x && thing.y === plate.y));
      pair('door', held?.by, { role: event.role, beat });
    }
    for (const event of beatEvents) {
      if (event.type !== 'move' && event.type !== 'push') continue;
      const move = { role: event.role, beat };
      if (event.type === 'push') {
        pair('crate', pushed[event.crate], move);
        pushed[event.crate] = move;
        pushes.push(move);
      }
      const plate = plates.find(({ x, y }) => x === event.to[0] && y === event.to[1]);
      if (!plate) continue;
      plate.by = move;
      holds.push(move);
    }
  });
  return { holds, pushes, pairs };
}

/**
 * What the handoff of a scene is: 'door', 'crate' (when there is no door to share) or null for
 * a scene without one. In a scene that has one, every solution has (tests/handoff.test.js).
 */
export function goalOf(level) {
  const kinds = level.solution ? handoffs(level, level.solution).pairs.map(({ kind }) => kind) : [];
  return kinds.includes('door') ? 'door' : kinds[0] ?? null;
}

/**
 * How a handoff sat on the pulse.
 * @param {object} level
 * @param {{kind: string, give: object, take: object}} pair
 * @param {(role: number) => ({mark: string, off: number}|null)[]} marksOf the marks of a role's take
 * @returns {{role: number, beat: number, side: 'give'|'take', line: string}[]} the moves that
 *   were not on the pulse, in words; none when it was landed together
 */
export function missesOf(level, pair, marksOf) {
  return ['give', 'take'].flatMap((side) => {
    const { role, beat } = pair[side];
    const played = marksOf(role)[beat] ?? null;
    if (role < level.given.length || played?.mark === 'in') return [];
    const where = pair.kind === 'crate' ? 'with the crate' : side === 'give' ? 'onto the plate' : 'through the door';
    // A move without a mark was played with tempo switched off: every press to the pulse is judged.
    const how = played?.mark === 'off' ? `${played.twice ? 'made' : 'was'} ${offNote(played)} ${where}` : `was played without the pulse ${where}`;
    return [{ role, beat, side, line: `Role ${roleStyle(role).letter} ${how} (beat ${beat + 1})` }];
  });
}
