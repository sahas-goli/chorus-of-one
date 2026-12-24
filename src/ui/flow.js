/**
 * The play screen's phase machine, free of any DOM: which phase the scene is in, which
 * commands are allowed there, and the timed sequences (cards, curtain, opening night, tape
 * preview). Everything visible or audible goes through a `host` object, and time through a
 * `clock`, so `node --test` can drive it with fakes.
 *
 * Phases: idle → intro → play → (interlude → play)* → stuck | solved-intro → opening →
 * result, plus `preview` (watching the tapes alone), which returns to play.
 *
 * Roles are recorded in order, but a role that has a take can be picked and recorded again
 * while all the others replay around it (`amend`, PRD 4.4). The session does the work; this
 * file decides when it is allowed, what the cards say and what Undo brings back.
 *
 * It also keeps count of the curtains that fell on a scene that was not working, which is
 * what decides when a nudge and "Skip scene" are offered (PRD 4.7).
 */
import { createSession, replayFrames } from '../core/session.js';
import { WAIT, countSteps, initialState, isDoorOpen, runTake, step } from '../core/sim.js';
import { COLOURS, isDoor, tileAt } from '../core/level.js';
import { MOVES, NUDGE_AFTER, helpOffer, runSummary } from './model.js';
import { goalOf, handoffs, missesOf } from './handoff.js';
import { beatNotes, chordAt, openingNotes } from './score.js';
import { offNote, streakOf, verdict } from './tempo.js';
import { DOOR_STYLES, roleStyle } from './theme.js';

export const PHASES = Object.freeze(['idle', 'intro', 'play', 'interlude', 'stuck', 'solved-intro', 'opening', 'result', 'preview']);

/** Yielded by a sequence to wait for the player (a key or a tap) instead of a timer. */
const HOLD = Symbol('hold');
const REHEARSE = ['undo', 'retake', 'prev'];
const STEPS = ['U', 'D', 'L', 'R'];
/** Commands that lift a card and do nothing else, whatever the card. */
const LIFTS = ['continue', 'hold', 'tapes'];
/** "amend0" to "amend3": re-record that role and keep the others. */
const AMEND = /^amend([0-3])$/;

/** What a touch player reads who taps the stage during the count-in of "Play in tempo". */
export const TAP_IN_COUNT = 'Counting you in · swipe to come in, or press Wait';

/**
 * Whether a press skips opening night: Enter (and the Skip button, which sends the same) or
 * a mouse click on the stage. Whatever plays a beat during a take does nothing here: the
 * movement keys, Space, the Wait button, and a touch tap or swipe on the stage. Nor do the
 * other game keys. Undo, Retake and Prev role still lead back into rehearsal.
 * @param {string} command
 * @param {string} source 'keyboard', 'touch', 'mouse' or 'pointer'
 */
export function skipsOpening(command, source) {
  return command === 'continue' || (command === 'tap' && source !== 'touch');
}

/** How long the one "blocked so far" line of a take stays up, and through how many beats (Z01). */
export const SO_FAR_TOAST_MS = 4500;
export const SO_FAR_LINGER_BEATS = 2;

/** Names the take a session is recording: the live role, and the role being re-recorded. */
function takeKey(session) {
  return `${session.liveRole}/${session.amending ?? ''}`;
}

/** A session's scripts in the shape createSession restores (and storage saves). */
function snapshotOf(session) {
  const snapshot = { recorded: session.recorded, live: session.live };
  if (session.amending !== null) snapshot.amend = session.amending;
  // The unfinished take that is set aside while an earlier role is re-recorded.
  if (session.pending) snapshot.pending = session.pending;
  // How the beats sat on the pulse, when there was one.
  const { marks } = session;
  if ([...marks.recorded, marks.live, marks.pending].some((take) => take.some(Boolean))) snapshot.marks = marks;
  return snapshot;
}

/**
 * After a between-takes card is lifted, a press that follows the lifting press (or another
 * dropped press) more closely than this is dropped too: it is the same press bouncing, or
 * the rest of a burst. A press 120 ms after the one that lifted the card is played.
 */
export const LIFT_GUARD_MS = 100;

/**
 * Keys typed ahead must not leak into the next take: after a take's last beat, steps are
 * dropped until the next card has been on screen this long. After that a step is
 * deliberate and lifts the card. No key that lifts the card is ever played: the card stays
 * until the player lifts it, and play starts with the press after that. (Space, Enter and
 * taps lift the card as soon as it is up.)
 */
export const KEY_GUARD_MS = 350;
/**
 * While the card is up, steps closer together than this are one burst (a key being
 * mashed), and a burst never lifts the card, however long it runs.
 */
export const BURST_GAP_MS = 180;

/** "A", "A and B", "A, B and C". */
export function listLetters(count) {
  const letters = Array.from({ length: count }, (_, role) => roleStyle(role).letter);
  if (letters.length <= 1) return letters.join('');
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}

/**
 * The pace of the first opening-night replay, in milliseconds a beat: slow enough to follow
 * and to be heard as a tune (380 ms), a little quicker for the longest scenes so that the
 * replay itself stays at about five seconds and the whole sequence, cards and curtains
 * included, under about eight.
 * "Replay" on the result card runs at REPLAY_PACE_MS whatever the length.
 */
export function openingPace(beats) {
  return Math.round(Math.min(380, Math.max(180, 5000 / Math.max(1, beats))));
}
export const REPLAY_PACE_MS = 400;
/** A replay timer this late means that the page stood still: the beats that are left move back whole. */
const STALL_MS = 60;
/** What "Play in tempo" asks for in a scene that has a handoff (handoff.js), on its first card. */
export const TEMPO_GOAL = {
  door: 'Play as the lights pulse. Your goal is the handoff: one role steps on a plate, then another goes through its door, each on the pulse.',
  crate: 'Play as the lights pulse. Your goal is the handoff: one role pushes the crate, then another pushes it on, each on the pulse.',
};
/** What the first card says in tempo in a scene without a handoff. */
export const TEMPO_PLAIN = 'Play as the lights pulse: a move on the tick is in time. Off the pulse is still a move.';
/** How long the final pose is left in view before the result card comes up. */
export const POSE_MS = 1000;

/**
 * The taped roles running with nobody else on stage: what "Watch tapes" plays and what the
 * floor paths are drawn from. Blocked moves count as flubs. Null for scenes without tapes.
 * @returns {{states: object[], events: object[][]}|null}
 */
export function soloTapeRun(level) {
  const tapes = level.given;
  if (!tapes.length) return null;
  const states = [initialState(level, tapes.length - 1)];
  const events = [];
  for (let beat = 0; beat < level.beats; beat += 1) {
    const result = step(level, states[beat], tapes.map((script) => script[beat]), -1);
    states.push(result.state);
    events.push(result.events);
  }
  return { states, events };
}

/**
 * Each tape's solo trajectory: the tiles it visits and the beat it arrives on each.
 * @returns {{role: number, stops: {x: number, y: number, beat: number}[]}[]} stops[0] is
 *   the entrance (beat 0); a new stop is added whenever the tape changes tile
 */
export function tapePaths(level) {
  const run = soloTapeRun(level);
  if (!run) return [];
  return level.given.map((_, role) => {
    const stops = [];
    run.states.forEach((state, beat) => {
      const { x, y } = state.actors[role];
      const last = stops[stops.length - 1];
      if (!last || last.x !== x || last.y !== y) stops.push({ x, y, beat });
    });
    return { role, stops };
  });
}

/**
 * Each tape's route as the takes stand now: the recorded roles replay, the live role plays
 * what it has played so far and then stands still. A tape that is blocked keeps its tile, so
 * its route bends from the first flub on. `solo` is the undisturbed route, given only when
 * the route differs from it, so the renderer can keep it as a faint line.
 * @param {object} level
 * @param {string[]} [recorded] full scripts of the recorded roles, tapes first
 * @param {string} [live] the live role's actions so far
 * @param {number|null} [amend] the role being re-recorded, whose place in `recorded` the
 *   live script takes; null when the live role is the first one without a script
 * @returns {{role: number, stops: {x: number, y: number, beat: number}[],
 *   flubs: {x: number, y: number, beat: number}[], solo: object[]|null}[]}
 */
export function tapeRoutes(level, recorded = level.given, live = '', amend = null) {
  const taped = level.given.length;
  if (!taped) return [];
  const scripts = recorded.slice(0, level.roles);
  if (amend !== null) scripts[amend] = live.padEnd(level.beats, WAIT);
  else if (scripts.length < level.roles) scripts.push(live.padEnd(level.beats, WAIT));
  const { states, events } = runTake(level, scripts);
  const solo = tapePaths(level);
  return solo.map(({ role, stops: alone }) => {
    const stops = [];
    states.forEach((state, beat) => {
      const { x, y } = state.actors[role];
      const last = stops[stops.length - 1];
      if (!last || last.x !== x || last.y !== y) stops.push({ x, y, beat });
    });
    const flubs = [];
    events.forEach((beatEvents, i) => {
      for (const event of beatEvents) {
        if (event.type === 'flub' && event.role === role) flubs.push({ x: event.from[0], y: event.from[1], beat: i + 1 });
      }
    });
    const same = stops.length === alone.length && stops.every((stop, i) => stop.x === alone[i].x && stop.y === alone[i].y && stop.beat === alone[i].beat);
    return { role, stops, flubs, solo: same ? null : alone };
  });
}

/**
 * What the doors did on one beat, as they are seen and heard: a door counts as open while
 * its plate is pressed or while somebody (or a crate) stands in the doorway. A `door` event
 * of the simulation only says that a plate was pressed or let go, which is not the same
 * thing: a door whose plate is let go stays open while its doorway is occupied, and shuts,
 * with no event at all, on the beat the doorway is left.
 * @param {object} level
 * @param {object} before the state the beat started from
 * @param {object} after the state the beat ended in
 * @returns {{colour: string, open: boolean, held: boolean}[]} one entry per colour whose
 *   doors changed, or whose plate was let go while a doorway kept a door open (`held`, with
 *   `open` true). When one door of a colour shuts and another is held, `open` is false.
 */
