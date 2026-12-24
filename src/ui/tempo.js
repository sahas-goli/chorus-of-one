/**
 * "Play in tempo": a pulse to move to, and the judgement of a press against it. Pure logic.
 * All times are milliseconds on one clock, the one event timestamps use; audio.js works out
 * when a tick has to be played to be heard at such a time.
 *
 * The pulse is a fixed grid from the moment a take begins: it is heard until the curtain,
 * however long the player thinks, and it never moves for a press. So every press is judged
 * against the tick that is heard, the first of a take and the first after a pause included.
 * Off the pulse is still a move.
 */

/** How far from the pulse a press still counts, as a share of the beat: 120 ms at 100 bpm. */
const WINDOW = 0.2;
/** The pulse sounds in full for this many beats without a press, then settles over as many again. */
const PATIENCE = 4;
/** How loud the pulse stays while nobody plays: four fifths, which is 2 dB down. It never goes silent. */
const IDLE = 0.8;
/** A take is counted in with this many ticks. The player may come in before they are over. */
const COUNT_IN = 4;

/** @param {number} period milliseconds a beat */
export const windowFor = (period) => period * WINDOW;

export function createPulse() {
  let period = 0;
  let origin = 0;
  let pressed = false;
  let lastTick = 0;
  let heard = 0;
  // The first tick is one beat after the start: a press before it is early for that one.
  const nearest = (at) => Math.max(1, Math.round((at - origin) / period));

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
      pressed = false;
      lastTick = 0;
      // The count-in is not time spent thinking: the pulse is in full until four beats after it.
      heard = now + COUNT_IN * ms;
    },
    stop() {
      period = 0;
    },
    /**
     * A beat was played at `at`. It is judged against the nearest tick of the grid, which
     * began with the count-in and does not move.
     * @returns {{mark: 'in'|'off', off: number, twice?: true}|null} `off` is how late the
     *   press was in ms (early is negative); `twice` marks a press that would have been in
     *   time on a tick that already has its move; null when no pulse is running
     */
    press(at) {
      if (!period) return null;
      const tick = nearest(at);
      const off = at - (origin + tick * period);
      pressed = true;
      heard = Math.max(heard, at);
      // A press outside the window is late or early, and is called that.
      if (Math.abs(off) > windowFor(period)) return { mark: 'off', off };
      // One move for a tick: mashing the keys does not keep time.
      if (tick <= lastTick) return { mark: 'off', off, twice: true };
      lastTick = tick;
      return { mark: 'in', off };
    },
    /** The count-in: which of the first four ticks was the last one, 0 before them, null once a beat was played or they are over. */
    countIn(now) {
      if (!period || pressed) return null;
      const ticks = Math.floor((now - origin) / period);
      return ticks <= COUNT_IN ? ticks : null;
    },
    /** The first tick after `now`. */
    next(now) {
      return origin + (Math.floor((now - origin) / period) + 1) * period;
    },
    /** Whether the tick at `at` is the heavy one of its pair: the first, the third and so on, whatever is played. */
    strong(at) {
      return period > 0 && Math.round((at - origin) / period) % 2 !== 0;
    },
    /** How loud the pulse is, 1 down to four fifths: it steps back a little while nobody plays, and never stops. */
    level(now) {
      if (!period) return 0;
      const idle = (now - heard) / period;
      return Math.max(IDLE, Math.min(1, 1 - ((idle - PATIENCE) / PATIENCE) * (1 - IDLE)));
    },
    /** How bright the pulse is drawn, 1 on the tick and fading to 0 before the next. */
    glow(now) {
      if (!period) return 0;
      const phase = (((now - origin) / period) % 1 + 1) % 1;
      return Math.max(0, 1 - phase * 1.6) ** 1.5;
    },
  };
}

/**
 * What was wrong with a beat that was off the pulse, in words: "180 ms late", or "a second
 * move on one beat" when its tick already had a move.
 * @param {{off: number, twice?: boolean}} mark
 */
export function offNote(mark) {
  if (mark.twice) return 'a second move on one beat';
  return `${Math.round(Math.abs(mark.off) / 10) * 10} ms ${mark.off < 0 ? 'early' : 'late'}`;
}

/** Beats in time without a break, counted back from the latest; a beat that was not judged does not break it. */
export function streakOf(marks) {
  let streak = 0;
  for (let i = marks.length - 1; i >= 0; i -= 1) {
    if (marks[i]?.mark === 'off') break;
    if (marks[i]?.mark === 'in') streak += 1;
  }
  return streak;
}

/**
 * How a performance is judged: "In time" for four of five judged beats on the pulse, waits
 * included. Every press made to the pulse is judged. A beat has no mark when Hold filled it
 * in or when it was played with tempo switched off, and at least half of the player's moves
 * must have been judged, or there was no tempo to speak of.
 * @param {({mark: string}|null)[]} marks every beat of the player's roles
 * @param {string} actions the action of each of those beats
 * @returns {{inTime: number, judged: number, short: number, unjudged: number, earned: boolean}|null}
 *   short: how many more moves had to be judged; unjudged: how many moves were played without
 *   the pulse, so that a full count is never shown for a take that was partly out of tempo;
 *   null when nothing was judged
 */
export function verdict(marks, actions) {
  const judgedAt = (m) => m?.mark === 'in' || m?.mark === 'off';
  const inTime = marks.filter((m) => m?.mark === 'in').length;
  const judged = marks.filter(judgedAt).length;
  if (!judged) return null;
  const moves = Array.from(actions, (action, i) => (action === 'W' ? null : judgedAt(marks[i]))).filter((m) => m !== null);
  const short = Math.max(0, Math.ceil(moves.length / 2) - moves.filter(Boolean).length);
  return { inTime, judged, short, unjudged: moves.filter((m) => !m).length, earned: inTime * 5 >= judged * 4 && short === 0 };
}
