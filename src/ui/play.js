/**
 * The play screen: drives a core session from commands, animates the stage, and runs the
 * take cards, the "not working yet" card and opening night. The session is the source of
 * truth; after every command the HUD and the stage are rebuilt from it.
 */
import { createSession, replayFrames } from '../core/session.js';
import { StageAnimator, clamp, lerp, progress } from './anim.js';
import { StageRenderer, drawAvatar } from './render.js';
import { attachStagePointer } from './input.js';
import { beatTrackModel, hintFor, MOVES, runSummary, sceneLabel } from './model.js';
import { DOOR_STYLES, roleStyle } from './theme.js';
import { ICONS, rosette } from './icons.js';

const ACTION_WORDS = { U: 'up', D: 'down', L: 'left', R: 'right', W: 'wait' };
const $ = (id) => document.getElementById(id);
/** Scripts of the leading roles that are already on tape (PRD 4.5); [] for most scenes. */
function givenScripts(def, level) {
  const given = Array.isArray(def.given) ? def.given : [];
  const usable = given.length < level.roles && given.every((g) => typeof g === 'string' && g.length === level.beats);
  return usable ? [...given] : [];
}

/** "A", "A and B", "A, B and C". */
function listLetters(count) {
  const letters = Array.from({ length: count }, (_, role) => roleStyle(role).letter);
  if (letters.length <= 1) return letters.join('');
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export class PlayScreen {
  /**
   * @param {object} deps
   * @param {object[]} deps.defs level definitions, in play order
   * @param {object[]} deps.levels the same scenes, parsed
   * @param {object} deps.audio
   * @param {() => {reduced: boolean, seenControls: boolean}} deps.getSettings
   * @param {(index: number, ribbons: object, steps: number) => void} deps.onSolved
   * @param {(where: 'scenes'|'finale') => void} deps.onExit
   * @param {(text: string) => void} deps.announce
   */
  constructor({ defs, levels, audio, getSettings, onSolved, onExit, announce }) {
    Object.assign(this, { defs, levels, audio, getSettings, onSolved, onExit, announce });
    this.canvas = $('stage');
    this.overlay = $('stage-overlay');
    this.renderer = new StageRenderer(this.canvas);
    this.animator = new StageAnimator();
    this.index = -1;
    this.level = null;
    this.session = null;
    this.phase = 'idle';
    this.mode = 'play';
    this.flow = null;
    this.playhead = null;
    this.replay = null;
    this.curtain = { from: 0, to: 0, t0: 0, dur: 0 };
    this.applauseAt = -Infinity;
    this.inputKind = globalThis.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.toastTimer = null;
    this.trackCells = [];
    this.trackRows = [];
    this.given = [];

    attachStagePointer(this.canvas, (command, source) => this.command(command, source));
    for (const button of document.querySelectorAll('.controls [data-cmd]')) {
      const slot = button.querySelector('[data-icon]');
      slot.innerHTML = ICONS[slot.dataset.icon];
      button.addEventListener('click', (event) => {
        // A mouse or touch click should not leave focus on the button, or Space would
        // press it again instead of waiting a beat.
        if (event.detail > 0) button.blur();
        this.command(button.dataset.cmd, event.detail > 0 ? 'pointer' : 'keyboard');
      });
    }
    this.overlay.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('[data-act]') : null;
      if (!button) return;
      this.audio.unlock();
      this.cardAction(button.dataset.act);
    });
    if (globalThis.ResizeObserver) {
      new ResizeObserver(() => this.renderer.resize()).observe($('stage-wrap'));
    }
  }

  get reduced() {
    return this.getSettings().reduced;
  }

  get tweenMs() {
    return this.reduced ? 0 : 140;
  }

  /* ------------------------------------------------------------ flows */

  newFlow() {
    this.cancelFlow();
    this.flow = { dead: false, skipping: false, wake: null, timer: null };
    return this.flow;
  }

  cancelFlow() {
    const flow = this.flow;
    this.flow = null;
    if (!flow) return;
    flow.dead = true;
    clearTimeout(flow.timer);
    flow.wake?.();
  }

  /** Resolves true after `ms` (sooner when skipped), false when the flow was cancelled. */
  sleep(flow, ms) {
    if (flow.dead) return Promise.resolve(false);
    if (flow.skipping || ms <= 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      flow.wake = () => {
        clearTimeout(flow.timer);
        flow.wake = null;
        resolve(!flow.dead);
      };
      flow.timer = setTimeout(flow.wake, ms);
    });
  }

  skip() {
    const flow = this.flow;
    if (!flow) return;
    flow.skipping = true;
    this.setCurtain(this.curtain.to, 0);
    flow.wake?.();
  }

  setCurtain(to, dur) {
    const now = performance.now();
    const from = this.curtainValue(now);
    this.curtain = { from, to, t0: now, dur: this.reduced ? Math.min(dur, 120) : dur };
  }

  curtainValue(now) {
    const c = this.curtain;
    return lerp(c.from, c.to, progress(now, c.t0, c.dur));
  }

  async curtainTo(flow, to, dur) {
    if (flow.skipping) {
      this.setCurtain(to, 0);
      return !flow.dead;
    }
    this.audio.play('curtain');
    this.setCurtain(to, dur);
    return this.sleep(flow, this.curtain.dur + 30);
  }

  /* ------------------------------------------------------------ scenes */

  /** Opens a scene from the start, with the first clapper card. */
  loadScene(index) {
    this.cancelFlow();
    this.index = index;
    this.level = this.levels[index];
    this.def = this.defs[index];
    this.given = givenScripts(this.def, this.level);
    this.session = createSession(this.level, { recorded: this.given });
    this.mode = 'play';
    this.replay = null;
    this.playhead = null;
    this.applauseAt = -Infinity;
    this.renderer.clearConfetti();
    this.renderer.resize();
    this.renderer.setLevel(this.level);
    this.animator.snap(this.level, this.session.state, performance.now());
    this.clearCards();
    this.buildHud();
    this.sync();
    this.runIntro();
  }

  async runIntro() {
    const flow = this.newFlow();
    this.phase = 'intro';
    this.setCurtain(0, 0);
    this.showTakeCard(true);
    this.audio.play('clapper');
    if (!(await this.sleep(flow, 1250))) return;
    this.clearCards();
    this.phase = 'play';
    this.sync();
    await this.curtainTo(flow, 1, 560);
  }

  /** Leaves the screen: stops timers so nothing fires after the player has gone. */
  leave() {
    this.cancelFlow();
    this.phase = 'idle';
    this.clearCards();
  }

  /* ---------------------------------------------------------- commands */

  noteInput(source) {
    const kind = source === 'keyboard' ? 'keyboard' : source === 'touch' ? 'touch' : this.inputKind;
    if (kind !== this.inputKind) {
      this.inputKind = kind;
      this.syncHints();
    }
  }

  /**
   * @param {string} command U, D, L, R, W, undo, hold, retake, prev or continue
   * @param {string} [source] 'keyboard', 'touch', 'mouse' or 'pointer'
   */
  command(command, source = 'keyboard') {
    if (!this.session || this.phase === 'idle') return;
    this.audio.unlock();
    this.noteInput(source);
    if (command === 'undo' || command === 'retake' || command === 'prev') {
      this.rehearse(command);
      return;
    }
    const isMove = MOVES.includes(command);
    switch (this.phase) {
      case 'play':
        if (isMove) this.act(command);
        else if (command === 'hold') this.hold();
        break;
      case 'intro':
      case 'interlude':
      case 'solved-intro':
      case 'opening':
        if (command === 'continue' || isMove) this.skip();
        break;
      case 'stuck':
        if (command === 'continue') this.rehearse('retake');
        break;
      case 'result':
        if (command === 'continue') this.cardAction('next');
        break;
      default:
        break;
    }
  }

  cardAction(action) {
    if (action === 'undo' || action === 'retake' || action === 'prev') this.rehearse(action);
    else if (action === 'next') this.nextScene();
    else if (action === 'replay') this.runOpening(true);
    else if (action === 'again') this.loadScene(this.index);
    else if (action === 'scenes') this.onExit('scenes');
  }

  nextScene() {
    if (this.index + 1 < this.levels.length) {
      this.audio.play('ui');
      this.loadScene(this.index + 1);
    } else {
      this.onExit('finale');
    }
  }

  act(action) {
    const session = this.session;
    const events = session.act(action);
    if (!events) return;
    const now = performance.now();
    this.animator.transition(this.level, session.state, events, now, this.tweenMs);
    this.playEvents(events, session.liveRole, action);
    this.describeBeat(events);
    this.sync();
    if (session.status !== 'playing') this.endOfTake([]);
  }

  hold() {
    const session = this.session;
    if (session.status !== 'playing') return;
    const from = session.beat;
    session.hold();
    const states = session.states;
    const events = session.events;
    const frames = [];
    for (let beat = from; beat < session.beat; beat += 1) {
      frames.push({ state: states[beat + 1], events: events[beat], beat: beat + 1 });
    }
    this.endOfTake(frames);
  }

  /** Undo, retake and previous role work from every phase and cancel whatever is running. */
  rehearse(op) {
    const session = this.session;
    const wasRunning = this.phase !== 'play';
    let changed = false;
    let crossed = false;
    if (op === 'undo') {
      if (session.beat === 0 && session.liveRole > this.given.length) {
        // Undo across the take boundary: back to the last beat of the previous role.
        const recorded = session.recorded;
        const last = recorded.pop();
        this.session = createSession(this.level, { recorded, live: last.slice(0, -1) });
        changed = true;
        crossed = true;
      } else {
        changed = session.undo();
      }
    } else if (op === 'retake') {
      changed = session.beat > 0 || wasRunning;
      session.retake();
    } else if (op === 'prev') {
      // Taped roles cannot be re-recorded, so there is nothing to go back to.
      changed = session.liveRole > this.given.length && session.previousRole();
      crossed = changed;
      if (!changed && this.given.length && !wasRunning) this.toast(`Role${this.given.length > 1 ? 's' : ''} ${listLetters(this.given.length)} ${this.given.length > 1 ? 'are' : 'is'} on tape`);
    }
    if (!changed && !wasRunning) {
      this.audio.play('bump');
      return;
    }
    this.cancelFlow();
    this.clearCards();
    this.mode = 'play';
    this.replay = null;
    this.playhead = null;
    this.applauseAt = -Infinity;
    this.renderer.clearConfetti();
    this.phase = 'play';
    const now = performance.now();
    const next = this.session.state;
    if (op === 'undo' && !crossed && this.animator.actors.length === next.actors.length) {
      this.animator.transition(this.level, next, [], now, this.reduced ? 0 : 90);
    } else {
      this.animator.snap(this.level, next, now);
    }
    if (this.curtainValue(now) < 1 || this.curtain.to < 1) this.setCurtain(1, 320);
    this.audio.play(op === 'undo' ? 'undo' : 'clapper');
    if (crossed) {
      const style = roleStyle(this.session.liveRole);
      this.toast(`Back to Role ${style.letter}`);
      this.buildHud();
    }
    if (op === 'retake') this.announce(`Retake. Role ${roleStyle(this.session.liveRole).letter}, beat 1.`);
    this.sync();
  }

  /* ------------------------------------------------------ end of a take */

  async endOfTake(frames) {
    const flow = this.newFlow();
    const session = this.session;
    const status = session.status;
    this.phase = status === 'solved' ? 'solved-intro' : session.canAdvance ? 'interlude' : 'stuck';
    if (status === 'solved') this.onSolved(this.index, session.ribbons, session.steps);
    this.sync();

    for (const frame of frames) {
      if (flow.skipping) break;
      this.animator.transition(this.level, frame.state, frame.events, performance.now(), this.tweenMs);
      this.playEvents(frame.events, session.liveRole, 'W');
      this.playhead = frame.beat;
      this.sync();
      if (!(await this.sleep(flow, frame.events.length ? 150 : 50))) return;
    }
    if (frames.length) {
      this.animator.transition(this.level, session.state, [], performance.now(), 0);
      this.playhead = null;
      this.sync();
    }
    if (!(await this.sleep(flow, this.tweenMs + 280))) return;

    if (this.phase === 'interlude') {
      if (!(await this.curtainTo(flow, 0, 460))) return;
      session.nextTake();
      this.animator.snap(this.level, session.state, performance.now());
      this.buildHud();
      this.sync();
      this.showTakeCard(false);
      this.audio.play('clapper');
      const style = roleStyle(session.liveRole);
      this.announce(`Take ${session.liveRole - this.given.length + 1}. You are now Role ${style.letter}, ${style.name}. Your earlier takes replay beside you.`);
      if (!(await this.sleep(flow, 1150))) return;
      this.clearCards();
      this.phase = 'play';
      this.sync();
      await this.curtainTo(flow, 1, 460);
    } else if (this.phase === 'stuck') {
      this.audio.play('stuck');
      this.showStuckCard();
    } else {
      this.audio.play('mark');
      await this.runOpening(false, flow);
    }
  }

  /** Opening night: the whole final run, every role solid, then the curtain call. */
  async runOpening(again, existing) {
    const flow = existing ?? this.newFlow();
    const session = this.session;
    const scripts = [...session.recorded, session.live];
    const replay = replayFrames(this.level, scripts);
    this.phase = 'solved-intro';
    this.sync();
    this.clearCards();
    this.renderer.clearConfetti();
    this.applauseAt = -Infinity;
    if (!(await this.sleep(flow, again ? 0 : 420))) return;
    if (!(await this.curtainTo(flow, 0, 460))) return;
    this.mode = 'opening';
    this.replay = { scripts, ...replay };
    this.playhead = 0;
    this.animator.snap(this.level, replay.states[0], performance.now());
    this.sync();
    this.showOpeningCard();
    this.audio.play('overture');
    this.announce('The scene works. Opening night!');
    if (!(await this.sleep(flow, 1300))) return;
    this.clearCards();
    this.phase = 'opening';
    if (!(await this.curtainTo(flow, 1, 560))) return;
    if (!(await this.sleep(flow, 200))) return;
    const pace = this.reduced ? 240 : 300;
    for (let beat = 0; beat < replay.events.length; beat += 1) {
      if (flow.skipping) break;
      this.animator.transition(this.level, replay.states[beat + 1], replay.events[beat], performance.now(), this.reduced ? 0 : 170);
      this.playEvents(replay.events[beat], -1, null);
      this.playhead = beat + 1;
      this.sync();
      if (!(await this.sleep(flow, pace))) return;
    }
    if (flow.dead) return;
    this.animator.snap(this.level, replay.states[replay.states.length - 1], performance.now());
    this.playhead = replay.events.length;
    this.sync();
    if (!(await this.sleep(flow, 320))) return;
    this.showResult(flow, replay);
  }

  async showResult(flow, replay) {
    this.phase = 'result';
    this.sync();
    this.setCurtain(1, 0);
    const now = performance.now();
    this.applauseAt = now;
    this.renderer.burst(now);
    this.audio.play('applause');
    this.audio.play('fanfare');
    const ribbons = replay.ribbons ?? this.session.ribbons;
    const { level } = this;
    const last = this.index + 1 >= this.levels.length;
    const first = ribbons.improv
      ? { kind: 'improv', earned: true, name: 'Improv', note: 'This scene only works with a flub. You found it.' }
      : { kind: 'clean', earned: ribbons.clean, name: 'Clean', note: ribbons.clean ? 'Not a single flub.' : 'Solve it with no flubs.' };
    const brisk = {
      kind: 'brisk', earned: ribbons.brisk, name: 'Brisk',
      note: level.par === null ? 'No par for this scene.' : ribbons.brisk ? `Par ${level.par} or under.` : `Use ${level.par} steps or fewer.`,
    };
    const ribbonHtml = [first, brisk]
      .map((r, i) => `<li class="award ${r.earned ? 'earned' : 'missed'}" style="--i:${i}">
          ${rosette(r.kind, r.earned)}
          <span class="award-name">${r.name}<span class="sr-only">${r.earned ? ' ribbon earned' : ' ribbon not earned'}.</span></span>
          <span class="award-note">${escapeHtml(r.note)}</span>
        </li>`)
      .join('');
    this.showCard(`<div class="card card-result" role="dialog" aria-labelledby="result-title">
        <p class="card-eyebrow">${escapeHtml(sceneLabel(this.defs, this.index))} · ${escapeHtml(level.title)}</p>
        <h3 id="result-title" class="result-title">Bravo!</h3>
        <p class="result-summary">${escapeHtml(runSummary({ steps: replay.steps, par: level.par, flubs: replay.flubs }))}</p>
        <ul class="awards">${ribbonHtml}</ul>
        <div class="card-buttons">
          <button class="btn btn-primary" type="button" data-act="next">${last ? 'Curtain call' : 'Next scene'}</button>
          <button class="btn" type="button" data-act="replay">Replay</button>
          <button class="btn" type="button" data-act="scenes">Scenes</button>
        </div>
        <button class="link-btn" type="button" data-act="again">Rehearse this scene again</button>
      </div>`);
    this.overlay.querySelector('[data-act="next"]')?.focus({ preventScroll: true });
    const earned = [first, brisk].filter((r) => r.earned).map((r) => r.name);
    this.announce(`Bravo! ${runSummary({ steps: replay.steps, par: level.par, flubs: replay.flubs })}. ${earned.length ? `Ribbons: ${earned.join(' and ')}.` : 'No ribbons this time.'}`);
    for (let i = 0; i < 2; i += 1) {
      if (!(await this.sleep(flow, i === 0 ? 650 : 380))) return;
      if ([first, brisk][i].earned) this.audio.play('ribbon', { index: i });
    }
  }

  /* ------------------------------------------------------------- cards */

  showCard(html) {
    this.overlay.innerHTML = html;
  }

  clearCards() {
    if (this.overlay.contains(document.activeElement)) document.activeElement.blur();
    this.overlay.innerHTML = '';
  }

  showTakeCard(first) {
    const session = this.session;
    const role = session.liveRole;
    const style = roleStyle(role);
    const label = sceneLabel(this.defs, this.index);
    const taped = this.given.length;
    const many = taped > 1;
    let note;
    if (role === taped && taped > 0) {
      note = `<span class="tape-chip">${ICONS.tape}On tape</span> Role${many ? 's' : ''} ${listLetters(taped)} ${many ? 'are' : 'is'} already on tape. You can't re-record ${many ? 'them' : 'it'}, but you can get in ${many ? 'their' : 'its'} way.`;
      if (first) this.announce(`Role${many ? 's' : ''} ${listLetters(taped)} ${many ? 'are' : 'is'} already on tape and cannot be re-recorded. You play Role ${style.letter}.`);
    } else if (first) note = escapeHtml(this.level.direction ?? '');
    else if (taped > 0) note = 'The tapes and your earlier takes replay beside you.';
    else note = `Your earlier ${role === 1 ? 'take replays' : 'takes replay'} beside you.`;
    const direction = first && role === taped && taped > 0 ? `<p class="slate-note">${escapeHtml(this.level.direction ?? '')}</p>` : '';
    const lines = `${direction}<p class="slate-note${direction ? ' slate-tape' : ''}">${note}</p>`;
    const takeNo = role - taped + 1;
    const takeTotal = this.level.roles - taped;
    this.showCard(`<div class="card card-take" aria-hidden="true">
        <div class="clapper"><div class="clapper-arm"></div><div class="clapper-base"></div></div>
        <div class="slate">
          <p class="slate-scene">${escapeHtml(label)}</p>
          <p class="slate-title">${escapeHtml(this.level.title)}</p>
          <div class="slate-row">
            <p class="slate-take"><span>Take</span> ${takeNo}<small> of ${takeTotal}</small></p>
            <div class="slate-role" style="--role:${style.colour}">
              <canvas class="slate-avatar" width="44" height="44"></canvas>
              <p><span>Role ${style.letter}</span>${escapeHtml(style.name)}</p>
            </div>
          </div>
          ${lines}
        </div>
      </div>`);
    drawAvatar(this.overlay.querySelector('.slate-avatar'), role, 44);
  }

  showOpeningCard() {
    this.showCard(`<div class="card card-opening" aria-hidden="true">
        <p class="marquee-eyebrow">Tonight</p>
        <p class="marquee-title">Opening Night</p>
        <p class="marquee-sub">${escapeHtml(this.level.title)}</p>
      </div>`);
  }

  showStuckCard() {
    const session = this.session;
    const empty = this.level.marks.filter(([x, y]) => !session.state.actors.some((a) => a.x === x && a.y === y)).length;
    const why = empty === 0
      ? 'Every role has to be recorded.'
      : `${empty === 1 ? 'One mark is' : `${empty} marks are`} still empty at the curtain.`;
    this.showCard(`<div class="card card-stuck" role="dialog" aria-labelledby="stuck-title">
        <h3 id="stuck-title">The scene isn't working yet</h3>
        <p>${why} Step back a beat, or run the take again.</p>
        <div class="card-buttons">
          <button class="btn" type="button" data-act="undo">Undo</button>
          <button class="btn btn-primary" type="button" data-act="retake">Retake</button>
          ${session.liveRole > this.given.length ? '<button class="btn" type="button" data-act="prev">Prev role</button>' : ''}
        </div>
      </div>`);
    this.announce(`The scene isn't working yet. ${why}`);
  }

  toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 1600);
  }

  /* -------------------------------------------------------------- sound */

  playEvents(events, liveRole, action) {
    let stepped = false;
    let echoed = false;
    for (const event of events) {
      if (event.type === 'move') {
        if (event.role === liveRole || liveRole < 0) {
          if (!stepped) this.audio.play('step', { role: event.role });
          stepped = true;
        } else if (!echoed) {
          this.audio.play('echoStep', { role: event.role });
          echoed = true;
        }
      } else if (event.type === 'bump') this.audio.play('bump');
      else if (event.type === 'flub') this.audio.play('flub');
      else if (event.type === 'push') this.audio.play('push');
      else if (event.type === 'door') {
        this.audio.play('plate');
        this.audio.play(event.open ? 'doorOpen' : 'doorClose');
      }
    }
    if (action === 'W' && events.length === 0) this.audio.play('wait');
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
    if (parts.length) this.announce(parts.join(' '));
  }

  /* ---------------------------------------------------------------- HUD */

  buildHud() {
    const { level } = this;
    $('scene-no').textContent = sceneLabel(this.defs, this.index);
    $('scene-title').textContent = level.title;
    $('scene-direction').textContent = level.direction ?? '';
    const track = $('beat-track');
    track.style.setProperty('--beats', String(level.beats));
    track.innerHTML = '';
    this.trackRows = [];
    this.trackCells = [];
    for (let role = 0; role < level.roles; role += 1) {
      const style = roleStyle(role);
      const row = document.createElement('div');
      row.className = 'track-row';
      row.setAttribute('role', 'row');
      row.style.setProperty('--role', style.colour);
      row.style.setProperty('--role-dark', style.dark);
      const head = document.createElement('div');
      head.className = 'track-role';
      head.setAttribute('role', 'rowheader');
      const avatar = document.createElement('canvas');
      avatar.className = 'track-avatar';
      avatar.setAttribute('aria-hidden', 'true');
      drawAvatar(avatar, role, 28);
      head.append(avatar);
      const isTape = role < this.given.length;
      if (isTape) row.dataset.taped = 'true';
      head.insertAdjacentHTML('beforeend', `<span class="role-letter">${style.letter}</span>${isTape ? `<span class="tape-badge" title="On tape: locked">${ICONS.tape}</span>` : ''}<span class="role-name">${escapeHtml(style.name)}</span><span class="role-state"></span>`);
      row.append(head);
      const cells = [];
      for (let beat = 0; beat < level.beats; beat += 1) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.setAttribute('role', 'cell');
        row.append(cell);
        cells.push(cell);
      }
      track.append(row);
      this.trackRows.push(row);
      this.trackCells.push(cells);
    }
    this.syncHints();
  }

  syncHints() {
    if (!this.session) return;
    const { def, level } = this;
    const hint = hintFor(def, this.mode === 'opening' ? 0 : this.session.liveRole);
    const hintLine = $('hint-line');
    const showHint = Boolean(def.hint) && hint !== level.direction && this.mode !== 'opening';
    hintLine.textContent = showHint ? hint : '';
    hintLine.hidden = !showHint;
    const control = $('control-hint');
    const showControls = !this.getSettings().seenControls;
    control.hidden = !showControls;
    if (showControls) {
      control.innerHTML = this.inputKind === 'touch'
        ? '<b>Swipe</b> on the stage to move · <b>tap</b> it to wait a beat'
        : '<kbd>← ↑ ↓ →</kbd> or <kbd>WASD</kbd> move · <kbd>Space</kbd> waits · <kbd>Z</kbd> undoes';
    }
    $('hints').hidden = !showHint && !showControls;
  }

  /** Rebuilds every HUD value from the session (or from the replay on opening night). */
  sync() {
    const { session, level } = this;
    if (!session) return;
    const opening = this.mode === 'opening' && this.replay;
    const model = opening
      ? beatTrackModel({ roles: level.roles, beats: level.beats, liveRole: -1, recorded: this.replay.scripts, events: this.replay.events, playhead: this.playhead ?? 0 })
      : beatTrackModel({ roles: level.roles, beats: level.beats, liveRole: session.liveRole, recorded: session.recorded, live: session.live, events: session.events, playhead: this.playhead ?? session.beat });
    model.forEach((row, r) => {
      const rowEl = this.trackRows[r];
      rowEl.dataset.status = opening ? 'recorded' : row.status;
      const stateText = opening ? 'on stage' : row.status === 'live' ? 'you' : row.status === 'recorded' ? (r < this.given.length ? 'on tape' : 'replaying') : 'in the wings';
      rowEl.querySelector('.role-state').textContent = stateText;
      row.cells.forEach((cell, b) => {
        const el = this.trackCells[r][b];
        const cls = `cell k-${cell.kind}${cell.played ? ' played' : ''}${cell.now ? ' now' : ''}`;
        if (el.className !== cls) el.className = cls;
        const key = `${cell.action ?? ''}${cell.kind}`;
        if (el.dataset.key !== key) {
          el.dataset.key = key;
          el.innerHTML = cell.action ? `${ICONS[cell.action]}${cell.kind === 'flub' ? '<span class="flub-badge" aria-hidden="true">!</span>' : ''}` : '';
          const what = cell.action ? ACTION_WORDS[cell.action] : 'empty';
          const extra = cell.kind === 'flub' ? ', flubbed' : cell.kind === 'bump' ? ', blocked' : '';
          el.setAttribute('aria-label', `Beat ${b + 1}: ${what}${extra}`);
        }
      });
    });
    const style = roleStyle(session.liveRole);
    const playing = this.phase === 'play' && session.status === 'playing';
    $('take-status').innerHTML = opening
      ? '<b>Opening night</b> · the full cast'
      : `<b>Take ${session.liveRole - this.given.length + 1}</b> of ${level.roles - this.given.length} · Role ${style.letter}, ${escapeHtml(style.name)}`;
    const beatNow = opening ? this.playhead ?? 0 : Math.min((this.playhead ?? session.beat) + (session.status === 'playing' ? 1 : 0), level.beats);
    const flubs = opening ? this.replay.flubs : session.flubs;
    const steps = opening ? this.replay.steps : session.steps;
    $('beat-status').innerHTML = `Beat <b>${beatNow}</b>/${level.beats} · Steps <b>${steps}</b>${level.par === null ? '' : ` · Par ${level.par}`}${flubs ? ` · <span class="flub-count">${flubs} flub${flubs === 1 ? '' : 's'}</span>` : ''}`;
    $('btn-undo').disabled = !opening && session.beat === 0 && session.liveRole === this.given.length && this.phase === 'play';
    const locked = session.liveRole <= this.given.length;
    $('btn-prev').disabled = locked;
    $('btn-prev').title = locked && this.given.length ? 'The earlier roles are on tape and cannot be re-recorded' : 'Previous role (P)';
    $('btn-hold').disabled = !playing;
    $('btn-wait').disabled = !playing;
    this.canvas.setAttribute('aria-label', this.describeStage());
    this.syncHints();
  }

  describeStage() {
    const { session, level } = this;
    const onMarks = level.marks.filter(([x, y]) => session.state.actors.some((a) => a.x === x && a.y === y)).length;
    return `The stage: ${level.width} by ${level.height} tiles. ${session.state.actors.length} of ${level.roles} roles on stage. ${onMarks} of ${level.marks.length} marks covered.`;
  }

  /* -------------------------------------------------------------- frame */

  frame(now) {
    if (!this.level || this.phase === 'idle') return;
    this.renderer.resize();
    const since = now - this.applauseAt;
    const applause = since >= 0 && since < 3600 ? clamp(1 - since / 3600) ** 0.6 : 0;
    this.renderer.draw({
      sample: this.animator.sample(now),
      state: this.animator.state,
      liveRole: this.mode === 'opening' ? -1 : this.session.liveRole,
      taped: this.given.length,
      mode: this.mode,
      curtain: this.curtainValue(now),
      time: now,
      reduced: this.reduced,
      applause,
    });
  }

  /* --------------------------------------------------------- test hooks */

  summary() {
    const session = this.session;
    return {
      sceneId: this.level?.id ?? null,
      index: this.index,
      phase: this.phase,
      mode: this.mode,
      liveRole: session?.liveRole ?? null,
      given: this.given.length,
      beat: session?.beat ?? null,
      status: session?.status ?? null,
      ribbons: session?.ribbons ?? null,
      flubs: session?.flubs ?? null,
      steps: session?.steps ?? null,
      curtain: this.curtainValue(performance.now()),
    };
  }

  /** Plays whole scripts at once, without animation (test hook). */
  solveWith(scripts) {
    this.cancelFlow();
    this.clearCards();
    this.session = createSession(this.level, { recorded: this.given });
    this.mode = 'play';
    this.replay = null;
    this.playhead = null;
    scripts.forEach((script, role) => {
      if (role < this.given.length) return;
      if (role > this.given.length) this.session.nextTake();
      for (const action of script) this.session.act(action);
    });
    this.animator.snap(this.level, this.session.state, performance.now());
    this.buildHud();
    this.phase = 'play';
    this.setCurtain(1, 0);
    this.sync();
    if (this.session.status !== 'playing') this.endOfTake([]);
    return this.summary();
  }
}