export function doorChanges(level, before, after) {
  const changes = [];
  if (!before || !after) return changes;
  for (const colour of COLOURS) {
    const tiles = level.doors.filter((door) => door[2] === colour);
    let opened = false;
    let shut = false;
    let stayed = false;
    for (const [x, y] of tiles) {
      const was = isDoorOpen(level, before, x, y);
      const is = isDoorOpen(level, after, x, y);
      if (!was && is) opened = true;
      else if (was && !is) shut = true;
      else if (was && is) stayed = true;
    }
    const letGo = before.openDoors[colour] && !after.openDoors[colour];
    if (shut) changes.push({ colour, open: false, held: false });
    else if (opened) changes.push({ colour, open: true, held: false });
    else if (letGo && stayed) changes.push({ colour, open: true, held: true });
  }
  return changes;
}

/**
 * The role that stood in the way of a blocked move. Roles act in role order within a beat,
 * so when the blocked role acted the earlier roles had already moved (they are where the
 * beat left them) and the later ones had not (they are where the beat found them).
 * @param {object} event a flub or bump event
 * @param {object} before the state the beat started from
 * @param {object} [after] the state the beat ended in
 * @returns {number} the role, or -1 when no actor was on that tile
 */
export function blockingRole(event, before, after = before) {
  if (!event.to) return -1;
  const [x, y] = event.to;
  const count = Math.max(before?.actors.length ?? 0, after?.actors.length ?? 0);
  for (let role = 0; role < count; role += 1) {
    if (role === event.role) continue;
    const actor = (role < event.role ? after : before)?.actors[role];
    if (actor && actor.x === x && actor.y === y) return role;
  }
  return -1;
}

/** Non-wait actions in the scene's tapes: taken off the step counter and the par. */
export function tapeSteps(level) {
  return countSteps(level.given);
}

/** Par for the roles the player records, or null when the scene has no par. */
export function playerPar(level) {
  return level.par === null ? null : level.par - tapeSteps(level);
}

/**
 * The ribbons a scene offers: Improv (tape scenes) or Clean, and Brisk only when the scene
 * has a par. A scene has no par when no slower way to solve it exists: the builder leaves
 * it out, so that Brisk is never given away with every solve (QA finding F13).
 */
export function ribbonKinds(level) {
  return level.par === null ? [level.improv ? 'improv' : 'clean'] : [level.improv ? 'improv' : 'clean', 'brisk'];
}

export class PlayFlow {
  /**
   * @param {object} options
   * @param {object} options.level parsed level
   * @param {object} options.host receives sync, card, toast, announce, sound, snap, move,
   *   curtain, celebrate, solved, progress, help and exit calls (see play.js), and, if it
   *   has them, music (the notes of a beat, see score.js), hush, judge (how the press
   *   being played sat on the pulse, see tempo.js; null when there is none), counting (true
   *   while a take is being counted in) and recount (counts the take in again; true when
   *   it did)
   * @param {{set: Function, clear: Function}} options.clock timers
   * @param {() => boolean} [options.isReduced] reduced motion
   * @param {boolean} [options.isLast] last scene of the game
   * @param {string} [options.label] "Act I · Scene 1"
   * @param {{recorded: string[], live: string}} [options.saved] a rehearsal to restore
   * @param {string[]} [options.nudges] the scene's nudges, mildest first (PRD 4.7)
   * @param {{fails: number, shown: number}} [options.help] failed curtains and nudges
   *   shown so far, from an earlier visit to the scene
   * @param {() => boolean} [options.isTouch] the player is on a touch screen: name buttons,
   *   not keys
   * @param {{label: string, name: string, line: string}} [options.actCard] the title card
   *   of the act this scene opens, shown before the scene's first card
   * @param {() => boolean} [options.showPar] whether the status line may name the par: only
   *   once the scene has been solved, because in a scene with no beat to spare the number
   *   gives the plan away (sixth review, W02)
   * @param {string} [options.primer] a line for the scene's first card that gives the rules
   *   in short, for a player who starts in a later act and has solved nothing yet
   * @param {boolean} [options.nudgesOpen] whether nudges asked for on an earlier visit are
   *   on screen from the start. False for a scene that is already solved or is being
   *   rehearsed again: there they come back only when asked for (W07)
   * @param {() => number|null} [options.pulse] a beat of "Play in tempo" in ms, or null when
   *   the player sets the time: opening night then runs at that tempo
   */
  constructor({ level, host, clock, isReduced = () => false, isLast = false, label = '', saved = null, nudges = [], help = null, isTouch = () => false, actCard = null, showPar = () => true, nudgesOpen = true, primer = '', pulse = () => null }) {
    Object.assign(this, { level, host, clock, isReduced, isLast, label, nudges, isTouch, actCard, showPar, primer, pulse });
    this.help = { fails: help?.fails ?? 0, shown: Math.min(help?.shown ?? 0, nudges.length) };
    // A nudge that was asked for stays on screen until the player hides it or solves the scene.
    this.nudgeOpen = Boolean(nudgesOpen) && this.help.shown > 0;
    this.cardAt = null;
    this.routes = { key: null, paths: [] };
    this.goal = goalOf(level);
    this.session = createSession(level);
    this.restored = false;
    let restoredBack = null;
    if (saved) {
      try {
        const restored = createSession(level, saved);
        if (restored.liveRole > restored.locked || restored.beat > 0 || restored.amending !== null) {
          // A rehearsal that was left after a take's last beat but before the next role's
          // card (while Hold was still playing out, say) goes on to that role here, so the
          // scene opens on the card of the role that is to be played, not of the one that
          // is finished. Undo at the first beat leads back into the finished take.
          let back = null;
          if (restored.canAdvance) {
            const amended = restored.amending;
            const before = snapshotOf(restored);
            restored.nextTake();
            if (amended !== null) back = { ...before, live: before.live.slice(0, -1), role: restored.liveRole };
          }
          this.session = restored;
          this.restored = true;
          restoredBack = back;
        }
      } catch {
        /* a save that no longer fits the scene is ignored */
      }
    }
    this.phase = 'idle';
    this.mode = 'play';
    this.playhead = null;
    this.replay = null;
    this.preview = null;
    this.discarded = null;
    // After an amended take, Undo at the first beat of the role that follows goes back into it.
    this.back = restoredBack;
    // True while the toast on screen is about the beat just played (see clearBeatToast).
    this.beatToast = false;
    // How many more beats the toast on screen may stay up before a beat takes it down (Z01).
    this.linger = 0;
    // The take and beat at which the "blocked so far" line was shown: it is said once a
    // take (Y02), and again when that beat is taken back by Undo or Retake (Z01).
    this.soFarNoted = null;
    // The same for the sentence a screen reader hears (Z04).
    this.soFarHeard = null;
    // True once the line about a tape moving before the player has been shown in this scene.
    this.orderNoted = false;
    this.paused = false;
    this.run = null;
    this.cardUp = false;
    this.actUp = false;
    this.guarding = false;
    this.lastPressAt = -Infinity;
  }

  get reduced() {
    return Boolean(this.isReduced());
  }

  get tweenMs() {
    return this.reduced ? 0 : 140;
  }

  /** The name of a control as this player knows it: a key, or a button on a touch screen. */
  control(key, button) {
    return this.isTouch() ? button : key;
  }

  /**
   * True from a take's last beat until its card has been up for KEY_GUARD_MS: movement and
   * wait keys that arrive in that time were typed ahead and are dropped.
   */
  typedAhead() {
    return this.cardAt === null || this.clock.now() - this.cardAt < KEY_GUARD_MS;
  }

  /* ------------------------------------------------------- sequences */

  begin(sequence) {
    this.stop();
    this.run = { sequence, timer: null, remaining: null, holding: false, skipping: false };
    this.pump();
  }

  stop() {
    const run = this.run;
    this.run = null;
    if (run && run.timer !== null) this.clock.clear(run.timer);
  }

  /** Runs the current sequence until it waits for time, for the player, or ends. */
  pump() {
    const run = this.run;
    while (run && run === this.run) {
      const { done, value } = run.sequence.next();
      if (done) {
        if (this.run === run) this.run = null;
        return;
      }
      if (run.skipping) continue;
      if (value === HOLD) {
        run.holding = true;
        return;
      }
      if (value > 0) {
        this.arm(run, value);
        return;
      }
    }
  }

  arm(run, ms) {
    if (this.paused) {
      run.remaining = ms;
      return;
    }
    run.remaining = null;
    run.due = this.clock.now() + ms;
    run.timer = this.clock.set(() => {
      run.timer = null;
      if (run === this.run) this.pump();
    }, ms);
  }

  /** Lets go of a card that waits for the player. */
  release() {
    const run = this.run;
    if (!run || !run.holding) return;
    run.holding = false;
    this.pump();
  }

  /** Fast-forwards the running sequence to its end. */
  skip() {
    const run = this.run;
    if (!run) return;
    run.skipping = true;
    run.holding = false;
    run.remaining = null;
    if (run.timer !== null) this.clock.clear(run.timer);
    run.timer = null;
    this.pump();
  }

  /** Freezes timed sequences (the menu is open). */
  pause() {
    if (this.paused) return;
    this.paused = true;
    const run = this.run;
    if (run && run.timer !== null) {
      this.clock.clear(run.timer);
      run.timer = null;
      run.remaining = Math.max(1, run.due - this.clock.now());
    }
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    const run = this.run;
    if (run && run.remaining !== null) this.arm(run, run.remaining);
  }

  setPhase(phase) {
    this.phase = phase;
    this.host.sync();
  }

  *curtainTo(to, ms) {
    if (this.run?.skipping) {
      this.host.curtain(to, 0);
      return;
    }
    this.host.sound('curtain');
    const dur = this.reduced ? Math.min(ms, 120) : ms;
    this.host.curtain(to, dur);
    yield dur + 30;
  }

