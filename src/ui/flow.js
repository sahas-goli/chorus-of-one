/**
 * The play screen's phase machine, free of any DOM: which phase the scene is in, which
 * commands are allowed there, and the timed sequences (cards, curtain, opening night, tape
 * preview). Everything visible or audible goes through a `host` object, and time through a
 * `clock`, so `node --test` can drive it with fakes.
 *
 * Phases: idle → intro → play → (interlude → play)* → stuck | solved-intro → opening →
 * result, plus `preview` (watching the tapes alone), which returns to play.
 */
import { createSession, replayFrames } from '../core/session.js';
import { countSteps, initialState, step } from '../core/sim.js';
import { MOVES, runSummary } from './model.js';
import { DOOR_STYLES, roleStyle } from './theme.js';

export const PHASES = Object.freeze(['idle', 'intro', 'play', 'interlude', 'stuck', 'solved-intro', 'opening', 'result', 'preview']);

/** Yielded by a sequence to wait for the player (a key or a tap) instead of a timer. */
const HOLD = Symbol('hold');
const REHEARSE = ['undo', 'retake', 'prev'];
const STEPS = ['U', 'D', 'L', 'R'];
/** After a between-takes card is skipped, stray presses are ignored for this long. */
const GUARD_MS = 400;

/** "A", "A and B", "A, B and C". */
export function listLetters(count) {
  const letters = Array.from({ length: count }, (_, role) => roleStyle(role).letter);
  if (letters.length <= 1) return letters.join('');
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}

/**
 * How long a between-takes card holds the game: short, because the card stays on screen
 * (fading) after play has resumed, and it can be skipped.
 */
export function cardHoldMs(text, reduced = false) {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  const ms = Math.min(2600, Math.max(700, 340 + words * 60));
  return Math.round(reduced ? ms * 0.6 : ms);
}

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

/** Non-wait actions in the scene's tapes: taken off the step counter and the par. */
export function tapeSteps(level) {
  return countSteps(level.given);
}

/** Par for the roles the player records, or null when the scene has no par. */
export function playerPar(level) {
  return level.par === null ? null : level.par - tapeSteps(level);
}

/** The ribbons a scene offers: Improv or Clean, and Brisk only when the scene has a par. */
export function ribbonKinds(level) {
  return level.par === null ? [level.improv ? 'improv' : 'clean'] : [level.improv ? 'improv' : 'clean', 'brisk'];
}

