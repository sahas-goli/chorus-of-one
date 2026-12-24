/**
 * "Play in tempo": a pulse to move to, and the judgement of a press against it. Pure logic.
 * All times are milliseconds on one clock, the one event timestamps use; audio.js works out
 * when a tick has to be played to be heard at such a time.
 *
 * Off the pulse is still a move. Thinking is free: after a pause the pulse has gone quiet,
 * and the next press starts it again from where the player comes in.
 */

/** How far from the pulse a press still counts, as a share of the beat: 120 ms at 100 bpm. */
const WINDOW = 0.2;
/** A press this many beats after the one before comes after a pause, and is not judged. */
const PAUSE = 2.5;
/** The pulse sounds in full for this many beats without a press, then fades over as many again. */
const PATIENCE = 4;
/** The pulse leans towards the player by this much of each error, so a steady lag wears off. */
const FOLLOW = 0.15;

/** @param {number} period milliseconds a beat */
export const windowFor = (period) => period * WINDOW;

export function createPulse() {
  let period = 0;
  let origin = 0;
  let lastPress = null;
  let lastTick = -Infinity;
  let heard = 0;
  const nearest = (at) => Math.round((at - origin) / period);

  return {
    get running() {
      return period > 0;
    },
    get period() {
      return period;
    },
    /** Starts counting at `now`, with the first tick one beat later. */
    start(now, ms) {
      period = ms;
      origin = now;
      lastPress = null;
      lastTick = 0;
      heard = now;
    },
    stop() {
      period = 0;
    },
    /**
     * A beat was played at `at`.
     * @returns {{mark: 'in'|'off'|'free', off: number}|null} `free` after a pause; `off` is
     *   how late the press was in ms (early is negative); null when no pulse is running
     */
    press(at) {
      if (!period) return null;
      const tick = nearest(at);
      const off = at - (origin + tick * period);
      const paused = lastPress === null || at - lastPress > period * PAUSE;
      lastPress = at;
      heard = at;
      // One press for a tick: mashing the keys does not keep time.
      if (Math.abs(off) <= windowFor(period) && tick > lastTick) {
        lastTick = tick;
        origin += off * FOLLOW;
        return { mark: 'in', off };
      }
      if (!paused) return { mark: 'off', off };
      origin = at;
      lastTick = 0;
      return { mark: 'free', off: 0 };
    },
    /** The first tick after `now`. */
    next(now) {
      return origin + (Math.floor((now - origin) / period) + 1) * period;
    },
    /** How loud the pulse is, 1 to 0: it goes quiet while nobody plays. */
    level(now) {
      if (!period) return 0;
      const idle = (now - heard) / period;
      return Math.max(0, Math.min(1, 2 - idle / PATIENCE));
    },
    /** How bright the pulse is drawn, 1 on the tick and fading to 0 before the next. */
    glow(now) {
      if (!period) return 0;
      const phase = (((now - origin) / period) % 1 + 1) % 1;
      return Math.max(0, 1 - phase * 1.6) ** 1.5;
    },
  };
}

/** Beats in time without a break, counted back from the latest; a pause does not break it. */
export function streakOf(marks) {
  let streak = 0;
  for (let i = marks.length - 1; i >= 0; i -= 1) {
    if (marks[i]?.mark === 'off') break;
    if (marks[i]?.mark === 'in') streak += 1;
  }
  return streak;
}

/**
 * How a performance is judged: "In time" for four of five judged beats on the pulse. Beats
 * after a pause are left out, so pausing costs nothing, but at least half as many beats must
 * have been judged as the player made moves, or there was no tempo to speak of.
 * @param {({mark: string}|null)[]} marks every beat of the player's roles
 * @param {number} moves the player's moves, waits left out
 * @returns {{inTime: number, judged: number, earned: boolean}|null} null when nothing was judged
 */
export function verdict(marks, moves) {
  const inTime = marks.filter((m) => m?.mark === 'in').length;
  const judged = inTime + marks.filter((m) => m?.mark === 'off').length;
  if (!judged) return null;
  return { inTime, judged, earned: inTime * 5 >= judged * 4 && judged * 2 >= moves };
}