  /* ----------------------------------------------------------- start */

  /**
   * Shows the scene's first card; it stays until a key or a tap. When the scene opens an
   * act, the act's title card comes first and waits in the same way.
   */
  start() {
    this.begin(this.introSequence());
  }

  *introSequence() {
    this.host.snap(this.session.state);
    this.host.curtain(0, 0);
    this.setPhase('intro');
    if (this.actCard) {
      this.host.card('act', this.actCard);
      this.host.sound('overture');
      this.host.announce(`${this.actCard.label}: ${this.actCard.name}. ${this.actCard.line} ${this.isTouch() ? 'Tap' : 'Press Enter'} to go on.`);
      this.actUp = true;
      yield HOLD;
      this.actUp = false;
    }
    const card = this.takeCard(true);
    this.host.card('take', card);
    this.host.sound('clapper');
    this.host.announce(`${this.label}: ${this.level.title}. ${[card.direction, ...card.notes].filter(Boolean).join(' ')}`);
    yield HOLD;
    this.host.card(null);
    this.setPhase('play');
    this.host.sound('curtain');
    this.host.curtain(1, this.reduced ? 120 : 560);
    if (this.restored) this.host.toast('Rehearsal restored');
    if (this.session.status !== 'playing') yield* this.endOfTakeSequence([]);
  }

  /**
   * What the clapper card says for the role that is now live.
   * @param {boolean} first the scene's first card
   * @param {number|null} [amended] the role whose amended take has just been recorded
   */
  takeCard(first, amended = null) {
    const { session, level } = this;
    const role = session.liveRole;
    const taped = session.locked;
    const many = taped > 1;
    const notes = [];
    let direction = '';
    if (first) direction = level.direction;
    const amending = first ? session.amending : null;
    if (amending !== null) {
      // A rehearsal restored in the middle of a re-recorded take (X09).
      notes.push(`You were re-recording Role ${roleStyle(amending).letter}. The other takes replay beside you.`);
    } else if (!first && amended !== null) {
      // Back from re-recording an earlier role: say that it is kept, and whose turn it is.
      notes.push(`Role ${roleStyle(amended).letter}'s new take is in. ${role - taped > 1 || taped > 0 ? 'Every take so far replays' : 'It replays'} beside you.`);
      // The take that was set aside for it is back, beats and all (X02).
      if (session.beat > 0) notes.push(`Role ${roleStyle(role).letter}'s take is back where you left it, at beat ${session.beat + 1}.`);
    } else if (first && taped > 0) {
      notes.push(`Role${many ? 's' : ''} ${listLetters(taped)} ${many ? 'are' : 'is'} already on tape. You can't re-record ${many ? 'them' : 'it'}, but you can get in ${many ? 'their' : 'its'} way.`);
      notes.push(`Once the curtain is up, Watch tapes${this.control(' (T)', '')} plays ${many ? 'them' : 'it'} alone; the floor lines show where ${many ? 'they go' : 'it goes'}.`);
    } else if (!first && taped > 0) {
      notes.push(role - taped === 1 && taped === 1 ? 'The tape and your earlier take replay beside you.' : 'The tapes and your earlier takes replay beside you.');
    } else if (!first) {
      notes.push(`Your earlier ${role === 1 ? 'take replays' : 'takes replay'} beside you.`);
    }
    // A rehearsal restored at a later take opens on the scene's card, and says where it stands.
    const later = first && amending === null && role > taped;
    if (later) notes.push(taped > 0 ? 'The tapes and your earlier takes replay beside you.' : `Your earlier ${role === 1 ? 'take replays' : 'takes replay'} beside you.`);
    if (first && !later && this.primer) notes.push(this.primer);
    let goal = null;
    if (this.goal && this.pulse()) {
      if (first && !later) goal = TEMPO_GOAL[this.goal];
      else goal = this.laterGoal();
    }
    if (goal) notes.push(goal);
    // In a scene without a handoff the first card still says that there is a pulse to move to.
    else if (first && !later && amending === null && !this.goal && this.pulse()) notes.push(TEMPO_PLAIN);
    return {
      first,
      role,
      taped,
      takeNo: role - taped + 1,
      takeTotal: level.roles - taped,
      // True when the card opens on a take that re-records a role: it is not "take n of m".
      rerecord: amending !== null,
      label: this.label,
      title: level.title,
      direction,
      notes,
      // The one of the notes that is the goal of "Play in tempo".
      goal,
      // Every take card waits for the player; only a scene's first card takes the whole screen.
      waits: true,
    };
  }

  /* -------------------------------------------------------- commands */

  /**
   * @param {string} command U, D, L, R, W, undo, retake, prev, hold, continue, tapes, nudge,
   *   hide-nudge, amend0 to amend3 or tap
   * @param {string} [source] 'keyboard', 'touch', 'mouse' or 'pointer'
   * @param {boolean} [repeat] the press is the auto-repeat of a held key
   */
  command(command, source = 'keyboard', repeat = false) {
    if (this.phase === 'idle' || this.paused) return;
    // A held key never lifts a card.
    if (repeat && (this.phase === 'intro' || this.phase === 'interlude')) return;
    if (REHEARSE.includes(command)) {
      this.rehearse(command);
      return;
    }
    // While the solved scene is being shown, and on its result card, the scene is over: no
    // nudge is asked for or hidden, no role re-recorded.
    if (command === 'nudge' || command === 'hide-nudge' || AMEND.test(command)) {
      // On a scene's first card they only lift the card, like every other game key.
      if (this.phase === 'intro') {
        this.release();
        return;
      }
      if (['solved-intro', 'opening', 'result'].includes(this.phase)) return;
    }
    if (command === 'nudge') {
      this.nudge();
      return;
    }
    if (command === 'hide-nudge') {
      this.hideNudge();
      return;
    }
    const pick = AMEND.exec(command);
    if (pick) {
      this.amend(Number(pick[1]));
      return;
    }
    const isMove = MOVES.includes(command);
    const tap = command === 'tap';
    switch (this.phase) {
      case 'play':
        // A press that comes right on the heels of the one that lifted a between-takes card
        // belonged to the card, not the take. The guard ends with the first gap.
        // H and T count too: H on the heels of the lifting press would hold the whole take.
        if ((isMove || tap || command === 'hold' || command === 'tapes') && this.guarding) {
          const now = this.clock.now();
          if (now - this.lastPressAt < LIFT_GUARD_MS) {
            this.lastPressAt = now;
            break;
          }
          this.guarding = false;
        }
        if (tap && source === 'touch' && this.host.counting?.()) {
          // A tap on the stage while the take is being counted in is a player who thinks the
          // take has to be started, not a wait: no beat is recorded. The Wait button still waits.
          this.host.toast(TAP_IN_COUNT);
          this.beatToast = true;
          this.linger = 0;
          break;
        }
        if (isMove) this.act(command);
        else if (tap && source === 'touch') this.act('W');
        else if (command === 'hold') this.hold();
        else if (command === 'tapes') this.watchTapes();
        break;
      case 'intro':
        // The first card of a scene (and an act's title card before it) is lifted by Enter,
        // Space, a tap or any other game key. The press that lifts it is never played, the
        // same as on the card between takes: play starts with the press after that.
        this.release();
        break;
      case 'interlude': {
        // The between-takes card stays until the player lifts it, and the press that lifts
        // it is never played, so nothing can be recorded while the card is in view.
        // Nothing touches the card before it is on screen, so keys typed past the end of a
        // take never become the first beats of the next role. Once it is up, Enter, Space,
        // a tap, H or T lift it at once. A step lifts it only when it is deliberate: the
        // card has been up for a moment and the step is not part of a burst.
        if (!(isMove || tap || LIFTS.includes(command))) break;
        const now = this.clock.now();
        const burst = now - this.lastPressAt < BURST_GAP_MS;
        this.lastPressAt = now;
        if (!this.cardUp) break;
        if (STEPS.includes(command) && (this.typedAhead() || burst)) break;
        // Only the lifting press itself, and any press right on its heels, is kept out of
        // the new take (see LIFT_GUARD_MS).
        this.guarding = true;
        this.release();
        break;
      }
      case 'solved-intro':
      case 'opening':
        // Opening night is the payoff, and the player's hands are still on the keys: only
        // a press that is meant for it skips to the result card.
        if (skipsOpening(command, source)) this.skip();
        break;
      case 'preview':
        this.skip();
        // The key that stops the tapes is not played. Say so, or a line typed straight
        // away is recorded one beat short without a sign (Y04).
        if ((isMove || command === 'hold') && this.phase === 'play') {
          this.host.toast('Back to your take');
          this.beatToast = true;
          this.linger = 0;
        }
        break;
      case 'stuck':
        // Only an explicit Enter acts here, and it does the gentle thing: one beat back.
        // A stray click or tap does nothing.
        if (command === 'continue') this.rehearse('undo');
        break;
      case 'result':
        if (command === 'continue') this.host.exit('next');
        break;
      // idle never gets here
    }
  }

  /** A button on a card was pressed. */
  cardAction(action) {
    if (this.phase === 'idle' || this.paused) return;
    if (REHEARSE.includes(action)) this.rehearse(action);
    else if (AMEND.test(action)) this.amend(Number(AMEND.exec(action)[1]));
    else if (action === 'nudge') this.nudge();
    else if (action === 'hide-nudge') this.hideNudge();
    else if (action === 'skip') {
      if (this.offer().skip) this.host.exit('skip');
    } else if (action === 'replay' && this.session.status === 'solved') this.begin(this.openingSequence(true));
    else if (action === 'next' || action === 'again' || action === 'scenes') this.host.exit(action);
  }

