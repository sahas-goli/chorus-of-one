/**
 * The attract replay on the title screen: the finale's stored solution, looping on a small
 * stage with the full cast. Silent, and a single still when reduced motion is on.
 */
import { replayFrames } from '../core/session.js';
import { StageAnimator, clamp } from './anim.js';
import { StageRenderer } from './render.js';

const OPEN_MS = 700;
const LEAD_MS = 500;
const BEAT_MS = 420;
const BOW_MS = 2200;
const CLOSE_MS = 600;
const DARK_MS = 350;

/**
 * Where the loop is at `elapsed` ms: which beat is shown and how far the curtain is open.
 * @returns {{beat: number, curtain: number, bow: boolean, over: boolean}}
 */
export function attractMoment(elapsed, beats) {
  const playStart = OPEN_MS + LEAD_MS;
  const playEnd = playStart + beats * BEAT_MS;
  const closeStart = playEnd + BOW_MS;
  const beat = clamp(Math.floor((elapsed - playStart) / BEAT_MS) + 1, 0, beats);
  let curtain = 1;
  if (elapsed < OPEN_MS) curtain = clamp(elapsed / OPEN_MS);
  else if (elapsed > closeStart) curtain = 1 - clamp((elapsed - closeStart) / CLOSE_MS);
  return {
    beat: elapsed < playStart ? 0 : beat,
    curtain,
    bow: elapsed >= playEnd && elapsed <= closeStart,
    over: elapsed >= closeStart + CLOSE_MS + DARK_MS,
  };
}

export class Attract {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} level parsed level with a stored solution
   */
  constructor(canvas, level) {
    this.level = level;
    this.replay = replayFrames(level, level.solution);
    this.renderer = new StageRenderer(canvas, { tight: true });
    this.renderer.setLevel(level);
    this.animator = new StageAnimator();
    this.startedAt = null;
    this.beat = -1;
    this.lastDraw = -Infinity;
    this.still = false;
  }

  /** Restarts the loop from a closed curtain (the title screen was just shown). */
  restart() {
    this.startedAt = null;
    this.still = false;
  }

  frame(now, reduced) {
    const { level, replay, renderer, animator } = this;
    const resized = renderer.resize();
    if (reduced) {
      // One still from the middle of the scene; redrawn only when the box changes.
      if (this.still && !resized) return;
      this.still = true;
      this.startedAt = null;
      animator.snap(level, replay.states[Math.ceil(level.beats / 2)], now);
      this.draw(now, 1, true, 0);
      return;
    }
    this.still = false;
    if (!resized && now - this.lastDraw < 30) return;
    if (this.startedAt === null) {
      this.startedAt = now;
      this.beat = 0;
      animator.snap(level, replay.states[0], now);
    }
    const moment = attractMoment(now - this.startedAt, level.beats);
    if (moment.over) {
      this.startedAt = null;
      return;
    }
    if (moment.beat !== this.beat) {
      this.beat = moment.beat;
      animator.transition(level, replay.states[moment.beat], replay.events[moment.beat - 1] ?? [], now, 220);
    }
    this.draw(now, moment.curtain, false, moment.bow ? 0.8 : 0);
  }

  draw(now, curtain, reduced, applause) {
    this.lastDraw = now;
    this.renderer.draw({
      sample: this.animator.sample(now),
      state: this.animator.state,
      liveRole: -1,
      taped: 0,
      mode: 'opening',
      paths: [],
      curtain,
      time: now,
      reduced,
      applause,
    });
  }
}