export class PlayFlow {
  /**
   * @param {object} options
   * @param {object} options.level parsed level
   * @param {object} options.host receives sync, card, toast, announce, sound, snap, move,
   *   curtain, celebrate, solved, progress and exit calls (see play.js)
   * @param {{set: Function, clear: Function}} options.clock timers
   * @param {() => boolean} [options.isReduced] reduced motion
   * @param {boolean} [options.isLast] last scene of the game
   * @param {string} [options.label] "Act I · Scene 1"
   * @param {{recorded: string[], live: string}} [options.saved] a rehearsal to restore
   */
  constructor({ level, host, clock, isReduced = () => false, isLast = false, label = '', saved = null }) {
    Object.assign(this, { level, host, clock, isReduced, isLast, label });
    this.session = createSession(level);
    this.restored = false;
    if (saved) {
      try {
        const restored = createSession(level, saved);
        if (restored.liveRole > restored.locked || restored.beat > 0) {
          this.session = restored;
          this.restored = true;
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
    this.paused = false;
    this.run = null;
    this.cardUp = false;
    this.guardUntil = -Infinity;
  }

  get reduced() {
    return Boolean(this.isReduced());
  }

  get tweenMs() {
    return this.reduced ? 0 : 140;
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

  /** Shows the scene's first card; it stays until a key or a tap. */
  start() {
    this.begin(this.introSequence());
  }

  *introSequence() {
    this.host.snap(this.session.state);
    this.host.curtain(0, 0);
    this.setPhase('intro');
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

  /** What the clapper card says for the role that is now live. */
  takeCard(first) {
    const { session, level } = this;
    const role = session.liveRole;
    const taped = session.locked;
    const many = taped > 1;
    const notes = [];
    let direction = '';
    if (first) direction = level.direction;
    if (first && taped > 0) {
      notes.push(`Role${many ? 's' : ''} ${listLetters(taped)} ${many ? 'are' : 'is'} already on tape. You can't re-record ${many ? 'them' : 'it'}, but you can get in ${many ? 'their' : 'its'} way.`);
      notes.push(`Once the curtain is up, Watch tapes (T) plays ${many ? 'them' : 'it'} alone; the floor lines show where ${many ? 'they go' : 'it goes'}.`);
    } else if (!first && taped > 0) {
      notes.push(role - taped === 1 && taped === 1 ? 'The tape and your earlier take replay beside you.' : 'The tapes and your earlier takes replay beside you.');
    } else if (!first) {
      notes.push(`Your earlier ${role === 1 ? 'take replays' : 'takes replay'} beside you.`);
    }
    return {
      first,
      role,
      taped,
      takeNo: role - taped + 1,
      takeTotal: level.roles - taped,
      label: this.label,
      title: level.title,
      direction,
      notes,
      waits: first,
    };
  }

  /* -------------------------------------------------------- commands */

  /**
   * @param {string} command U, D, L, R, W, undo, retake, prev, hold, continue, tapes or tap
   * @param {string} [source] 'keyboard', 'touch', 'mouse' or 'pointer'
   */
  command(command, source = 'keyboard') {
    if (this.phase === 'idle' || this.paused) return;
    if (REHEARSE.includes(command)) {
      this.rehearse(command);
      return;
    }
    const isMove = MOVES.includes(command);
    const tap = command === 'tap';
    switch (this.phase) {
      case 'play':
        // Presses that arrive just after a skipped card belonged to the card, not the take.
        if ((isMove || tap) && this.session.beat === 0 && this.clock.now() < this.guardUntil) break;
        if (isMove) this.act(command);
        else if (tap && source === 'touch') this.act('W');
        else if (command === 'hold') this.hold();
        else if (command === 'tapes') this.watchTapes();
        break;
      case 'intro': {
        // Any key or tap lifts the first card. Only a step (arrows, WASD) is also played,
        // and never on a restored rehearsal: nothing on this card may alter a saved take.
        const playIt = STEPS.includes(command) && !this.restored;
        this.release();
        if (playIt && this.phase === 'play') this.act(command);
        break;
      }
      case 'interlude':
        // Nothing but Enter, Space or a tap touches the between-takes card, and only once
        // it is on screen; steps are never carried into the new take.
        if (this.cardUp && (tap || command === 'W' || command === 'continue')) {
          this.skip();
          this.guardUntil = this.clock.now() + GUARD_MS;
        }
        break;
      case 'solved-intro':
      case 'opening':
      case 'preview':
        this.skip();
        break;
      case 'stuck':
        // Only an explicit Enter retakes; a stray click or tap does nothing here.
        if (command === 'continue') this.rehearse('retake');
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
    else if (action === 'replay' && this.session.status === 'solved') this.begin(this.openingSequence(true));
    else if (action === 'next' || action === 'again' || action === 'scenes') this.host.exit(action);
  }

  act(action) {
    const session = this.session;
    const events = session.act(action);
    if (!events) return;
    this.discarded = null;
    this.host.move(session.state, events, this.tweenMs);
    this.playEvents(events, session.liveRole, action);
    this.describeBeat(events);
    this.host.progress();
    this.host.sync();
    if (session.status !== 'playing') this.begin(this.endOfTakeSequence([]));
  }

  hold() {
    const session = this.session;
    if (session.status !== 'playing') return;
    const from = session.beat;
    session.hold();
    this.discarded = null;
    const { states, events } = session;
    const frames = [];
    for (let beat = from; beat < session.beat; beat += 1) {
      frames.push({ state: states[beat + 1], events: events[beat], beat: beat + 1 });
    }
    this.host.progress();
    this.begin(this.endOfTakeSequence(frames));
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
    const snapshot = { recorded: before.recorded, live: before.live };
    let next = before;
    let crossed = false;
    let toast = '';
    let restoredTake = false;
    if (op === 'prev') {
      if (before.liveRole <= base) {
        this.refuse(base ? `Role${base > 1 ? 's' : ''} ${listLetters(base)} ${base > 1 ? 'are' : 'is'} on tape` : '');
        return;
      }
      before.previousRole();
      crossed = true;
      this.discarded = { ...snapshot, role: before.liveRole };
      toast = `Back to Role ${roleStyle(before.liveRole).letter} · Z brings your takes back`;
    } else if (op === 'retake') {
      if (before.beat === 0) {
        if (this.phase !== 'play') this.skip();
        else this.refuse('');
        return;
      }
      before.retake();
      this.discarded = { ...snapshot, role: before.liveRole };
      toast = 'Take cleared · Z brings it back';
    } else if (this.discarded && before.beat === 0 && before.liveRole === this.discarded.role) {
      // Undo straight after a retake or previous-role restores what was thrown away.
      next = createSession(this.level, this.discarded);
      crossed = next.liveRole !== before.liveRole;
      this.discarded = null;
      restoredTake = true;
      toast = crossed ? `Role ${roleStyle(next.liveRole).letter} restored` : 'Take restored';
    } else if (before.beat === 0 && before.liveRole > base) {
      // Undo across the take boundary: back to the last beat of the previous role.
      const recorded = before.recorded;
      const last = recorded.pop();
      next = createSession(this.level, { recorded, live: last.slice(0, -1) });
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

    this.stop();
    this.cardUp = false;
    this.session = next;
    this.host.card(null);
    this.mode = 'play';
    this.replay = null;
    this.preview = null;
    this.playhead = null;
    this.host.celebrate(false);
    this.phase = 'play';
    if (op === 'undo' && !crossed && !restoredTake) this.host.move(next.state, [], this.reduced ? 0 : 90);
    else this.host.snap(next.state);
    this.host.curtain(1, this.reduced ? 120 : 320);
    this.host.sound(op === 'undo' ? 'undo' : 'clapper');
    if (toast) this.host.toast(toast);
    this.host.progress();
    this.host.sync();
    if (next.status !== 'playing') this.begin(this.endOfTakeSequence([]));
  }

  refuse(toast) {
    this.host.sound('bump');
    if (toast) this.host.toast(toast);
  }

  /* ---------------------------------------------------- end of a take */

  *endOfTakeSequence(frames) {
    const session = this.session;
    const status = session.status;
    this.phase = status === 'solved' ? 'solved-intro' : session.canAdvance ? 'interlude' : 'stuck';
    if (status === 'solved') this.host.solved(session.ribbons, session.steps);
    this.host.sync();

    for (const frame of frames) {
      if (this.run.skipping) break;
      this.host.move(frame.state, frame.events, this.tweenMs);
      this.playEvents(frame.events, session.liveRole, 'W');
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

    if (this.phase === 'interlude') {
      yield* this.curtainTo(0, 240);
      session.nextTake();
      this.host.snap(session.state);
      this.host.progress();
      this.host.sync();
      const card = this.takeCard(false);
      this.host.card('take', card);
      this.cardUp = true;
      this.host.sound('clapper');
      const style = roleStyle(session.liveRole);
      this.host.announce(`Take ${card.takeNo} of ${card.takeTotal}. You are now Role ${style.letter}, ${style.name}. ${card.notes.join(' ')}`);
      yield cardHoldMs(card.notes.join(' '), this.reduced);
      this.cardUp = false;
      // Play resumes now; the card fades out by itself over the opening curtain.
      if (this.run.skipping) this.host.card(null);
      else this.host.fadeCard();
      this.setPhase('play');
      this.host.sound('curtain');
      this.host.curtain(1, this.run.skipping ? 0 : this.reduced ? 120 : 320);
    } else if (this.phase === 'stuck') {
      this.host.sound('stuck');
      const card = this.stuckCard();
      this.host.card('stuck', card);
      this.host.announce(`The scene isn't working yet. ${card.why}`);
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
    return { why, canPrev: session.liveRole > session.locked };
  }

  /**
   * Opening night: the whole final run, every role solid, then the curtain call. The first
   * showing is brisk (about three seconds to the result card, whatever the scene's length)
   * and any key or tap skips straight to the card; "Replay" on the card runs it at leisure.
   */
  *openingSequence(again) {
    const session = this.session;
    const scripts = [...session.recorded, session.live];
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
    this.host.sound('overture');
    this.host.announce('The scene works. Opening night!');
    yield this.reduced ? 350 : again ? 1000 : 520;
    this.host.card(null);
    this.setPhase('opening');
    yield* this.curtainTo(1, again ? 560 : 260);
    const pace = again ? 320 : Math.round(Math.min(260, Math.max(100, 1500 / beats)));
    for (let beat = 0; beat < beats; beat += 1) {
      if (this.run.skipping) break;
      this.host.move(replay.states[beat + 1], replay.events[beat], this.reduced ? 0 : Math.min(170, pace - 20));
      this.playEvents(replay.events[beat], -1, null);
      this.playhead = beat + 1;
      this.host.sync();
      yield pace;
    }
    this.host.snap(replay.states[replay.states.length - 1]);
    this.playhead = beats;
    this.host.sync();
    yield 160;

    this.setPhase('result');
    this.host.curtain(1, 0);
    this.host.celebrate(true);
    this.host.sound('applause');
    this.host.sound('fanfare');
    const card = this.resultCard(replay);
    this.host.card('result', card);
    const earned = card.ribbons.filter((r) => r.earned).map((r) => r.name);
    this.host.announce(`Bravo! ${card.summary}. ${earned.length ? `Ribbon${earned.length > 1 ? 's' : ''}: ${earned.join(' and ')}.` : 'No ribbons this time.'}`);
    for (let i = 0; i < card.ribbons.length; i += 1) {
      yield i === 0 ? 650 : 380;
      if (card.ribbons[i].earned) this.host.sound('ribbon', { index: i });
    }
  }

  resultCard(replay) {
    const { level } = this;
    const ribbons = replay.ribbons;
    const par = playerPar(level);
    const steps = replay.steps - tapeSteps(level);
    const list = ribbonKinds(level).map((kind) => {
      if (kind === 'improv') return { kind, earned: true, name: 'Improv', note: 'This scene only works when a tape flubs. You made it happen.' };
      if (kind === 'clean') return { kind, earned: ribbons.clean, name: 'Clean', note: ribbons.clean ? 'Not a single flub.' : 'Solve it with no flubs.' };
      return { kind, earned: ribbons.brisk, name: 'Brisk', note: ribbons.brisk ? `Par ${par} or under.` : `Use ${par} steps or fewer.` };
    });
    return {
      label: this.label,
      title: level.title,
      summary: runSummary({ steps, par, flubs: replay.flubs }),
      ribbons: list,
      last: this.isLast,
    };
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
    for (let beat = 0; beat < solo.events.length; beat += 1) {
      if (this.run.skipping) break;
      this.host.move(solo.states[beat + 1], solo.events[beat], this.reduced ? 0 : 170);
      this.playEvents(solo.events[beat], -1, null);
      this.playhead = beat + 1;
      this.host.sync();
      yield this.reduced ? 260 : 320;
    }
    yield 800;
    this.mode = 'play';
    this.preview = null;
    this.playhead = null;
    this.host.snap(this.session.state);
    this.setPhase('play');
  }

  /* ------------------------------------------------ sound and speech */

  playEvents(events, liveRole, action) {
    let stepped = false;
    let echoed = false;
    for (const event of events) {
      if (event.type === 'move') {
        if (event.role === liveRole || liveRole < 0) {
          if (!stepped) this.host.sound('step', { role: event.role });
          stepped = true;
        } else if (!echoed) {
          this.host.sound('echoStep', { role: event.role });
          echoed = true;
        }
      } else if (event.type === 'bump') this.host.sound('bump');
      else if (event.type === 'flub') this.host.sound('flub');
      else if (event.type === 'push') this.host.sound('push');
      else {
        this.host.sound('plate');
        this.host.sound(event.open ? 'doorOpen' : 'doorClose');
      }
    }
    if (action === 'W' && events.length === 0) this.host.sound('wait');
  }

  describeBeat(events) {
    const parts = [];
    for (const event of events) {
      if (event.type === 'flub') parts.push(`Role ${roleStyle(event.role).letter} flubbed.`);
      else if (event.type === 'bump') parts.push('Blocked.');
      else if (event.type === 'door') parts.push(`The ${DOOR_STYLES[event.colour].name} door ${event.open ? 'opens' : 'closes'}.`);
    }
    const session = this.session;
    if (session.status === 'playing' && (parts.length || session.beat % 4 === 0 || session.beat === this.level.beats - 1)) {
      parts.push(`Beat ${session.beat + 1} of ${this.level.beats}.`);
    }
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
    };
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
      track = { roles: level.roles, beats: level.beats, liveRole: session.liveRole, recorded: session.recorded, live: session.live, events: session.events, playhead: this.playhead ?? session.beat };
    }
    const playing = this.phase === 'play' && session.status === 'playing';
    const shownBeat = opening || preview
      ? this.playhead ?? 0
      : Math.min((this.playhead ?? session.beat) + (session.status === 'playing' ? 1 : 0), level.beats);
    const base = tapeSteps(level);
    return {
      opening,
      preview,
      track,
      taped,
      role: session.liveRole,
      takeNo: session.liveRole - taped + 1,
      takeTotal: level.roles - taped,
      beat: shownBeat,
      beats: level.beats,
      steps: (opening ? this.replay.steps : session.steps) - base,
      par: playerPar(level),
      flubs: opening ? this.replay.flubs : preview ? 0 : session.flubs,
      canUndo: this.phase !== 'intro' && !(this.phase === 'play' && session.beat === 0 && session.liveRole === taped && !this.discarded),
      canRetake: this.phase !== 'intro' && this.phase !== 'preview',
      canPrev: session.liveRole > taped,
      canHold: playing,
      canWait: playing,
      canTapes: taped > 0 && (this.phase === 'play' || this.phase === 'preview'),
      marksCovered: level.marks.filter(([x, y]) => session.state.actors.some((a) => a.x === x && a.y === y)).length,
    };
  }

  /** The rehearsal as it would be saved, or null when there is nothing worth keeping. */
  progress() {
    const session = this.session;
    if (session.status === 'solved') return null;
    if (session.liveRole === session.locked && session.beat === 0) return null;
    return { recorded: session.recorded, live: session.live };
  }

  summary() {
    const session = this.session;
    return {
      phase: this.phase,
      mode: this.mode,
      liveRole: session.liveRole,
      given: session.locked,
      beat: session.beat,
      status: session.status,
      ribbons: session.ribbons,
      flubs: session.flubs,
      steps: session.steps,
      paused: this.paused,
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