  act(action) {
    const session = this.session;
    const events = session.act(action);
    if (!events) return;
    this.guarding = false;
    this.lastPressAt = this.clock.now();
    this.discarded = null;
    this.back = null;
    this.beatPassed();
    session.note(this.host.judge?.() ?? null);
    const staged = this.staged(events);
    this.host.move(session.state, staged, this.tweenMs);
    this.playEvents(staged, session.liveRole, action, session.states[session.beat - 1], session.state);
    this.playNotes(staged, session.beat - 1);
    this.noteHandoff(session.beat - 1);
    this.noteBlocked(events, session.states[session.beat - 1], session.state, session.beat);
    this.describeBeat(events, session.states[session.beat - 1], session.state);
    this.host.progress();
    this.host.sync();
    if (session.status !== 'playing') this.begin(this.endOfTakeSequence([], true));
  }

  hold() {
    const session = this.session;
    if (session.status !== 'playing') return;
    const from = session.beat;
    this.clearBeatToast();
    session.hold();
    this.discarded = null;
    this.back = null;
    const { states, events } = session;
    const frames = [];
    for (let beat = from; beat < session.beat; beat += 1) {
      frames.push({ state: states[beat + 1], events: events[beat], beat: beat + 1 });
    }
    this.host.progress();
    this.begin(this.endOfTakeSequence(frames, true));
  }

  /* ------------------------------------------------------ nudge and skip */

  /** What the player may ask for now: a nudge, a further nudge, skipping the scene. */
  offer() {
    return helpOffer(this.help.fails, this.nudges.length, this.help.shown);
  }

  /** The nudges on screen: the ones the player has asked for, unless they are hidden. */
  shownNudges() {
    return this.nudgeOpen ? this.nudges.slice(0, this.help.shown) : [];
  }

  /** True when a nudge has been asked for and is now out of sight. */
  nudgeHidden() {
    return !this.nudgeOpen && this.help.shown > 0 && this.offer().nudge;
  }

  /**
   * Shows the next nudge, or the last one again. Before one is on offer the request is
   * turned down with a line that says when it will be.
   */
  nudge() {
    // A solved scene has no use for a nudge, and its count must not go back into the save.
    if (this.session.status === 'solved') return;
    const offer = this.offer();
    if (!offer.nudge) {
      this.refuse(this.nudges.length ? `A nudge is offered after ${NUDGE_AFTER} curtains that don't work` : '');
      return;
    }
    // A hidden nudge comes back as it was; only a nudge in view is followed by the next one.
    if (this.nudgeHidden()) this.nudgeOpen = true;
    else if (offer.more) {
      this.help.shown += 1;
      this.host.help({ ...this.help });
    }
    this.nudgeOpen = true;
    this.host.sound('ui');
    this.host.announce(`Nudge: ${this.nudges[this.help.shown - 1]}`);
    if (this.phase === 'stuck') this.host.card('stuck', this.stuckCard());
    this.host.sync();
  }

  /** Takes the nudge off the screen. It can be asked for again; the count is kept. */
  hideNudge() {
    if (!this.nudgeOpen) return;
    this.nudgeOpen = false;
    this.host.sound('ui');
    this.host.announce('Nudge hidden.');
    if (this.phase === 'stuck') this.host.card('stuck', this.stuckCard());
    this.host.sync();
  }

  /**
   * Undo, retake and previous role. They work from every phase and cancel whatever is
   * running, except when there is nothing for them to do: then nothing changes at all.
   */
  rehearse(op) {
    if (this.phase === 'preview') {
      this.skip();
      return;
    }
    if (this.phase === 'intro') {
      // Z, R and P on the first card only lift it.
      this.release();
      return;
    }
    const before = this.session;
    const base = before.locked;
    const snapshot = snapshotOf(before);
    const amending = before.amending;
    let next = before;
    let crossed = false;
    let toast = '';
    let restoredTake = false;
    if (op === 'prev') {
      if (amending !== null) {
        // Previous role clears takes; while one role is being re-recorded that would be a muddle.
        this.refuse(`Finish Role ${roleStyle(amending).letter}'s take first, or ${this.control('Z at its first beat', 'Undo at its first beat')} to keep the old one`);
        return;
      }
      if (before.liveRole <= base) {
        this.refuse(base ? `Role${base > 1 ? 's' : ''} ${listLetters(base)} ${base > 1 ? 'are' : 'is'} on tape` : '');
        return;
      }
      before.previousRole();
      crossed = true;
      this.discarded = { ...snapshot, role: before.liveRole };
      toast = `Role ${roleStyle(before.liveRole).letter}'s take cleared · ${this.control('Z', 'Undo')} brings it back`;
    } else if (op === 'retake') {
      // On the card between takes R only lifts the card, as it does on a scene's first card.
      // The take behind it can have beats in it (one that was set aside for a re-recording
      // and has just come back), and those are not thrown away from behind a card.
      if (before.beat === 0 || (this.phase === 'interlude' && this.cardUp)) {
        if (this.phase !== 'play') this.skip();
        // An empty take has nothing to clear, but in tempo it can be counted in again.
        else if (this.host.recount?.()) this.host.sound('clapper');
        else this.refuse('');
        return;
      }
      before.retake();
      this.discarded = { ...snapshot, role: before.liveRole };
      toast = `Take cleared · ${this.control('Z', 'Undo')} brings it back`;
    } else if (this.discarded && before.beat === 0 && before.liveRole === this.discarded.role) {
      // Undo straight after a retake or previous-role restores what was thrown away.
      next = createSession(this.level, this.discarded);
      crossed = next.liveRole !== before.liveRole;
      this.discarded = null;
      restoredTake = true;
      // After Prev role it is the earlier role's take that comes back (with the beats of the
      // role that was being played): name that one.
      toast = crossed ? `Role ${roleStyle(before.liveRole).letter}'s take is back` : 'Take restored';
      // Undo straight after picking a role to re-record puts everything back as it was.
      if (amending !== null && next.amending !== amending) {
        crossed = true;
        toast = `Role ${roleStyle(amending).letter} keeps its earlier take`;
      }
    } else if (amending !== null && before.beat === 0) {
      // Undo at the first beat of an amended take calls it off: the earlier take stays.
      before.cancelAmend();
      crossed = true;
      this.discarded = null;
      toast = `Role ${roleStyle(amending).letter} keeps its earlier take`;
      // The take that was set aside for the re-recording is live again (X02).
      if (before.status === 'playing' && before.beat > 0) toast += ` · Role ${roleStyle(before.liveRole).letter} is back at beat ${before.beat + 1}`;
    } else if (this.back && before.beat === 0 && before.liveRole === this.back.role) {
      // Undo straight after an amended take was recorded: back to its last beat.
      next = createSession(this.level, this.back);
      crossed = true;
      this.discarded = null;
      toast = `Back to Role ${roleStyle(next.liveRole).letter}`;
    } else if (before.beat === 0 && before.liveRole > base) {
      // Undo across the take boundary: back to the last beat of the previous role.
      const { recorded, marks } = before;
      const last = recorded.pop();
      next = createSession(this.level, { recorded, live: last.slice(0, -1), marks: { recorded: marks.recorded, live: marks.recorded.at(-1) } });
      crossed = true;
      this.discarded = null;
      toast = `Back to Role ${roleStyle(next.liveRole).letter}`;
    } else if (before.beat === 0) {
      if (this.phase !== 'play') this.skip();
      else this.refuse('');
      return;
    } else {
      before.undo();
      this.discarded = null;
    }

    this.back = null;
    this.settle(next, { glide: op === 'undo' && !crossed && !restoredTake, sound: op === 'undo' ? 'undo' : 'clapper', toast });
  }

  /**
   * Re-records one role and keeps every other take (PRD 4.4). Allowed while rehearsing, on
   * the between-takes card, on the "not working yet" card and, for a missed handoff, on the
   * result card, for any role that has a take and is not on tape. Undo straight afterwards puts everything back as it was.
   * @param {number} role 0-based
   */
  amend(role) {
    if (this.phase === 'preview') {
      this.skip();
      return;
    }
    // (On a scene's first card a number only lifts the card: see command().)
    if (!['play', 'interlude', 'stuck', 'result'].includes(this.phase) || role >= this.level.roles) return;
    const session = this.session;
    const letter = roleStyle(role).letter;
    if (this.phase === 'result' && role === session.liveRole) {
      this.rehearse('retake');
      return;
    }
    if (role < session.locked) {
      this.refuse(`Role ${letter} is on tape and cannot be re-recorded`);
      return;
    }
    if (role === session.liveRole) {
      this.refuse(`You are playing Role ${letter}: ${this.control('R', 'Retake')} runs its take again`);
      return;
    }
    if (!session.canAmend(role)) {
      this.refuse(`Role ${letter} has no take yet`);
      return;
    }
    const snapshot = snapshotOf(session);
    const was = { role: session.liveRole, amending: session.amending, beat: session.beat, unfinished: session.status === 'playing' };
    session.amend(role);
    this.discarded = { ...snapshot, role };
    this.back = null;
    // What becomes of a take that was under way is said, not left to be found out (X02): a
    // role's first take is set aside and comes back; a re-recording that was not finished
    // is dropped and that role keeps the take it had.
    let kept = 'the other takes are kept';
    if (was.unfinished && was.beat > 0) {
      kept = was.amending === null
        ? `the other takes are kept, and Role ${roleStyle(was.role).letter}'s unfinished take comes back afterwards`
        : `Role ${roleStyle(was.role).letter} keeps its earlier take, like the others`;
    }
    this.settle(session, { sound: 'clapper', toast: `Re-recording Role ${letter} · ${kept} · ${this.control('Z', 'Undo')} now puts the old take back`, passing: true });
  }

