/**
 * The play screen's DOM side: it hosts a PlayFlow (flow.js holds the phase logic), draws
 * the stage, builds the cards and keeps the HUD in step. The session inside the flow is the
 * source of truth; `sync()` rebuilds every HUD value from it.
 */
import { StageAnimator, clamp, lerp, progress } from './anim.js';
import { StageRenderer, drawAvatar } from './render.js';
import { attachStagePointer } from './input.js';
import { PlayFlow, SO_FAR_TOAST_MS, listLetters } from './flow.js';
import { BLOCKED_RULE, actCardFor, beatTrackModel, countPart, escapeHtml, hintFor, nudgesOf, placeClear, sceneLabel, statusLine } from './model.js';
import { roleStyle } from './theme.js';
import { ICONS, rosette } from './icons.js';
import { pulseOf } from './score.js';
import { createPulse } from './tempo.js';

const ACTION_WORDS = { U: 'up', D: 'down', L: 'left', R: 'right', W: 'wait' };
const $ = (id) => document.getElementById(id);
/** The ticks of the pulse are handed to the sound this long before they are due, in ms, so that a late frame loses none. */
const TICKS_AHEAD = 1500;
/** How long the footlights flare after a beat in time, in ms. */
const FLARE_MS = 420;

export class PlayScreen {
  /**
   * @param {object} deps
   * @param {object[]} deps.defs level definitions, in play order (for `hint`)
   * @param {object[]} deps.levels the same scenes, parsed
   * @param {object} deps.audio
   * @param {() => {reduced: boolean, seenControls: boolean, tempo: boolean}} deps.getSettings
   * @param {(index: number, ribbons: object, steps: number) => void} deps.onSolved
   * @param {(index: number, progress: object|null) => void} deps.onProgress
   * @param {(index: number) => object|null} deps.getProgress saved rehearsal for a scene
   * @param {(index: number) => {fails: number, shown: number}|null} deps.getHelp failed
   *   curtains and nudges shown in a scene so far
   * @param {(index: number, help: {fails: number, shown: number}) => void} deps.onHelp
   * @param {(index: number) => void} deps.onSkip the player skipped the scene
   * @param {(index: number) => boolean} deps.isSolved the scene has been solved before
   * @param {(where: 'scenes'|'finale') => void} deps.onExit
   * @param {(text: string) => void} deps.announce
   */
  constructor(deps) {
    Object.assign(this, deps);
    this.canvas = $('stage');
    this.overlay = $('stage-overlay');
    this.dock = $('dock');
    this.renderer = new StageRenderer(this.canvas);
    this.animator = new StageAnimator();
    this.index = -1;
    this.level = null;
    this.flow = null;
    this.showPaths = true;
    // The acts whose title card has been shown since the page was opened.
    this.actsShown = new Set();
    this.curtainTween = { from: 0, to: 0, t0: 0, dur: 0 };
    this.applauseAt = -Infinity;
    this.inputKind = globalThis.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.toastTimer = null;
    this.trackCells = [];
    this.trackRows = [];
    // Game time stops while the menu is open, so tweens and curtains freeze with the flow.
    this.pausedAt = null;
    this.pausedTotal = 0;
    this.activeUntil = 0;
    this.lastDraw = -Infinity;
    this.dirty = true;
    // "Play in tempo": the pulse, when the press being handled was made, the last tick that
    // was handed to the sound, and the last beat that was in time. These run on the clock of
    // the event timestamps, not on game time.
    this.pulse = createPulse();
    this.pressAt = 0;
    this.tickedAt = -Infinity;
    this.flareAt = -Infinity;
    this.tempoText = '';
    this.clock = {
      now: () => this.now(),
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (id) => clearTimeout(id),
    };

    attachStagePointer(this.canvas, (command, source, at) => this.command(command, source, false, at));
    for (const button of document.querySelectorAll('#screen-play [data-cmd]')) {
      const slot = button.querySelector('[data-icon]');
      if (slot) slot.innerHTML = ICONS[slot.dataset.icon];
      button.addEventListener('click', (event) => {
        // A mouse or touch click should not leave focus on the button, or Space would
        // press it again instead of waiting a beat.
        if (event.detail > 0) button.blur();
        this.command(button.dataset.cmd, event.detail > 0 ? 'pointer' : 'keyboard', false, event.timeStamp);
      });
    }
    const onCardClick = (event) => {
      const button = event.target instanceof Element ? event.target.closest('[data-act]') : null;
      if (!this.flow) return;
      if (!button) {
        // The first card (and an act's title card) covers the screen and waits: a tap or
        // click anywhere lifts it.
        if (this.overlay.classList.contains('wide')) this.command('tap', 'pointer');
        return;
      }
      this.audio.unlock();
      this.flow.cardAction(button.dataset.act);
    };
    this.overlay.addEventListener('click', onCardClick);
    this.dock.addEventListener('click', onCardClick);
    // The nudge line carries its own "Hide" button.
    $('hints').addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('[data-act="hide-nudge"]') : null;
      if (button) this.command('hide-nudge', event.detail > 0 ? 'pointer' : 'keyboard');
    });
    // A touch screen shows no tooltip: a tap on the "N blocked so far" count gives its rule
    // as a line on screen (Z01).
    $('beat-status').addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('.blocked-count')) this.toast(BLOCKED_RULE, SO_FAR_TOAST_MS);
    });
    const direction = $('scene-direction');
    direction.addEventListener('click', (event) => {
      const open = direction.getAttribute('aria-expanded') !== 'true';
      direction.setAttribute('aria-expanded', String(open));
      // As with the buttons: a mouse or touch click must not leave the focus here, or Space
      // and Enter would go to this control and no longer wait a beat or lift a card.
      if (event.detail > 0) direction.blur();
    });
    if (globalThis.ResizeObserver) {
      new ResizeObserver(() => {
        this.dirty = true;
        this.fitCard();
      }).observe($('stage-wrap'));
    }
  }

  get reduced() {
    return this.getSettings().reduced;
  }

  get phase() {
    return this.flow ? this.flow.phase : 'idle';
  }

  get session() {
    return this.flow ? this.flow.session : null;
  }

  /** Milliseconds of un-paused time. */
  now() {
    return (this.pausedAt ?? performance.now()) - this.pausedTotal;
  }

  wake(ms) {
    this.activeUntil = Math.max(this.activeUntil, this.now() + ms);
    this.dirty = true;
  }

  /* ------------------------------------------------------------ scenes */

  /**
   * Opens a scene behind its first card.
   * @param {number} index
   * @param {{fresh?: boolean, act?: boolean}} [options] fresh: ignore any saved rehearsal;
   *   act: the player came here by playing on or from a menu, so the first scene of Act II
   *   or III is opened with the act's title card (once for each act, and never on top of a
   *   rehearsal that is being restored)
   */
  loadScene(index, { fresh = false, act = false } = {}) {
    this.leave();
    this.index = index;
    this.level = this.levels[index];
    this.def = this.defs[index];
    this.showPaths = true; // the first card promises the floor lines, so every scene starts with them
    this.applauseAt = -Infinity;
    this.renderer.clearConfetti();
    this.renderer.resize();
    this.renderer.setLevel(this.level);
    this.audio.setAct(this.level.act);
    if (fresh) this.onProgress(index, null);
    const saved = fresh ? null : this.getProgress(index);
    let actCard = act && !saved ? actCardFor(this.levels, index) : null;
    if (actCard && this.actsShown.has(actCard.label)) actCard = null;
    if (actCard) this.actsShown.add(actCard.label);
    // A scene that is already solved, or is being rehearsed again, opens without the nudges
    // asked for earlier; they come back when asked for.
    const solvedBefore = this.isSolved(index);
    this.flow = new PlayFlow({
      showPar: () => this.isSolved(index),
      nudgesOpen: !fresh && !solvedBefore,
      level: this.level,
      host: this,
      clock: this.clock,
      isReduced: () => this.reduced,
      isLast: index + 1 >= this.levels.length,
      label: sceneLabel(this.levels, index),
      saved,
      actCard,
      nudges: nudgesOf(this.def),
      help: this.getHelp(index),
      isTouch: () => this.inputKind === 'touch',
      primer: this.primerFor(index),
      pulse: () => (this.getSettings().tempo ? pulseOf(this.level.act) : null),
    });
    this.buildHud();
    this.flow.start();
  }

  /**
   * The rules in two sentences, for the first card of a scene that a player opens before
   * having solved anything: the first scene of Act II or III, reached from the title's
   * "Jump to Act III" or from the Scenes page. The first scene of the game teaches the same
   * through its own hint, so it gets no such line.
   */
  primerFor(index) {
    if (index === 0 || this.levels.some((_, i) => this.isSolved(i))) return '';
    const move = this.inputKind === 'touch' ? 'Swipe to move, tap to wait' : 'Arrow keys move, Space waits';
    return `New here? ${move}; a take lasts a fixed number of beats. The scene works when every mark (a cross on the floor) has an actor on it as the curtain falls.`;
  }

  /** Leaves the screen: stops timers so nothing fires after the player has gone. */
  leave() {
    if (this.flow) this.flow.stop();
    this.flow = null;
    $('btn-skip').hidden = true;
    this.syncPulse();
    this.audio.hush();
    this.setPaused(false);
    this.card(null);
  }

  /** Freezes the scene while a dialog is open. */
  setPaused(paused) {
    if (paused === (this.pausedAt !== null)) return;
    if (paused) {
      this.pausedAt = performance.now();
      this.flow?.pause();
    } else {
      this.pausedTotal += performance.now() - this.pausedAt;
      this.pausedAt = null;
      this.flow?.resume();
      this.dirty = true;
    }
    this.syncPulse();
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
   * @param {string} command a flow command (see flow.js) or 'paths'
   * @param {string} [source] 'keyboard', 'touch', 'mouse' or 'pointer'
   * @param {boolean} [repeat] the press is the auto-repeat of a held key
   * @param {number} [at] when the press was made, on the clock of performance.now()
   */
  command(command, source = 'keyboard', repeat = false, at = performance.now()) {
    if (!this.flow) return;
    this.pressAt = at;
    this.audio.unlock();
    this.noteInput(source);
    if (command === 'paths') {
      // On a take card G, like every other game key, only lifts the card.
      if (this.flow.phase === 'intro' || this.flow.phase === 'interlude') this.flow.command('continue', source, repeat);
      else if (!repeat) this.togglePaths();
      return;
    }
    this.flow.command(command, source, repeat);
  }

  togglePaths() {
    if (!this.level.given.length) return;
    this.showPaths = !this.showPaths;
    this.toast(this.showPaths ? 'Tape paths shown' : 'Tape paths hidden');
    this.sync();
  }

  /* ------------------------------------------- host calls from the flow */

  snap(state) {
    this.animator.snap(this.level, state, this.now());
    this.wake(200);
  }

  move(state, events, dur) {
    this.animator.transition(this.level, state, events, this.now(), dur);
    this.wake(Math.max(dur, 0) + 900);
  }

  sound(name, options) {
    this.audio.play(name, options);
  }

  /** The notes of a beat and its chord; `replay` places it in a replay that runs by itself (audio.js). */
  music(notes, replay, chord) {
    this.audio.notes(notes, replay, chord);
    if (replay && this.getSettings().tempo) this.flareAt = performance.now();
  }

  hush() {
    this.audio.hush();
  }

  /** True while the take in hand is still being counted in, at the press being handled (tempo.js). */
  counting() {
    return this.pulse.countIn(this.pressAt) !== null;
  }

  /**
   * Counts the take in again from the top, by stopping the pulse and letting syncPulse start
   * it the way it always does. True when there was a pulse to start again.
   */
  recount() {
    if (!this.pulse.running) return false;
    this.pulse.stop();
    this.audio.cancelTicks(performance.now());
    this.syncPulse();
    return this.pulse.running;
  }

  /** How the press being played sat on the pulse, or null when none is running (tempo.js). */
  judge() {
    const quiet = this.pulse.level(this.pressAt) < 1;
    const timing = this.pulse.press(this.pressAt);
    if (timing && quiet) {
      // The pulse had stepped back while nobody played. Its grid stays where it is; the ticks
      // that were handed over softly are taken back and come again in full.
      this.audio.cancelTicks(this.pressAt + this.pulse.period / 2);
      this.tickedAt = this.pressAt;
    }
    if (timing?.mark === 'in') this.flareAt = performance.now();
    return timing;
  }

  curtain(to, dur) {
    const now = this.now();
    this.curtainTween = { from: this.curtainValue(now), to, t0: now, dur };
    this.wake(dur + 100);
  }

  curtainValue(now) {
    const c = this.curtainTween;
    return lerp(c.from, c.to, progress(now, c.t0, c.dur));
  }

  celebrate(on) {
    if (on) {
      this.applauseAt = this.now();
      this.renderer.burst(this.applauseAt);
      this.wake(6500);
    } else {
      this.applauseAt = -Infinity;
      this.renderer.clearConfetti();
      this.dirty = true;
    }
  }

  solved(ribbons, steps) {
    this.onSolved(this.index, ribbons, steps);
  }

  progress() {
    this.onProgress(this.index, this.flow.progress());
  }

  help(state) {
    this.onHelp(this.index, state);
  }

  exit(where) {
    const last = this.index + 1 >= this.levels.length;
    if (where === 'skip') {
      // Skipping opens the next scene and leaves this one unsolved; skipping the last
      // scene leads back to the scene list, never to the curtain call.
      this.onSkip(this.index);
      if (last) {
        this.onExit('scenes');
        return;
      }
      this.audio.play('ui');
      this.loadScene(this.index + 1, { act: true });
      this.toast('Scene skipped · it stays open on the Scenes page');
      return;
    }
    if (where === 'again') this.loadScene(this.index, { fresh: true });
    else if (where === 'scenes') this.onExit('scenes');
    else if (!last) {
      this.audio.play('ui');
      this.loadScene(this.index + 1, { act: true });
    } else this.onExit('finale');
  }

  /**
   * @param {string} text
   * @param {number} [ms] how long the line stays up when nothing takes it down sooner
   */
  toast(text, ms = 2200) {
    const el = $('toast');
    el.textContent = text;
    el.hidden = false;
    this.announce(text);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.hidden = true;
    }, ms);
  }

  /** Takes the toast down at once: what it said was about a beat that has passed (X10). */
  untoast() {
    clearTimeout(this.toastTimer);
    $('toast').hidden = true;
  }

  /* ------------------------------------------------------------- cards */

  /**
   * Shows a card, or clears it with `card(null)`. Most cards lie over the stage. The "not
   * working yet" card is docked beside or below it instead, so that the stage, and where
   * everybody stopped, stays in view.
   */
  card(kind, info) {
    const active = document.activeElement;
    if (this.overlay.contains(active) || this.dock.contains(active)) active.blur();
    // A scene's first card and an act's title card wait for the player, so they may use the
    // whole screen. The result card is laid over the whole screen too, so a short stage
    // never clips its buttons.
    this.overlay.classList.toggle('wide', kind === 'act' || (kind === 'take' && Boolean(info.first)));
    this.overlay.classList.toggle('free', kind === 'result');
    const docked = kind === 'stuck';
    // Room that was made for a result card on a phone is given back with the card.
    $('screen-play').removeAttribute('data-result');
    this.dock.hidden = !docked;
    $('screen-play').toggleAttribute('data-docked', docked);
    this.dock.innerHTML = docked ? this.stuckCardHtml(info) : '';
    if (!kind || docked) {
      this.overlay.innerHTML = '';
      this.syncHints();
      this.dirty = true;
      if (!kind) return;
    } else if (kind === 'take') this.overlay.innerHTML = this.takeCardHtml(info);
    else if (kind === 'opening') this.overlay.innerHTML = this.openingCardHtml(info);
    else if (kind === 'act') this.overlay.innerHTML = this.actCardHtml(info);
    else this.overlay.innerHTML = this.resultCardHtml(info);
    const avatar = this.overlay.querySelector('.slate-avatar');
    if (avatar) drawAvatar(avatar, info.role, 44);
    this.fitCard();
    // Enter on the default button must never throw work away: the docked card focuses
    // Undo (one beat back), not Retake.
    const button = docked ? this.dock.querySelector('[data-act="undo"]') : kind === 'result' ? this.overlay.querySelector('.handoff-again [data-act]') ?? this.overlay.querySelector('[data-act="next"]') : null;
    if (button) {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: 'nearest' });
    }
    this.syncHints();
    this.dirty = true;
  }

  /** Shrinks a card that is taller or wider than the stage, so nothing is cut off. */
  fitCard() {
    const card = this.overlay.firstElementChild;
    if (!card) return;
    if (!card.classList.contains('card-take')) {
      // Cards with buttons sit over the stage when they fit there. When the stage is too
      // short they spill past it but never past the window, so the way on is never clipped.
      const stage = $('stage-wrap').getBoundingClientRect();
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      card.style.maxHeight = `${vh - 16}px`;
      const h = card.offsetHeight;
      const w = card.offsetWidth;
      // With the stage beside the HUD, the result card goes into the free part of the side
      // column when it fits there, so the final pose on the stage stays in view.
      const track = document.querySelector('#screen-play .track-panel').getBoundingClientRect();
      const controls = document.querySelector('#screen-play .controls').getBoundingClientRect();
      const play = $('screen-play');
      const result = card.classList.contains('card-result');
      const place = (top, left) => {
        card.style.top = `${top}px`;
        card.style.left = `${left}px`;
      };
      // A phone that made room for the card below the beat track (see below) keeps it there.
      if (play.hasAttribute('data-result')) {
        if (result && vw <= 639) {
          play.style.setProperty('--result-h', `${h}px`);
          place(vh - h - 8, Math.max(8, (vw - w) / 2));
          return;
        }
        play.removeAttribute('data-result');
      }
      const beside = result && track.left >= stage.right
        && controls.top - track.bottom >= h + 16 && track.width >= w;
      if (beside) {
        card.style.top = `${track.bottom + (controls.top - track.bottom - h) / 2}px`;
        card.style.left = `${track.left + (track.width - w) / 2}px`;
        return;
      }
      if (result && vw <= 639 && track.top >= stage.bottom - 1) {
        // On a phone the beat track is under the stage, and the card must cover neither the
        // actors nor the status line and the track (seventh review, X04). When the stage
        // has a clear place for it, it goes there. When it has none, the control row, the
        // hint and the stage direction (none of them of use on this card) give up their
        // room: the stage is drawn smaller and the card stands below the track.
        const above = { left: 0, top: 0, right: vw, bottom: stage.top - 6 };
        const spot = placeClear({ w, h, vw, vh: track.top, stage, avoid: [...this.actorRects(), above] });
        if (spot.clear && spot.top + h <= track.top) {
          place(spot.top, spot.left);
          return;
        }
        play.setAttribute('data-result', '');
        // The card may be lower in this place (see styles.css), so it is measured again.
        const low = card.offsetHeight;
        play.style.setProperty('--result-h', `${low}px`);
        const stageNow = $('stage-wrap').getBoundingClientRect();
        const trackNow = document.querySelector('#screen-play .track-panel').getBoundingClientRect();
        if (trackNow.top >= stageNow.bottom - 1 && trackNow.bottom <= vh - low - 8) {
          place(vh - low - 8, Math.max(8, (vw - w) / 2));
          this.dirty = true;
          return;
        }
        // No room even so (a very short window): as before, the card only keeps off the actors.
        play.removeAttribute('data-result');
      }
      if (result) {
        // Otherwise it goes where it covers nobody: the actors on their marks are the
        // picture the player worked for (sixth review, W08).
        // In tempo the beat track shows where the handoff landed or was missed, so the card
        // keeps off it as well when there is a place that does (cold play-test, fix 5).
        const shown = card.classList.contains('has-handoff') ? placeClear({ w, h, vw, vh, stage, avoid: [...this.actorRects(), track] }) : null;
        const spot = shown?.clear ? shown : placeClear({ w, h, vw, vh, stage, avoid: this.actorRects() });
        card.style.top = `${spot.top}px`;
        card.style.left = `${spot.left}px`;
        return;
      }
      const anchor = card.classList.contains('card-stuck') ? stage.bottom - h - stage.height * 0.03 : stage.top + (stage.height - h) / 2;
      card.style.top = `${Math.max(8, Math.min(anchor, vh - h - 8))}px`;
      card.style.left = `${Math.max(8, Math.min(stage.left + (stage.width - w) / 2, vw - w - 8))}px`;
      return;
    }
    const availH = this.overlay.clientHeight - 16;
    const availW = this.overlay.clientWidth - 16;
    const scale = Math.max(0.5, Math.min(1, availH / card.offsetHeight, availW / card.offsetWidth));
    card.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
  }

  takeCardHtml(info) {
    const style = roleStyle(info.role);
    const notes = info.notes
      .map((note, i) => `<p class="slate-note${note === info.goal ? ' slate-goal' : info.taped && info.first ? ' slate-tape' : ''}">${note === info.goal ? `${ICONS.handoff} ` : ''}${i === 0 && info.taped && info.first ? `<span class="tape-chip">${ICONS.tape}On tape</span> ` : ''}${escapeHtml(note)}</p>`)
      .join('');
    // Every take card says the same thing. Other game keys lift it too, but these always do.
    const prompt = info.waits
      ? `<p class="slate-prompt">${this.inputKind === 'touch' ? 'Tap to begin' : 'Press Enter or Space to begin'}</p>`
      : '';
    return `<div class="card card-take" aria-hidden="true">
        <div class="clapper"><div class="clapper-arm"></div><div class="clapper-base"></div></div>
        <div class="slate">
          <p class="slate-scene">${escapeHtml(info.label)}</p>
          <p class="slate-title">${escapeHtml(info.title)}</p>
          <div class="slate-row">
            <p class="slate-take${info.rerecord ? ' slate-again' : ''}">${info.rerecord ? '<span>Take</span> again' : `<span>Take</span> ${info.takeNo}<small> of ${info.takeTotal}</small>`}</p>
            <div class="slate-role" style="--role:${style.colour}">
              <canvas class="slate-avatar" width="44" height="44"></canvas>
              <p><span>Role ${style.letter}</span>${escapeHtml(style.name)}</p>
            </div>
          </div>
          ${info.direction ? `<p class="slate-note">${escapeHtml(info.direction)}</p>` : ''}
          ${notes}
          ${prompt}
        </div>
      </div>`;
  }

  /** The title card of an act: a marquee with the act's number, name and one line. */
  actCardHtml(info) {
    return `<div class="card card-opening card-act" aria-hidden="true">
        <p class="marquee-eyebrow">${escapeHtml(info.label)}</p>
        <p class="marquee-title">${escapeHtml(info.name)}</p>
        <p class="marquee-sub">${escapeHtml(info.line)}</p>
        <p class="slate-prompt">${this.inputKind === 'touch' ? 'Tap to go on' : 'Press Enter or Space to go on'}</p>
      </div>`;
  }

  openingCardHtml(info) {
    return `<div class="card card-opening" aria-hidden="true">
        <p class="marquee-eyebrow">Tonight</p>
        <p class="marquee-title">Opening Night</p>
        <p class="marquee-sub">${escapeHtml(info.title)}</p>
      </div>`;
  }

  stuckCardHtml(info) {
    const nudge = info.nudges.length
      ? `<p class="stuck-nudge"><b>Nudge${info.nudges.length > 1 ? ` ${info.nudges.length}` : ''}</b> <span class="nudge-text">${escapeHtml(info.nudges[info.nudges.length - 1])}</span> ${this.hideNudgeHtml()}</p>`
      : '';
    // Each button has a full label and a short one for narrow screens; the accessible name
    // is always the full one.
    const button = (act, long, short, title, cls = '') =>
      `<button class="btn${cls}" type="button" data-act="${act}" aria-label="${long}" title="${title}"><span class="long">${long}</span><span class="short">${short}</span></button>`;
    return `<div class="card-stuck" role="group" aria-labelledby="stuck-title">
        <div class="stuck-text">
          <h3 id="stuck-title">The scene isn't working yet</h3>
          <p class="stuck-why">${escapeHtml(info.why)} <span class="stuck-advice">${escapeHtml(info.advice)}</span>${info.amend.length ? ' <span class="stuck-keep">Re-record one role: the rest are kept.</span>' : ''}</p>
          ${nudge}
        </div>
        <div class="card-buttons">
          ${button('undo', 'Undo a beat', 'Undo', 'Step back one beat', ' btn-primary')}
          ${info.amend.length
    ? button('retake', `Retake Role ${info.liveLetter}`, 'Retake', `Clear Role ${info.liveLetter}'s take and run it again`)
    : button('retake', 'Retake', 'Retake', 'Clear this take and run it again')}
          ${info.amend.map(({ role, letter }) => button(`amend${role}`, `Re-record Role ${letter}`, `Re-record ${letter}`, `Record Role ${letter} again (${role + 1}). Every other take is kept and replays around you`)).join('')}
          ${info.nudgeButton ? button('nudge', info.nudgeButton, info.nudges.length ? 'Nudge 2' : info.nudgeButton === 'Show the nudge' ? 'Nudge' : 'Nudge?', 'Show a pointer for this scene', ' btn-help') : ''}
          ${info.canSkip ? button('skip', info.skipButton, 'Skip', 'Open the next scene and leave this one unsolved', ' btn-help') : ''}
        </div>
      </div>`;
  }

  /** The small button at the end of a nudge that takes it off the screen. */
  hideNudgeHtml() {
    return `<button class="nudge-hide" type="button" data-act="hide-nudge" aria-label="Hide the nudge" title="Hide the nudge (X). ${this.inputKind === 'touch' ? 'The nudge button' : 'N'} shows it again.">Hide<kbd>X</kbd></button>`;
  }

  resultCardHtml(info) {
    const ribbons = info.ribbons
      .map((r, i) => `<li class="award ${r.earned ? 'earned' : 'missed'}" style="--i:${i}">
          ${rosette(r.kind, r.earned)}
          <span class="award-name">${r.name}<span class="sr-only">${r.earned ? ' ribbon earned' : ' ribbon not earned'}.</span></span>
          <span class="award-note">${escapeHtml(r.note)}</span>
        </li>`)
      .join('');
    const { tempo, handoff } = info;
    const why = !tempo || tempo.earned ? '' : tempo.short ? ` Time ${tempo.short} more move${tempo.short === 1 ? '' : 's'} to qualify.` : ' The mark is for four out of five.';
    // In tempo the handoff is the award: it leads the card, and after a miss the way to try
    // again is the button in hand. "Bravo!" and the count of moves step back to one line.
    const again = handoff && !handoff.together ? (handoff.missed ?? [handoff.again]).filter(Boolean) : [];
    const head = handoff
      ? `<h3 id="result-title" class="result-title handoff-title ${handoff.together ? 'earned' : 'missed'}">${ICONS.handoff}Handoff ${handoff.together ? 'landed' : 'missed'}</h3>
          <p class="handoff-line">${escapeHtml(handoff.line)}</p>
          ${again.length ? `<p class="handoff-again">${again.map(({ role, letter }, i) => `<button class="btn${i === 0 ? ' btn-primary' : ''}" type="button" data-act="amend${role}" title="The other takes are kept">Record ${letter} again</button>`).join('')}</p>` : ''}
          <p class="result-bravo"><b>Bravo!</b> <span class="result-summary">${escapeHtml(info.summary)}</span></p>`
      : `<h3 id="result-title" class="result-title">Bravo!</h3>
          <p class="result-summary">${escapeHtml(info.summary)}</p>`;
    return `<div class="card card-result${handoff ? ' has-handoff' : ''}" role="dialog" aria-labelledby="result-title">
        <div class="result-head">
          <p class="card-eyebrow">${escapeHtml(info.label)} · ${escapeHtml(info.title)}</p>
          ${head}
        </div>
        <ul class="awards${info.ribbons.length === 1 ? ' single' : ''}">${ribbons}</ul>
        <div class="result-actions">
          ${tempo ? `<p class="tempo-mark ${tempo.earned ? 'earned' : 'missed'}">${ICONS.note}<b>In time</b><span class="sr-only">${tempo.earned ? ' mark earned.' : ' mark not earned.'}</span> <span class="award-note">${tempo.inTime} of ${tempo.judged}<span class="tempo-more"> beats on the pulse</span>${tempo.unjudged ? ` · ${tempo.unjudged} move${tempo.unjudged === 1 ? '' : 's'} not judged` : ''}.${why}</span></p>` : ''}
          <div class="card-buttons">
            <button class="btn${again.length ? '' : ' btn-primary'}" type="button" data-act="next">${info.last ? 'Curtain call' : 'Next scene'}</button>
            <button class="btn" type="button" data-act="replay">Replay</button>
            <button class="btn" type="button" data-act="scenes">Scenes</button>
          </div>
          <button class="link-btn" type="button" data-act="again">Rehearse this scene again</button>
        </div>
      </div>`;
  }

  /* ---------------------------------------------------------------- HUD */

  buildHud() {
    const { level } = this;
    const taped = level.given.length;
    $('scene-no').textContent = sceneLabel(this.levels, this.index);
    $('scene-title').textContent = level.title;
    const direction = $('scene-direction');
    direction.textContent = level.direction;
    direction.setAttribute('aria-expanded', 'false');
    $('tape-tools').hidden = taped === 0;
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
      const isTape = role < taped;
      if (isTape) row.dataset.taped = 'true';
      head.insertAdjacentHTML('beforeend', `<span class="role-letter">${style.letter}</span>${isTape ? `<span class="tape-badge" title="On tape: locked">${ICONS.tape}</span>` : ''}<span class="role-name">${escapeHtml(style.name)}</span><span class="role-state"></span>`);
      if (!isTape) {
        // A role that has a take can be picked here to record it again; the others are kept.
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'role-pick';
        pick.hidden = true;
        pick.dataset.role = String(role);
        pick.setAttribute('aria-label', `Re-record Role ${style.letter} and keep the other takes`);
        pick.title = `Re-record Role ${style.letter} (${role + 1}): the other takes are kept and replay around you`;
        pick.addEventListener('click', (event) => {
          if (event.detail > 0) pick.blur();
          this.command(`amend${role}`, event.detail > 0 ? 'pointer' : 'keyboard');
        });
        head.append(pick);
      }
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
  }

  syncHints() {
    if (!this.flow) return;
    const { def, level } = this;
    const touch = this.inputKind === 'touch';
    const hint = hintFor(def, touch);
    const help = this.flow.hud().help;
    const nudge = help.nudges[help.nudges.length - 1] ?? '';
    const calm = this.flow.mode !== 'opening';
    // Opening night is skipped by its own button (or Enter), never by a key that plays a beat.
    $('btn-skip').hidden = !['solved-intro', 'opening'].includes(this.flow.phase);
    // A nudge the player asked for stays on screen and takes the hint's place.
    const nudgeLine = $('nudge-line');
    const showNudge = Boolean(nudge) && calm;
    nudgeLine.hidden = !showNudge;
    const nudgeHtml = showNudge ? `<b>Nudge${help.nudges.length > 1 ? ` ${help.nudges.length}` : ''}</b> <span class="nudge-text">${escapeHtml(nudge)}</span> ${this.hideNudgeHtml()}` : '';
    if (nudgeLine.dataset.html !== nudgeHtml) {
      // Rebuilt only when it changes, so the Hide button keeps the focus between beats.
      nudgeLine.dataset.html = nudgeHtml;
      nudgeLine.innerHTML = nudgeHtml;
    }
    const nudgeButton = $('btn-nudge');
    const showButton = help.nudge && (help.more || help.hidden) && calm;
    nudgeButton.hidden = !showButton;
    nudgeButton.querySelector('.nudge-label').textContent = help.hidden ? 'Show the nudge' : help.nudges.length ? 'Another nudge' : 'Need a nudge?';
    const hintLine = $('hint-line');
    const showHint = Boolean(def.hint) && hint !== level.direction && calm && !showNudge;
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
    // The docked card takes the hints' place while it is up.
    $('hints').hidden = !this.dock.hidden || (!showHint && !showControls && !showNudge && !showButton);
  }

  /** Rebuilds every HUD value from the flow. */
  sync() {
    const { flow, level } = this;
    if (!flow || this.trackRows.length !== level.roles) return;
    const hud = flow.hud();
    beatTrackModel(hud.track).forEach((row, r) => {
      const rowEl = this.trackRows[r];
      rowEl.dataset.status = row.status;
      const canPick = Boolean(hud.amendable[r]);
      const stateText = hud.opening ? 'on stage' : row.status === 'live' ? (hud.amending === r ? 'you, again' : 'you') : row.status === 'recorded' ? (r < hud.taped ? 'on tape' : canPick ? `replaying · re-record${this.inputKind === 'touch' ? '' : ` (${r + 1})`}` : 'replaying') : 'in the wings';
      rowEl.querySelector('.role-state').textContent = stateText;
      const pick = rowEl.querySelector('.role-pick');
      if (pick) pick.hidden = !canPick;
      rowEl.toggleAttribute('data-pick', canPick);
      row.cells.forEach((cell, b) => {
        const el = this.trackCells[r][b];
        const timing = hud.timing[r]?.[b]?.mark;
        const hand = cell.action ? hud.hands.get(`${r}/${b}`) : undefined;
        const cls = `cell k-${cell.kind}${cell.played ? ' played' : ''}${cell.now ? ' now' : ''}${timing === 'in' ? ' in-time' : ''}${hand ? ` hand-${hand}` : ''}`;
        if (el.className !== cls) el.className = cls;
        const key = `${cell.action ?? ''}${cell.kind}${timing ?? ''}${hand ?? ''}`;
        if (el.dataset.key !== key) {
          el.dataset.key = key;
          el.innerHTML = cell.action ? `${ICONS[cell.action]}${cell.kind === 'flub' ? '<span class="flub-badge" aria-hidden="true">!</span>' : ''}` : '';
          const what = cell.action ? ACTION_WORDS[cell.action] : 'empty';
          const extra = `${cell.kind === 'flub' ? ', flubbed' : cell.kind === 'bump' ? ', blocked' : ''}${timing === 'in' ? ', in time' : ''}${hand === 'landed' ? ', handoff landed' : hand ? ', handoff' : ''}`;
          el.setAttribute('aria-label', `Beat ${b + 1}: ${what}${extra}`);
        }
      });
    });
    const style = roleStyle(hud.role);
    const tapeText = hud.taped ? ` <span class="tape-inline">+ ${ICONS.tape}${hud.taped} on tape</span>` : '';
    // Both status lines are built from parts, so they wrap only between parts.
    let status;
    if (hud.opening) status = ['<b>Opening night</b>', 'the full cast'];
    else if (hud.preview) status = [`<b>Watching the tape${hud.taped > 1 ? 's' : ''}</b>`, `Role${hud.taped > 1 ? 's' : ''} ${listLetters(hud.taped)} alone`];
    else if (hud.amending !== null) status = [`<b>Re-recording</b> Role ${style.letter}<span class="role-long">, ${escapeHtml(style.name)}</span>`, 'the other takes replay'];
    else status = [`<b>Take ${hud.takeNo}</b> of ${hud.takeTotal}${tapeText}`, `Role ${style.letter}<span class="role-long">, ${escapeHtml(style.name)}</span>`];
    $('take-status').innerHTML = statusLine(status);
    // Par counts every move that is tried, a bump into a wall included, and so does this.
    const counts = 'title="Every move you try counts, bumps included. Waits are free."';
    $('beat-status').innerHTML = statusLine([
      `Beat <b>${hud.beat}</b>/${hud.beats}`,
      hud.preview ? '' : `<span ${counts}>${hud.taped ? 'Your moves' : 'Moves'} <b>${hud.steps}</b></span>`,
      hud.preview || hud.par === null ? '' : `<span ${counts}>Par ${hud.par}</span>`,
      countPart(hud),
    ]);
    $('btn-undo').disabled = !hud.canUndo;
    $('btn-retake').disabled = !hud.canRetake;
    $('btn-prev').disabled = !hud.canPrev;
    const prevTitle = hud.canPrev
      ? `Back to Role ${hud.prevLetter} (P): clears its take and the one in hand so you can record them again. Undo straight after brings them back. To change one role and keep the rest, pick it in the role list.`
      : hud.preview ? 'Previous role (P): not while the tapes are being watched'
        : hud.amending !== null ? 'Previous role (P): finish this take first, or undo at its first beat to keep the old one'
        : hud.taped ? 'The earlier roles are on tape and cannot be re-recorded' : 'Previous role (P): there is no earlier role yet';
    $('btn-prev').title = prevTitle;
    // The button says on its face what it costs, since a touch screen shows no tooltip.
    $('prev-sub').hidden = !hud.canPrev;
    $('prev-sub').textContent = hud.canPrev ? `clears ${hud.prevLetter}'s take` : '';
    $('btn-prev').setAttribute('aria-label', hud.canPrev ? `Go back to Role ${hud.prevLetter} and clear its take` : 'Go back to the previous role');
    $('btn-hold').disabled = !hud.canHold;
    $('btn-wait').disabled = !hud.canWait;
    $('btn-tapes').disabled = !hud.canTapes;
    $('btn-tapes').setAttribute('aria-pressed', String(hud.preview));
    $('btn-paths').setAttribute('aria-pressed', String(this.showPaths));
    this.canvas.setAttribute('aria-label', `The stage: ${level.width} by ${level.height} tiles. ${flow.session.state.actors.length} of ${level.roles} roles on stage. ${hud.marksCovered} of ${level.marks.length} marks covered.`);
    const last = hud.timing[hud.role]?.at(-1);
    this.tempoText = hud.streak ? `In time <b>${hud.streak}</b>` : last?.twice ? 'One move a beat' : last?.mark === 'off' ? 'Off the beat' : 'Move on the pulse';
    this.syncPulse();
    this.syncHints();
    this.dirty = true;
  }

  /* -------------------------------------------------------------- frame */

  /**
   * "Play in tempo": the pulse runs while a take is being played. This is asked whenever
   * that may have changed, and not only on the next frame, which a hidden page never draws.
   */
  syncPulse() {
    const { pulse } = this;
    const { tempo } = this.getSettings();
    const playing = this.flow?.phase === 'play' && this.session.status === 'playing' && this.pausedAt === null && tempo;
    // Switched on in the middle of a take: its card is gone, so the goal is said now.
    if (playing && this.tempoWas === false) this.flow.noteTempo();
    if (this.flow) this.tempoWas = tempo;
    if (playing === pulse.running) return;
    const now = performance.now();
    if (playing) {
      pulse.start(now, pulseOf(this.level.act));
      this.tickedAt = now;
    } else {
      pulse.stop();
      this.audio.cancelTicks(now);
    }
  }

  /**
   * The pulse is seen in the footlights and heard as a tick, both on the clock of the player's
   * presses. The ticks are the grid that presses are judged against (tempo.js), and they go on
   * until the curtain: softer while nobody plays, never silent.
   */
  framePulse() {
    this.syncPulse();
    const { pulse } = this;
    const now = performance.now();
    const { tempo } = this.getSettings();
    const count = $('tempo-count');
    if (count.hidden === pulse.running) count.hidden = !pulse.running;
    const level = pulse.level(now);
    if (pulse.running) {
      for (let due = pulse.next(Math.max(now, this.tickedAt + pulse.period / 2)); due < now + TICKS_AHEAD; due = pulse.next(due + pulse.period / 2)) {
        this.tickedAt = due;
        this.audio.tick(due, pulse.level(due), pulse.strong(due));
      }
      const counted = pulse.countIn(now);
      const text = counted === null ? this.tempoText : `Count in${counted ? ` <b>${counted}</b>` : ''}`;
      if (count.dataset.html !== text) {
        count.dataset.html = text;
        count.innerHTML = text;
      }
    }
    const flare = tempo ? Math.max(0, 1 - (now - this.flareAt) / FLARE_MS) : 0;
    // While nobody plays the lights step back with the tick, so that the way back in is there to see.
    const glow = Math.max(pulse.glow(now) * (0.6 * level), flare) * (this.reduced ? 0.5 : 1);
    const lights = $('pulse');
    const opacity = glow.toFixed(2);
    if (lights.style.opacity !== opacity) lights.style.opacity = opacity;
  }

  frame() {
    if (!this.flow || !this.level) return;
    this.framePulse();
    const now = this.now();
    const resized = this.renderer.resize();
    // Draw every frame while something moves; otherwise a slow tick keeps the echo shimmer
    // alive, and with reduced motion (or while paused) nothing is redrawn at all.
    const active = now < this.activeUntil;
    const ambient = !this.reduced && this.pausedAt === null && now - this.lastDraw >= 100;
    if (!(resized || this.dirty || active || ambient)) return;
    this.dirty = false;
    this.lastDraw = now;
    const since = now - this.applauseAt;
    const applause = since >= 0 && since < 3600 ? clamp(1 - since / 3600) ** 0.6 : 0;
    const view = this.flow.view();
    this.renderer.draw({
      sample: this.animator.sample(now),
      state: this.animator.state,
      liveRole: view.liveRole,
      taped: view.taped,
      mode: view.mode,
      paths: this.showPaths ? view.paths : [],
      curtain: this.curtainValue(now),
      time: now,
      reduced: this.reduced,
      applause,
    });
  }

  /* --------------------------------------------------------- test hooks */

  summary() {
    return {
      sceneId: this.level?.id ?? null,
      index: this.index,
      curtain: this.curtainValue(this.now()),
      showPaths: this.showPaths,
      inputKind: this.inputKind,
      // The size of a floor tile as drawn, in CSS pixels.
      tile: this.renderer.T ?? 0,
      // The tape routes as drawn: how many tiles, how many flubs, and whether the route
      // has left the tape's undisturbed path.
      routes: this.flow ? this.flow.paths().map((path) => ({ stops: path.stops.length, flubs: path.flubs.length, changed: path.solo !== null, end: path.stops.at(-1) })) : [],
      ...(this.flow ? this.flow.summary() : { phase: 'idle' }),
    };
  }

  /**
   * Where each actor on stage is drawn, as rectangles in window coordinates (head to foot,
   * one tile wide). The result card is placed clear of them; the browser test reads them too.
   * @returns {{left: number, top: number, right: number, bottom: number}[]}
   */
  actorRects() {
    const state = this.animator.state;
    if (!state) return [];
    const box = this.canvas.getBoundingClientRect();
    const { gx, gy, T } = this.renderer;
    return state.actors.map((a) => ({
      left: box.left + gx + a.x * T,
      top: box.top + gy + (a.y - 0.35) * T,
      right: box.left + gx + (a.x + 1) * T,
      bottom: box.top + gy + (a.y + 1) * T,
    }));
  }

  solveWith(scripts) {
    this.flow.solveWith(scripts);
    return this.summary();
  }

  skip() {
    this.flow?.skip();
  }
}
