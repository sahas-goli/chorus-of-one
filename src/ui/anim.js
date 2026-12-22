/**
 * Tweening for the stage. The session is the source of truth: the animator only remembers
 * where things are drawn and eases them towards the latest state, so a new action can
 * arrive at any moment and animation never blocks input or undo.
 */
import { isDoorOpen } from '../core/sim.js';

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - (1 - t) ** 3;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/** Progress 0..1 of a tween that started at t0 and lasts dur ms (1 when dur is 0). */
export function progress(now, t0, dur) {
  if (dur <= 0) return 1;
  return clamp((now - t0) / dur);
}

const DELTA = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const BANG_MS = 800;
const NUDGE_MS = 190;

function tweenPos(entity, now) {
  const t = easeOutCubic(progress(now, entity.t0, entity.dur));
  return { x: lerp(entity.x0, entity.x1, t), y: lerp(entity.y0, entity.y1, t), t };
}

export class StageAnimator {
  constructor() {
    this.level = null;
    this.actors = [];
    this.crates = [];
    this.doors = new Map();
    this.state = null;
  }

  /** Jumps straight to a state with nothing in motion. */
  snap(level, state, now = 0) {
    this.level = level;
    this.state = state;
    this.actors = state.actors.map((a, role) => ({
      x0: a.x, y0: a.y, x1: a.x, y1: a.y, t0: now, dur: 0,
      facing: this.actors[role]?.facing ?? 'D',
      nudge: null, bangAt: -Infinity, moved: false,
    }));
    this.crates = state.crates.map((c) => ({ x0: c.x, y0: c.y, x1: c.x, y1: c.y, t0: now, dur: 0 }));
    this.doors = new Map();
    for (const [x, y] of level.doors) {
      const open = isDoorOpen(level, state, x, y) ? 1 : 0;
      this.doors.set(`${x},${y}`, { p0: open, p1: open, t0: now, dur: 0 });
    }
  }

  /**
   * Eases from wherever things are drawn now towards `next`.
   * @param {object} level
   * @param {object} next the state to show
   * @param {object[]} events the beat's events (empty for undo)
   * @param {number} now
   * @param {number} dur tween length in ms; 0 snaps (reduced motion)
   */
  transition(level, next, events, now, dur) {
    const sameShape =
      this.level === level &&
      this.actors.length === next.actors.length &&
      this.crates.length === next.crates.length;
    if (!sameShape) {
      this.snap(level, next, now);
      return;
    }
    this.actors.forEach((entity, role) => {
      const at = tweenPos(entity, now);
      const target = next.actors[role];
      entity.moved = at.x !== target.x || at.y !== target.y;
      Object.assign(entity, { x0: at.x, y0: at.y, x1: target.x, y1: target.y, t0: now, dur });
      entity.nudge = null;
    });
    this.crates.forEach((entity, i) => {
      const at = tweenPos(entity, now);
      const target = next.crates[i];
      Object.assign(entity, { x0: at.x, y0: at.y, x1: target.x, y1: target.y, t0: now, dur });
    });
    for (const event of events) {
      const entity = this.actors[event.role];
      if (!entity || !DELTA[event.action]) continue;
      if (event.type === 'move' || event.type === 'bump' || event.type === 'flub') {
        entity.facing = event.action;
      }
      if (event.type === 'bump' || event.type === 'flub') {
        const [dx, dy] = DELTA[event.action];
        entity.nudge = { dx, dy, t0: now, dur: dur > 0 ? NUDGE_MS : 0, flub: event.type === 'flub' };
        if (event.type === 'flub') entity.bangAt = now;
      }
    }
    for (const [x, y] of level.doors) {
      const door = this.doors.get(`${x},${y}`);
      const p = lerp(door.p0, door.p1, easeInOutCubic(progress(now, door.t0, door.dur)));
      const target = isDoorOpen(level, next, x, y) ? 1 : 0;
      Object.assign(door, { p0: p, p1: target, t0: now, dur: dur > 0 ? Math.max(dur, 200) : 0 });
    }
    this.state = next;
  }

  /** True while anything is still easing. */
  busy(now) {
    return this.actors.some((e) => now < e.t0 + e.dur) || this.crates.some((e) => now < e.t0 + e.dur);
  }

  /**
   * Where to draw everything at time `now`.
   * @returns {{actors: object[], crates: {x:number,y:number}[], doors: Map<string, number>}}
   */
  sample(now) {
    const actors = this.actors.map((entity) => {
      const at = tweenPos(entity, now);
      const moving = entity.moved && at.t < 1 ? at.t : -1;
      let nx = 0;
      let ny = 0;
      let wobble = 0;
      if (entity.nudge && entity.nudge.dur > 0) {
        const nt = progress(now, entity.nudge.t0, entity.nudge.dur);
        if (nt < 1) {
          const reach = Math.sin(nt * Math.PI) * (entity.nudge.flub ? 0.22 : 0.16);
          nx = entity.nudge.dx * reach;
          ny = entity.nudge.dy * reach;
        }
        if (entity.nudge.flub) {
          const wt = progress(now, entity.nudge.t0, 560);
          if (wt < 1) wobble = Math.sin(wt * Math.PI * 4) * (1 - wt) * 0.38;
        }
      }
      const bangT = now - entity.bangAt;
      const bang = bangT >= 0 && bangT < BANG_MS ? bangT / BANG_MS : -1;
      return { x: at.x + nx, y: at.y + ny, facing: entity.facing, moving, wobble, bang };
    });
    const crates = this.crates.map((entity) => {
      const at = tweenPos(entity, now);
      return { x: at.x, y: at.y };
    });
    const doors = new Map();
    for (const [key, door] of this.doors) {
      doors.set(key, lerp(door.p0, door.p1, easeInOutCubic(progress(now, door.t0, door.dur))));
    }
    return { actors, crates, doors };
  }
}