  /**
   * Puts a session on stage after a rehearsal command: whatever was running stops, cards
   * come down and play goes on from where the session stands.
   */
  settle(next, { glide = false, sound, toast = '', passing = false }) {
    this.stop();
    this.cardUp = false;
    this.guarding = false;
    this.session = next;
    this.host.card(null);
    this.mode = 'play';
    this.replay = null;
    this.preview = null;
    this.playhead = null;
    this.host.celebrate(false);
    this.host.hush?.();
    this.phase = 'play';
    if (glide) this.host.move(next.state, [], this.reduced ? 0 : 90);
    else this.host.snap(next.state);
    this.host.curtain(1, this.reduced ? 120 : 320);
    this.host.sound(sound);
    // A "blocked so far" line whose beat has been taken back, or that belongs to another
    // take, may be said again (Z01, Z04).
    const key = takeKey(next);
    for (const name of ['soFarNoted', 'soFarHeard']) {
      const noted = this[name];
      if (noted && (noted.take !== key || next.beat < noted.beat)) this[name] = null;
    }
    if (!toast) this.clearBeatToast();
    this.beatToast = false;
    this.linger = 0;
    if (toast) {
      this.host.toast(toast);
      this.beatToast = passing;
    }
    // A plain step back has no toast: say where the take now stands (W10).
    else if (next.status === 'playing') this.host.announce(`Back to beat ${next.beat + 1} of ${this.level.beats}.`);
    this.host.progress();
    this.host.sync();
    if (next.status !== 'playing') this.begin(this.endOfTakeSequence([]));
  }

  refuse(toast) {
    this.host.sound('bump');
    if (toast) {
      this.host.toast(toast);
      this.beatToast = false;
      this.linger = 0;
    }
  }

  /**
   * Takes down a toast that was only true of the beat before (a flub that was named, or
   * "Undo now puts the old take back"), so that it does not hang over the beats that follow
   * and say something that no longer holds (X10).
   */
  clearBeatToast() {
    this.linger = 0;
    if (!this.beatToast) return;
    this.beatToast = false;
    this.host.untoast?.();
  }

  /**
   * A beat is about to be played: the toast about the beat before comes down, unless it
   * was given some beats to stay (the "blocked so far" line, which is long and is said
   * once: Z01).
   */
  beatPassed() {
    if (this.beatToast && this.linger > 0) this.linger -= 1;
    else this.clearBeatToast();
  }

  /* ---------------------------------------------------- end of a take */

  /**
   * @param {object[]} frames beats still to be shown (after Hold)
   * @param {boolean} [fresh] the curtain has just fallen on a take the player finished, as
   *   opposed to a position that was restored: only those count as failed curtains
   */
  *endOfTakeSequence(frames, fresh = false) {
    const session = this.session;
    const status = session.status;
    this.cardAt = null;
    this.phase = status === 'solved' ? 'solved-intro' : session.canAdvance ? 'interlude' : 'stuck';
    if (this.phase === 'stuck' && fresh) {
      this.help.fails += 1;
      this.host.help({ ...this.help });
    }
    if (status === 'solved') {
      // A solved scene needs no nudge: it goes out of sight and comes back only if asked for.
      this.nudgeOpen = false;
      const marks = {};
      if (this.performance()?.earned) marks.inTime = true;
      if (this.handoff()?.together) marks.handoff = true;
      this.host.solved({ ...session.ribbons, ...marks }, session.steps);
    }
    this.host.sync();

    for (const frame of frames) {
      if (this.run.skipping) break;
      const staged = this.staged(frame.events);
      this.host.move(frame.state, staged, this.tweenMs);
      this.playEvents(staged, session.liveRole, 'W', session.states[frame.beat - 1], frame.state);
      this.playNotes(staged, frame.beat - 1, true);
      this.noteBlocked(frame.events, session.states[frame.beat - 1], frame.state, frame.beat);
      this.playhead = frame.beat;
      this.host.sync();
      yield frame.events.length ? 150 : 50;
    }
    if (frames.length) {
      this.host.move(session.state, [], 0);
      this.playhead = null;
      this.host.sync();
    }
    yield this.tweenMs + 60;

    // The curtain is coming down: a line about the last beats must not hang over the card
    // for the next take (Y05).
    if (this.phase !== 'solved-intro') this.clearBeatToast();
    if (this.phase === 'interlude') {
      yield* this.curtainTo(0, 240);
      // After an amended take the new script goes into its role's place and play returns to
      // the first role without a take. Undo there leads back to the amended take's last beat.
      const amended = session.amending;
      const before = snapshotOf(session);
      session.nextTake();
      this.back = amended === null ? null : { ...before, live: before.live.slice(0, -1), role: session.liveRole };
      this.host.snap(session.state);
      this.host.progress();
      this.host.sync();
      const card = this.takeCard(false, amended);
      this.host.card('take', card);
      this.cardUp = true;
      this.cardAt = this.clock.now();
      this.host.sound('clapper');
      const style = roleStyle(session.liveRole);
      this.host.announce(`Take ${card.takeNo} of ${card.takeTotal}. You are now Role ${style.letter}, ${style.name}. ${card.notes.join(' ')} ${this.isTouch() ? 'Tap' : 'Press Enter'} to begin the take.`);
      // The card waits for the player. It is taken away whole before play resumes, so no
      // press is ever recorded behind it.
      yield HOLD;
      this.cardUp = false;
      this.host.card(null);
      this.setPhase('play');
      this.host.sound('curtain');
      this.host.curtain(1, this.run.skipping ? 0 : this.reduced ? 120 : 320);
    } else if (this.phase === 'stuck') {
      this.host.sound('stuck');
      const card = this.stuckCard();
      this.host.card('stuck', card);
      this.host.announce(`The scene isn't working yet. ${card.why} ${card.advice}`);
    } else {
      this.host.sound('mark');
      yield* this.openingSequence(false);
    }
  }

  stuckCard() {
    const { session, level } = this;
    const empty = level.marks.filter(([x, y]) => !session.state.actors.some((a) => a.x === x && a.y === y)).length;
    const why = empty === 0
      ? 'Every role has to be recorded.'
      : `${empty === 1 ? 'One mark is' : `${empty} marks are`} still empty at the curtain.`;
    const offer = this.offer();
    const nudges = this.shownNudges();
    const hidden = this.nudgeHidden();
    // Every other role with a take can be recorded again on its own; the rest are kept.
    const amend = [];
    for (let role = session.locked; role < level.roles; role += 1) {
      if (session.canAmend(role)) amend.push({ role, letter: roleStyle(role).letter });
    }
    const live = roleStyle(session.liveRole).letter;
    let advice = `${this.control('Z', 'Undo')} steps back a beat; ${this.control('R', 'Retake')} runs ${amend.length ? `Role ${live}'s` : 'the'} take again.`;
    if (amend.length) advice += ' Or re-record one other role: the rest are kept.';
    if (offer.nudge && !nudges.length && !hidden) {
      advice = amend.length
        ? `Step back a beat, run Role ${live}'s take again, re-record one other role, or ask for a nudge${this.control(' (N)', '')}.`
        : `Step back a beat, run the take again, or ask for a nudge${this.control(' (N)', '')}.`;
    }
    return {
      why,
      advice,
      liveLetter: live,
      amend,
      nudges,
      // The button reads "Need a nudge?" first and "Another nudge" while one is left.
      // "Show the nudge" brings back one that was hidden.
      nudgeButton: hidden ? 'Show the nudge' : offer.more ? (nudges.length ? 'Another nudge' : 'Need a nudge?') : '',
      canSkip: offer.skip,
      skipButton: offer.skip ? 'Skip scene' : '',
      last: this.isLast,
    };
  }

  /**
   * Opening night: the whole final run, every role solid, then the curtain call. The first
   * showing runs at a pace that can be followed (see openingPace), holds the final pose for
   * a second and then brings up the result card; Enter, the Skip button or a mouse click on
   * the stage skips straight to the card (see skipsOpening), and "Replay" on the card runs
   * it again.
   */
  *openingSequence(again) {
    const session = this.session;
    // The scripts in role order, whichever role was recorded last.
    const scripts = session.scripts;
    const replay = replayFrames(this.level, scripts);
    const beats = replay.events.length;
    this.phase = 'solved-intro';
    this.cardUp = false;
    this.host.card(null);
    this.host.celebrate(false);
    this.host.sync();
    yield again ? 0 : 80;
    yield* this.curtainTo(0, again ? 460 : 220);
    this.mode = 'opening';
    this.replay = { scripts, ...replay };
    this.playhead = 0;
    this.host.snap(replay.states[0]);
    this.host.sync();
    this.host.card('opening', { title: this.level.title });
    this.cardAt = this.clock.now();
    this.host.sound('overture');
    this.host.announce('The scene works. Opening night!');
    yield this.reduced ? 350 : again ? 1000 : 520;
    this.host.card(null);
    this.setPhase('opening');
    yield* this.curtainTo(1, again ? 560 : 260);
    const pace = this.pulse() ?? (again ? REPLAY_PACE_MS : openingPace(beats));
    const landed = this.landed();
    const notes = openingNotes({
      act: this.level.act, events: replay.events, roles: this.level.roles, taped: this.level.given.length, pace,
      timing: scripts.map((_, role) => session.marksOf(role)),
      rings: landed.map(({ give, take }) => ({ beat: take.beat, roles: [give.role, take.role] })),
    });
    let began = this.clock.now();
    for (let beat = 0; beat < beats; beat += 1) {
      if (this.run.skipping) break;
      this.host.move(replay.states[beat + 1], replay.events[beat], this.reduced ? 0 : Math.min(170, pace - 20));
      this.playEvents(replay.events[beat], -1, null, replay.states[beat], replay.states[beat + 1]);
      const { triad, seventh } = chordAt(this.level.act, beat, beats);
      this.host.music?.(notes[beat], { beat, pace }, [...triad, seventh]);
      // The handoff is the award of tempo: on opening night it is named on the beat it lands.
      const rung = landed.find(({ take }) => take.beat === beat);
      if (rung) this.host.toast(`Handoff landed: Role ${roleStyle(rung.give.role).letter}, then Role ${roleStyle(rung.take.role).letter}`);
      this.playhead = beat + 1;
      this.host.sync();
      began = yield* this.untilBeat(began, (beat + 1) * pace);
    }
    if (this.run.skipping) this.host.hush?.();
    this.host.snap(replay.states[replay.states.length - 1]);
    this.playhead = beats;
    this.host.sync();
    // The final pose stays in view for a moment before the card covers part of it.
    yield this.reduced ? POSE_MS * 0.6 : POSE_MS;

    this.setPhase('result');
    this.host.curtain(1, 0);
    this.host.celebrate(true);
    // The last chord is heard before the hands.
    this.host.sound('applause', { after: 0.7 });
    this.host.sound('fanfare');
    const card = this.resultCard(replay);
    this.host.card('result', card);
    const earned = card.ribbons.filter((r) => r.earned).map((r) => r.name);
    this.host.announce(`Bravo! ${card.summary}. ${earned.length ? `Ribbon${earned.length > 1 ? 's' : ''}: ${earned.join(' and ')}.` : 'No ribbons this time.'}${card.handoff ? ` Handoff ${card.handoff.together ? 'landed' : 'missed'}: ${card.handoff.line}` : ''}`);
    for (let i = 0; i < card.ribbons.length; i += 1) {
      yield i === 0 ? 650 : 380;
      if (card.ribbons[i].earned) this.host.sound('ribbon', { index: i });
    }
  }

  /**
   * Waits until `ms` after `began`. Counted from the first beat, so that late timers do not
   * add up and drag the tempo; but after a stall the beats that were missed are not run
   * through in one go: the replay goes on from where it stood.
   * @returns the `began` to count from now on
   */
  *untilBeat(began, ms) {
    yield Math.max(1, began + ms - this.clock.now());
    const late = this.clock.now() - began - ms;
    return late > STALL_MS && !this.run?.skipping ? began + late : began;
  }

  resultCard(replay) {
    const { level } = this;
    const ribbons = replay.ribbons;
    const par = playerPar(level);
    const steps = replay.steps - tapeSteps(level);
    const list = ribbonKinds(level).map((kind) => {
      if (kind === 'improv') return { kind, earned: true, name: 'Improv', note: 'This scene only works when a tape flubs. You made it happen.' };
      if (kind === 'clean') return { kind, earned: ribbons.clean, name: 'Clean', note: ribbons.clean ? 'Not a single flub.' : this.flubNote(replay) };
      return { kind, earned: ribbons.brisk, name: 'Brisk', note: ribbons.brisk ? `Par ${par} or under.` : `Use ${par} moves or fewer. Waits are free; a bump counts.` };
    });
    return {
      label: this.label,
      title: level.title,
      summary: runSummary({ steps, par, flubs: replay.flubs }),
      ribbons: list,
      // "Play in tempo" has a mark of its own beside the ribbons; it is not one of them.
      tempo: this.performance(),
      handoff: this.handoff(),
      last: this.isLast,
    };
  }

  /** The run as a performance in tempo (tempo.js), or null when it was not played in tempo. */
  performance() {
    const { session } = this;
    const own = session.scripts.map((script, role) => ({ script, marks: session.marksOf(role) })).slice(session.locked);
    return verdict(own.flatMap(({ marks }) => marks), own.map(({ script }) => script).join(''));
  }

  /**
   * The goal line of a later take in tempo. When an earlier take has done its half on the
   * pulse: what is left to do. When its half was off the pulse: which role to record again,
   * since this take cannot land the handoff as things stand. When the earlier takes have no
   * half of it (the second role owns the plate, or pushes first): that it is still to land.
   * @returns {string|null} null in a scene without a handoff
   */
  laterGoal() {
    const { session, level } = this;
    if (!this.goal) return null;
    const crate = this.goal === 'crate';
    const live = session.liveRole;
    const found = handoffs(level, session.scripts);
    const halves = (crate ? found.pushes : found.holds).filter(({ role }) => role !== live);
    if (!halves.length) {
      return crate
        ? 'The handoff is still to land: one role pushes the crate, another pushes it on, each on the pulse.'
        : 'The handoff is still to land: a step onto a plate, then the walk through its door, each on the pulse.';
    }
    const onPulse = ({ role, beat }) => role < level.given.length || session.marksOf(role)[beat]?.mark === 'in';
    if (halves.some(onPulse) || this.landed().length) {
      return crate ? 'An earlier role pushes the crate: push it on, on the pulse.' : 'A ringed beat puts a plate down: go through its door on the pulse.';
    }
    const { role, beat } = halves[0];
    const { letter } = roleStyle(role);
    const how = session.marksOf(role)[beat]?.mark === 'off' ? 'was off the pulse' : 'was played without the pulse';
    return `Role ${letter}'s ${crate ? 'crate push' : 'plate step'} ${how}: ${this.control(`press ${role + 1} to record ${letter} again`, `record ${letter} again`)} and the handoff can be landed.`;
  }

  /**
   * "Play in tempo" was switched on while a take was running: the toast says the goal that
   * the take's card could not show.
   */
  noteTempo() {
    if (!this.goal || this.phase !== 'play' || this.mode === 'preview') return;
    const { session } = this;
    const goal = session.liveRole > session.locked && session.amending === null ? this.laterGoal() : TEMPO_GOAL[this.goal];
    if (goal) this.host.toast(goal);
  }

  /** The handoffs of the takes as they stand that were landed together, up to a beat of the run. */
  landed(beats = this.level.beats) {
    if (!this.goal) return [];
    const { session, level } = this;
    return handoffs(level, session.scripts).pairs.filter((pair) => pair.take.beat < beats && !missesOf(level, pair, (role) => session.marksOf(role)).length);
  }

  /**
   * How the solved run did at the scene's tempo goal: one handoff on the pulse is enough, and
   * every one that was landed is counted. When there is none, the one that came nearest is
   * named, with every role of the player's that missed it: each can be recorded again from the
   * card. Null when the scene has no such goal or nothing was played to the pulse.
   * @returns {{together: boolean, line: string, landed: number, total: number,
   *   again: {role: number, letter: string}|null, missed: {role: number, letter: string}[]}|null}
   *   again: the first of `missed`
   */
  handoff() {
    const { session, level } = this;
    const marksOf = (role) => session.marksOf(role);
    if (!this.goal || !session.scripts.some((_, role) => marksOf(role).some(Boolean))) return null;
    const { pairs } = handoffs(level, session.scripts);
    if (!pairs.length) return null;
    const judged = pairs.map((pair) => ({ pair, misses: missesOf(level, pair, marksOf) }));
    const landed = judged.filter(({ misses }) => !misses.length).map(({ pair }) => pair);
    const total = pairs.length;
    const letter = ({ role }) => roleStyle(role).letter;
    if (landed.length === 1) {
      const [{ kind, give, take }] = landed;
      const line = kind === 'crate' ? `Role ${letter(give)} pushed the crate and Role ${letter(take)} pushed it on` : `Role ${letter(give)} put the plate down and Role ${letter(take)} went through its door`;
      return { together: true, line: `${line}, both on the pulse.`, landed: 1, total, again: null, missed: [] };
    }
    if (landed.length) {
      const names = landed.map(({ give, take }) => `${letter(give)} to ${letter(take)}`);
      return { together: true, line: `${landed.length} handoffs on the pulse: ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`, landed: landed.length, total, again: null, missed: [] };
    }
    const best = judged.reduce((a, b) => (b.misses.length < a.misses.length ? b : a));
    const missed = [...new Set(best.misses.map(({ role }) => role))].map((role) => ({ role, letter: roleStyle(role).letter }));
    return { together: false, line: `${best.misses.map(({ line }) => line).join('. ')}.`, landed: 0, total, again: missed[0], missed };
  }

  /**
   * Says how a handoff went on the beat it was taken up, and before that, at once, when the
   * live role's own half of one was off the pulse: that can still be undone and played again.
   */
  noteHandoff(beat) {
    const { session, level } = this;
    if (!this.goal || !this.pulse()) return;
    const found = handoffs(level, session.scripts);
    const taken = found.pairs.filter((pair) => pair.take.beat === beat);
    if (!taken.length) {
      this.noteGive(found, beat);
      return;
    }
    const misses = taken.map((pair) => missesOf(level, pair, (role) => session.marksOf(role)));
    const clean = misses.findIndex((list) => !list.length);
    if (clean >= 0) {
      const { give, take } = taken[clean];
      this.host.toast(`Handoff landed: Role ${roleStyle(give.role).letter}, then Role ${roleStyle(take.role).letter}, both on the pulse`);
    } else {
      const [miss] = misses[0];
      const { role, line } = miss;
      // Undo takes back the beat just played: only then can the move be played again on the pulse.
      const again = miss.beat === beat ? `, then ${taken[0].kind === 'crate' ? 'push' : miss.side === 'give' ? 'step' : 'go through'} on the pulse` : '';
      this.host.toast(`Handoff missed: ${line} · ${role === session.liveRole ? `${this.control('Z', 'Undo')} takes it back${again}` : `re-record Role ${roleStyle(role).letter} to fix it`}`);
    }
    this.beatToast = true;
    this.linger = 1;
  }

  /**
   * The give side of a handoff, told on its own beat: the live role stepped onto a plate, or
   * pushed a crate onto one or (where the crate is the goal) at all, and was off the pulse.
   * Nothing is said once a handoff has been landed, since one is enough.
   * @param {{holds: object[], pushes: object[]}} found the handoffs of the takes as they stand
   */
  noteGive({ holds, pushes }, beat) {
    const { session } = this;
    const role = session.liveRole;
    const mark = session.marksOf(role)[beat];
    const here = (move) => move.role === role && move.beat === beat;
    const push = pushes.some(here);
    if (mark?.mark !== 'off' || !(holds.some(here) || (push && this.goal === 'crate')) || this.landed().length) return;
    this.host.toast(`${push ? 'Crate push' : 'Plate step'} was ${offNote(mark)}: ${this.control('Z', 'Undo')} takes it back, then ${push ? 'push' : 'step'} on the pulse`);
    this.beatToast = true;
    this.linger = 1;
  }

  /** The beats to mark on the track in tempo: "role/beat" to 'ring' (part of a handoff) or 'landed'. */
  hands(beats) {
    const marked = new Map();
    if (!this.goal || !this.pulse() || this.mode === 'preview') return marked;
    const { holds, pairs } = handoffs(this.level, this.session.scripts);
    const key = ({ role, beat }) => `${role}/${beat}`;
    for (const hold of holds) marked.set(key(hold), 'ring');
    for (const pair of pairs) if (pair.take.beat < beats) for (const side of [pair.give, pair.take]) marked.set(key(side), 'ring');
    for (const pair of this.landed(beats)) for (const side of [pair.give, pair.take]) marked.set(key(side), 'landed');
    return marked;
  }

  /**
   * Why Clean was missed: the first blocked move of the final run, by role and beat, and
   * what to do about it (X05). A flub is any move that is blocked on opening night.
   */
  flubNote(replay) {
    for (let beat = 0; beat < replay.events.length; beat += 1) {
      const event = replay.events[beat].find((e) => e.type === 'flub');
      if (event) {
        const more = replay.flubs > 1 ? `, the first of ${replay.flubs} flubs` : '';
        return `Role ${roleStyle(event.role).letter} was blocked on beat ${beat + 1}${more}: ${this.blocker(event, replay.states[beat], replay.states[beat + 1])}. A blocked move is a flub: wait there instead.`;
      }
    }
    return 'Solve it with no flubs.';
  }

  /* ---------------------------------------------------- tape preview */

  watchTapes() {
    if (this.phase !== 'play' || !this.session.locked) return;
    this.begin(this.previewSequence());
  }

  *previewSequence() {
    const solo = soloTapeRun(this.level);
    const many = this.session.locked > 1;
    this.mode = 'preview';
    this.preview = solo;
    this.playhead = 0;
    this.host.snap(solo.states[0]);
    this.setPhase('preview');
    this.host.toast(`Watching the tape${many ? 's' : ''} alone`);
    yield 350;
    const pace = this.reduced ? 260 : 320;
    let began = this.clock.now();
    for (let beat = 0; beat < solo.events.length; beat += 1) {
      if (this.run.skipping) break;
      this.host.move(solo.states[beat + 1], solo.events[beat], this.reduced ? 0 : 170);
      this.playEvents(solo.events[beat], -1, null, solo.states[beat], solo.states[beat + 1]);
      this.host.music?.(beatNotes({
        act: this.level.act, beat, beats: this.level.beats, ending: 'open', voices: this.voices(solo.events[beat], solo.states[beat].actors.length, -1),
      }), { beat, pace }, chordAt(this.level.act, beat, this.level.beats, 'open').triad);
      this.playhead = beat + 1;
      this.host.sync();
      began = yield* this.untilBeat(began, (beat + 1) * pace);
    }
    if (this.run.skipping) this.host.hush?.();
    yield 800;
    this.mode = 'play';
    this.preview = null;
    this.playhead = null;
    this.host.snap(this.session.state);
    this.setPhase('play');
  }

  /* ------------------------------------------------ sound and speech */

  /**
   * @param {object[]} events the beat's events
   * @param {number} liveRole the live role, or -1 when every role replays
   * @param {string|null} action the live action
   * @param {object} [before] the state the beat started from
   * @param {object} [after] the state the beat ended in: with both, a door is heard when it
   *   opens or shuts on stage, which is not always when its plate changes (see doorChanges)
   */
  playEvents(events, liveRole, action, before = null, after = null) {
    let stepped = false;
    let echoed = false;
    // Two crates or two blocked roles on one beat are heard as one: the same sound twice at
    // the same moment is only louder.
    const heard = new Set();
    const once = (name) => {
      if (!heard.has(name)) this.host.sound(name);
      heard.add(name);
    };
    for (const event of events) {
      if (event.type === 'move') {
        if (event.role === liveRole || liveRole < 0) {
          if (!stepped) this.host.sound('step', { role: event.role });
          stepped = true;
        } else if (!echoed) {
          this.host.sound('echoStep', { role: event.role });
          echoed = true;
        }
      } else once({ bump: 'bump', flub: 'flub', push: 'push' }[event.type] ?? 'plate');
    }
    for (const change of doorChanges(this.level, before, after)) {
      if (!change.held) once(change.open ? 'doorOpen' : 'doorClose');
    }
    if (action === 'W' && events.length === 0) this.host.sound('wait');
  }

  /** What each role on stage does on a beat, for the score. */
  voices(events, roles, live, timing = () => null, ringing = []) {
    return Array.from({ length: roles }, (_, role) => {
      const event = events.find((e) => e.role === role && ['move', 'bump', 'flub'].includes(e.type));
      return { role, kind: event?.type ?? 'wait', action: event?.action ?? 'W', live: role === live, taped: role < this.level.given.length, timing: timing(role), ring: ringing.includes(role) };
    });
  }

  /** The notes of a beat of the take in hand. The last one says how the take ends. */
  playNotes(events, beat, fast = false) {
    const session = this.session;
    const { act, beats } = this.level;
    const ending = session.status === 'solved' ? 'home' : session.canAdvance ? 'open' : 'hang';
    const ringing = this.landed(beat + 1).filter(({ take }) => take.beat === beat).flatMap(({ give, take }) => [give.role, take.role]);
    this.host.music?.(beatNotes({
      act, beat, beats, fast, ending,
      voices: this.voices(events, session.scripts.length, session.liveRole, (role) => session.marksOf(role)[beat]?.mark ?? null, ringing),
    }), null, chordAt(act, beat, beats, ending).triad);
  }

  /**
   * The colour of the shut door a role walked into on this beat, or null. A door is shut for
   * the whole beat when nothing held it open at the beat's start (PRD 4.3).
   * @param {object} event a flub or bump event
   * @param {object} before the state the beat started from
   */
  shutDoor(event, before) {
    if (!before || !event.to) return null;
    const [x, y] = event.to;
    const tile = tileAt(this.level, x, y);
    return isDoor(tile) && !isDoorOpen(this.level, before, x, y) ? tile.toLowerCase() : null;
  }

  /**
   * What stopped a blocked move, in words: "the blue circle door was shut", "a wall was in
   * the way", "Role B was in the way", "a crate was in the way".
   * @param {object} event a flub or bump event
   * @param {object} before the state the beat started from
   * @param {object} [after] the state the beat ended in
   */
  blocker(event, before, after = before) {
    const colour = this.shutDoor(event, before);
    if (colour) return `the ${DOOR_STYLES[colour].name} door was shut`;
    if (!event.to) return 'the way was blocked';
    const [x, y] = event.to;
    if (tileAt(this.level, x, y) === '#') return 'a wall was in the way';
    const actor = blockingRole(event, before, after);
    if (actor >= 0) return `Role ${roleStyle(actor).letter} was in the way`;
    return 'a crate was in the way';
  }

  /** The same in fewer words, for the one "blocked so far" line of a take (Z01). */
  blockerShort(event, before, after = before) {
    const colour = this.shutDoor(event, before);
    if (colour) return `${DOOR_STYLES[colour].name} door shut`;
    if (!event.to) return 'the way is shut';
    const [x, y] = event.to;
    if (tileAt(this.level, x, y) === '#') return 'a wall in the way';
    const actor = blockingRole(event, before, after);
    if (actor >= 0) return `Role ${roleStyle(actor).letter} in the way`;
    return 'a crate in the way';
  }

  /**
   * Says on screen why a blocked move counts, at the beat it happens (W09, X05). The rule
   * (PRD 4.3): a blocked move is a flub in the run opening night will play. So:
   * - a replaying role that walks into a shut door is named, tapes included (W09);
   * - a replaying role of the player's own that is blocked by anything else is named too;
   * - the live role's blocked move, once the whole cast is on stage, is a flub, and the line
   *   says that Undo takes it back (the hint of a1s4 gives the rule);
   * - before that it is a free bump, except into a wall: no later role can move a wall, so
   *   the line warns that it will be a flub. The warning is only given while the live role
   *   is sure to stand where it will on opening night (Y01, see offPlan);
   * - while part of the cast is still to come, a replaying role's blocked move is "blocked
   *   so far", said once a take (Y02). That line stays up longer than the others and comes
   *   back when its beat is undone or the take is cleared (Z01).
   * A tape stopped by an actor or a crate is the point of Act III and gets no line, except
   * the first time the live role stops it on a tile that it leaves on the same beat. In a
   * tape scene flubs cost nothing (there is no Clean ribbon), so only the shut-door line of
   * W09 is shown there.
   * One line a beat: the first that applies.
   */
  noteBlocked(events, before, after = before, beat = this.session.beat) {
    const session = this.session;
    const live = session.liveRole;
    const undo = this.control('Z', 'Undo');
    // Whether a flub costs the player anything in this scene.
    const counts = !this.level.improv;
    const soFar = this.provisional();
    const take = takeKey(session);
    for (const event of events) {
      let line = '';
      let long = false;
      if (event.type === 'flub') {
        const letter = roleStyle(event.role).letter;
        if (event.role === live) line = counts ? `Role ${letter} flubbed: ${this.blocker(event, before, after)} · ${undo} takes it back` : '';
        else if ((counts && event.role >= session.locked) || this.shutDoor(event, before)) {
          // With part of the cast still to come this is not a flub yet: said once a take,
          // and without the word (Y02).
          if (!soFar) line = `Role ${letter} flubbed: ${this.blocker(event, before, after)}`;
          else if (this.soFarNoted?.take !== take) {
            this.soFarNoted = { take, beat };
            line = `Role ${letter} blocked so far: ${this.blockerShort(event, before, after)}. A later role may clear the way`;
            long = true;
          }
        } else if (!this.orderNoted && this.leftBehind(event, before, after)) {
          // Said once a visit to the scene: after that the player knows the order.
          this.orderNoted = true;
          line = `Role ${letter} lost a step: you were still on that tile. A tape moves before you do`;
          long = true;
        }
      } else if (counts && event.type === 'bump' && event.to && tileAt(this.level, event.to[0], event.to[1]) === '#' && !this.offPlan(beat)) {
        line = `Blocked by a wall: on opening night that will be a flub · ${undo} takes it back`;
      }
      if (line) {
        // The "blocked so far" line is said once, so it stays longer and through the next
        // two beats; the curtain, Undo and Retake still take it down (Z01, Y05).
        if (long) this.host.toast(line, SO_FAR_TOAST_MS);
        else this.host.toast(line);
        this.beatToast = true;
        this.linger = long ? SO_FAR_LINGER_BEATS : 0;
        return;
      }
    }
  }

  /**
   * True when a tape was stopped by the live role on a tile that the live role left on the
   * same beat. Roles move in role order and the tapes come first, so the tile was still
   * taken when the tape stepped: nothing on stage shows that, so it is said (cold playtest).
   */
  leftBehind(event, before, after) {
    const live = this.session.liveRole;
    if (event.role >= this.session.locked || !event.to || blockingRole(event, before, after) !== live) return false;
    const now = after?.actors[live];
    return Boolean(now) && (now.x !== event.to[0] || now.y !== event.to[1]);
  }

  /**
   * True while part of the cast is still to come: a replaying role's blocked move is then
   * only "blocked so far", because a role not yet recorded may clear the way (Y02).
   */
  provisional() {
    return this.mode !== 'opening' && !this.session.wholeCast;
  }

  /**
   * The beat's events as they are shown and heard: while part of the cast is still to come
   * a replaying role's blocked move looks and sounds like any other free bump (Y02).
   */
  staged(events) {
    if (!this.provisional()) return events;
    return events.map((event) => (event.type === 'flub' ? { ...event, type: 'bump' } : event));
  }

  /**
   * True when the live role has had a free blocked move, on anything but a wall, before the
   * given beat of this take. From then on it may stand somewhere other than where it will
   * be on opening night, so nothing can be said for certain about the walls it meets (Y01).
   * @param {number} beat the beat being played, counted from 1
   */
  offPlan(beat) {
    const session = this.session;
    const events = session.events;
    for (let i = 0; i < beat - 1 && i < events.length; i += 1) {
      for (const event of events[i]) {
        if (event.type === 'bump' && event.role === session.liveRole && !(event.to && tileAt(this.level, event.to[0], event.to[1]) === '#')) return true;
      }
    }
    return false;
  }

  describeBeat(events, before = null, after = null) {
    const parts = [];
    const soFar = this.provisional();
    const take = takeKey(this.session);
    for (const event of events) {
      if (event.type === 'flub' && soFar) {
        // The sentence is heard once a take, with its reason, like the line on screen;
        // after that a blocked beat is three words (Z04). It says "not a flub yet" and no
        // more, which also holds for a tape the live role itself stands in front of (Z03).
        const letter = roleStyle(event.role).letter;
        if (this.soFarHeard?.take === take) parts.push(`Role ${letter} blocked.`);
        else {
          this.soFarHeard = { take, beat: this.session.beat };
          parts.push(`Role ${letter} is blocked so far: ${this.blockerShort(event, before ?? this.session.state, after ?? this.session.state)}. Not a flub yet.`);
        }
      } else if (event.type === 'flub') {
        const colour = this.shutDoor(event, before);
        parts.push(colour ? `Role ${roleStyle(event.role).letter} flubbed: the ${DOOR_STYLES[colour].name} door was shut.` : `Role ${roleStyle(event.role).letter} flubbed.`);
      } else if (event.type === 'bump') parts.push('Blocked.');
    }
    // The doors as they stand on stage: one that is held open by whoever is in the doorway
    // has not closed, whatever its plate did.
    for (const change of doorChanges(this.level, before, after)) {
      const name = DOOR_STYLES[change.colour].name;
      parts.push(change.held ? `The ${name} plate is let go, and the door is held open from the doorway.` : `The ${name} door ${change.open ? 'opens' : 'closes'}.`);
    }
    // Every beat is announced, a plain wait included, so the spoken beat never falls behind
    // the one on screen (W10).
    const session = this.session;
    if (session.status === 'playing') parts.push(`Beat ${session.beat + 1} of ${this.level.beats}.`);
    if (parts.length) this.host.announce(parts.join(' '));
  }

  /* --------------------------------------------------------- read-outs */

  /** What the stage should be lit and drawn as. */
  view() {
    const playing = this.mode === 'play';
    return {
      mode: this.mode,
      liveRole: playing ? this.session.liveRole : -1,
      taped: this.mode === 'opening' ? 0 : this.session.locked,
      paths: this.paths(),
    };
  }

  /**
   * The tape routes to draw on the floor: as the takes stand now while rehearsing, and the
   * undisturbed routes while the tapes are being watched alone. None on opening night.
   */
  paths() {
    if (this.mode === 'opening' || !this.session.locked) return [];
    const { recorded, live, amending } = this.session;
    const key = this.mode === 'preview' ? 'solo' : `${recorded.join(',')}/${live}/${amending ?? ''}`;
    if (this.routes.key !== key) {
      const paths = this.mode === 'preview'
        ? tapePaths(this.level).map((path) => ({ ...path, flubs: [], solo: null }))
        : tapeRoutes(this.level, recorded, live, amending);
      this.routes = { key, paths };
    }
    return this.routes.paths;
  }

  /** Everything the HUD shows, derived from the session (or the replay or the preview). */
  hud() {
    const { session, level } = this;
    const taped = session.locked;
    const opening = this.mode === 'opening' && this.replay !== null;
    const preview = this.mode === 'preview' && this.preview !== null;
    let track;
    if (opening) {
      track = { roles: level.roles, beats: level.beats, liveRole: -1, recorded: this.replay.scripts, events: this.replay.events, playhead: this.playhead ?? 0 };
    } else if (preview) {
      track = { roles: level.roles, beats: level.beats, liveRole: -1, recorded: level.given, events: this.preview.events, playhead: this.playhead ?? 0 };
    } else {
      track = { roles: level.roles, beats: level.beats, liveRole: session.liveRole, recorded: session.recorded, live: session.live, events: session.events.map((beat) => this.staged(beat)), playhead: this.playhead ?? session.beat };
    }
    const playing = this.phase === 'play' && session.status === 'playing';
    const shownBeat = opening || preview
      ? this.playhead ?? 0
      : Math.min((this.playhead ?? session.beat) + (session.status === 'playing' ? 1 : 0), level.beats);
    const base = tapeSteps(level);
    const amending = session.amending;
    const mayAmend = !opening && !preview && ['play', 'interlude', 'stuck'].includes(this.phase);
    const timing = preview ? [] : session.scripts.map((_, role) => session.marksOf(role));
    return {
      opening,
      preview,
      track,
      taped,
      // The role being re-recorded beside the others, or null; and which roles may be picked.
      amending,
      // "Play in tempo": how each beat sat on the pulse, by role, and the running count.
      timing,
      hands: this.hands(opening ? this.playhead ?? 0 : session.beat),
      streak: streakOf(timing[session.liveRole] ?? []),
      amendable: Array.from({ length: level.roles }, (_, role) => mayAmend && session.canAmend(role)),
      role: session.liveRole,
      takeNo: session.liveRole - taped + 1,
      takeTotal: level.roles - taped,
      beat: shownBeat,
      beats: level.beats,
      steps: (opening ? this.replay.steps : session.steps) - base,
      // The par is named only once the scene has been solved (W02).
      par: this.showPar() ? playerPar(level) : null,
      flubs: opening ? this.replay.flubs : preview ? 0 : session.flubs,
      // True while part of the cast is still to come: the count is then "blocked so far" (Y02).
      soFar: !opening && !preview && this.provisional(),
      canUndo: this.phase !== 'intro' && !(this.phase === 'play' && session.beat === 0 && session.liveRole === taped && amending === null && !this.discarded),
      canRetake: this.phase !== 'intro' && this.phase !== 'preview',
      canPrev: session.liveRole > taped && amending === null && !preview,
      canHold: playing,
      canWait: playing,
      canTapes: taped > 0 && (this.phase === 'play' || this.phase === 'preview'),
      marksCovered: level.marks.filter(([x, y]) => session.state.actors.some((a) => a.x === x && a.y === y)).length,
      prevLetter: session.liveRole > taped && amending === null && !preview ? roleStyle(session.liveRole - 1).letter : '',
      help: { ...this.offer(), fails: this.help.fails, nudges: this.shownNudges(), hidden: this.nudgeHidden() },
    };
  }

  /** The rehearsal as it would be saved, or null when there is nothing worth keeping. */
  progress() {
    const session = this.session;
    if (session.status === 'solved') return null;
    if (session.amending === null && session.liveRole === session.locked && session.beat === 0) return null;
    return snapshotOf(session);
  }

  summary() {
    const session = this.session;
    return {
      phase: this.phase,
      mode: this.mode,
      liveRole: session.liveRole,
      // The role being re-recorded beside the others, or null.
      amending: session.amending,
      given: session.locked,
      beat: session.beat,
      status: session.status,
      ribbons: session.ribbons,
      flubs: session.flubs,
      steps: session.steps,
      paused: this.paused,
      fails: this.help.fails,
      nudgesShown: this.help.shown,
      // True while a between-takes card is up and waiting to be lifted.
      cardUp: this.cardUp,
      // True while an act's title card is up, before the scene's first card.
      actUp: this.actUp,
      // True when a movement key would be played (a between-takes card has to be lifted first).
      acceptsMoves: this.phase === 'play',
    };
  }

  /** Plays whole scripts at once, without animation (test hook). */
  solveWith(scripts) {
    this.stop();
    this.host.card(null);
    this.session = createSession(this.level);
    this.mode = 'play';
    this.replay = null;
    this.preview = null;
    this.playhead = null;
    this.discarded = null;
    this.back = null;
    const base = this.session.locked;
    scripts.forEach((script, role) => {
      if (role < base) return;
      if (role > base) this.session.nextTake();
      for (const action of script) this.session.act(action);
    });
    this.host.snap(this.session.state);
    this.phase = 'play';
    this.host.curtain(1, 0);
    this.host.sync();
    if (this.session.status !== 'playing') this.begin(this.endOfTakeSequence([]));
  }
}
