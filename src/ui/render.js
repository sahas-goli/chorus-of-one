/**
 * Canvas drawing: the proscenium, the stage floor, set pieces, actors, lights and curtains.
 * Everything is drawn procedurally; there are no image assets.
 */
import { tileAt, isDoor, isPlate } from '../core/level.js';
import { DOOR_STYLES, ROLE_STYLES, roleStyle } from './theme.js';
import { clamp, easeInOutCubic, easeOutBack, lerp } from './anim.js';

const TAU = Math.PI * 2;
const CURTAIN = { deep: '#4a0a13', dark: '#6e121c', mid: '#a81f2b', light: '#d2434c' };
const GOLD = '#e3bd62';
const GOLD_DARK = '#8f6b1f';

/** Backing-store budget: beyond this the canvas costs more to fill than it gains in detail. */
const MAX_PIXELS = 2.5e6;

/**
 * Device pixel ratio to draw at for a canvas of W x H CSS pixels, capped by pixel count.
 * `floor` is the lowest scale allowed: 1 for the stage (never blurrier than the page), less
 * for the soft title backdrop on very large screens.
 */
export function backingScale(W, H, ratio = globalThis.devicePixelRatio || 1, floor = 1) {
  return Math.max(floor, Math.min(3, ratio, Math.sqrt(MAX_PIXELS / (W * H))));
}

/** Deterministic 0..1 noise for board joints and tints. */
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function roundedPoly(ctx, pts, r) {
  const n = pts.length;
  ctx.beginPath();
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i += 1) {
    const next = pts[(i + 1) % n];
    const m = mid(pts[i], next);
    ctx.arcTo(pts[i][0], pts[i][1], m[0], m[1], r);
    ctx.lineTo(m[0], m[1]);
  }
  ctx.closePath();
}

/** Draws a door/plate symbol centred on (cx, cy): circle, triangle or square. */
export function drawSymbol(ctx, symbol, cx, cy, r) {
  ctx.beginPath();
  if (symbol === 'circle') {
    ctx.arc(cx, cy, r, 0, TAU);
  } else if (symbol === 'triangle') {
    ctx.moveTo(cx, cy - r * 1.1);
    ctx.lineTo(cx + r * 1.05, cy + r * 0.8);
    ctx.lineTo(cx - r * 1.05, cy + r * 0.8);
    ctx.closePath();
  } else {
    ctx.rect(cx - r * 0.88, cy - r * 0.88, r * 1.76, r * 1.76);
  }
  ctx.fill();
}

/* ------------------------------------------------------------------ actors */

function bodyPath(ctx, shape, T, w, h, by) {
  const top = by - h;
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(0, by - h / 2, w / 2, h / 2, 0, 0, TAU);
  } else if (shape === 'square') {
    roundRect(ctx, -w * 0.46, top + T * 0.02, w * 0.92, h - T * 0.02, T * 0.09);
  } else if (shape === 'triangle') {
    roundedPoly(ctx, [[0, top - T * 0.08], [w * 0.6, by], [-w * 0.6, by]], T * 0.07);
  } else {
    roundedPoly(ctx, [[0, top - T * 0.06], [w * 0.58, by - h * 0.5], [0, by + T * 0.04], [-w * 0.58, by - h * 0.5]], T * 0.05);
  }
}

function drawHat(ctx, hat, T, hy) {
  const lw = Math.max(1, T * 0.03);
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  if (hat === 'tophat') {
    ctx.fillStyle = '#43365a';
    ctx.strokeStyle = '#17101f';
    ctx.beginPath();
    ctx.rect(-T * 0.125, hy - T * 0.27, T * 0.25, T * 0.24);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d2434c';
    ctx.fillRect(-T * 0.125, hy - T * 0.11, T * 0.25, T * 0.05);
    ctx.fillStyle = '#43365a';
    roundRect(ctx, -T * 0.21, hy - T * 0.055, T * 0.42, T * 0.06, T * 0.03);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-T * 0.1, hy - T * 0.25, T * 0.04, T * 0.13);
  } else if (hat === 'bicorne') {
    ctx.fillStyle = '#26365c';
    ctx.strokeStyle = '#0e1630';
    ctx.beginPath();
    ctx.moveTo(-T * 0.31, hy + T * 0.01);
    ctx.quadraticCurveTo(0, hy - T * 0.4, T * 0.31, hy + T * 0.01);
    ctx.quadraticCurveTo(0, hy - T * 0.1, -T * 0.31, hy + T * 0.01);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(-T * 0.27, hy - T * 0.005);
    ctx.quadraticCurveTo(0, hy - T * 0.11, T * 0.27, hy - T * 0.005);
    ctx.stroke();
    ctx.fillStyle = '#f4ecd8';
    ctx.beginPath();
    ctx.arc(0, hy - T * 0.14, T * 0.04, 0, TAU);
    ctx.fill();
  } else if (hat === 'jester') {
    const prong = (sign, fill) => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#3d0f22';
      ctx.beginPath();
      ctx.moveTo(sign * T * 0.02, hy + T * 0.02);
      ctx.quadraticCurveTo(sign * T * 0.1, hy - T * 0.22, sign * T * 0.31, hy - T * 0.24);
      ctx.quadraticCurveTo(sign * T * 0.22, hy - T * 0.08, sign * T * 0.17, hy + T * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(sign * T * 0.32, hy - T * 0.25, T * 0.045, 0, TAU);
      ctx.fill();
    };
    prong(-1, '#c62f47');
    prong(1, '#f4ecd8');
  } else {
    ctx.fillStyle = '#f2ca4f';
    ctx.strokeStyle = GOLD_DARK;
    ctx.beginPath();
    ctx.moveTo(-T * 0.17, hy + T * 0.01);
    ctx.lineTo(-T * 0.21, hy - T * 0.22);
    ctx.lineTo(-T * 0.09, hy - T * 0.11);
    ctx.lineTo(0, hy - T * 0.27);
    ctx.lineTo(T * 0.09, hy - T * 0.11);
    ctx.lineTo(T * 0.21, hy - T * 0.22);
    ctx.lineTo(T * 0.17, hy + T * 0.01);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d2434c';
    ctx.beginPath();
    ctx.arc(0, hy - T * 0.07, T * 0.035, 0, TAU);
    ctx.fill();
  }
}

const FACE = {
  circle: { eye: 0.64, gap: 0.1, badge: 0.27, hat: 0.03, font: 0.21 },
  square: { eye: 0.68, gap: 0.11, badge: 0.28, hat: 0.03, font: 0.21 },
  triangle: { eye: 0.56, gap: 0.075, badge: 0.2, hat: -0.02, font: 0.2 },
  diamond: { eye: 0.66, gap: 0.085, badge: 0.34, hat: 0.0, font: 0.19 },
};
const LOOK = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

function drawActorOnce(ctx, T, style, facing) {
  const w = T * 0.56;
  const h = T * 0.5;
  const by = -T * 0.04;
  const face = FACE[style.shape];
  if (style.shape !== 'diamond') {
    ctx.fillStyle = '#24161a';
    ctx.beginPath();
    ctx.ellipse(-T * 0.11, by + T * 0.015, T * 0.075, T * 0.04, 0, 0, TAU);
    ctx.ellipse(T * 0.11, by + T * 0.015, T * 0.075, T * 0.04, 0, 0, TAU);
    ctx.fill();
  }
  const fill = ctx.createLinearGradient(0, by - h, 0, by);
  fill.addColorStop(0, style.light);
  fill.addColorStop(0.45, style.colour);
  fill.addColorStop(1, style.dark);
  bodyPath(ctx, style.shape, T, w, h, by);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1, T * 0.035);
  ctx.strokeStyle = '#2b1820';
  ctx.stroke();
  const [lx, ly] = LOOK[facing] ?? LOOK.D;
  const ey = by - h * face.eye + ly * T * 0.02;
  ctx.fillStyle = '#2b1820';
  ctx.beginPath();
  ctx.arc(-T * face.gap + lx * T * 0.035, ey, T * 0.038, 0, TAU);
  ctx.arc(T * face.gap + lx * T * 0.035, ey, T * 0.038, 0, TAU);
  ctx.fill();
  ctx.font = `800 ${Math.max(7, T * face.font)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(style.letter, 0, by - h * face.badge + T * 0.01);
  drawHat(ctx, style.hat, T, by - h + T * face.hat);
}

/**
 * Draws one role's character with its feet at (cx, footY). `T` is the tile size.
 * @param {object} [o] { ghost, facing, time, wobble, hop, squash, reduced }
 */
export function drawActor(ctx, cx, footY, T, role, o = {}) {
  const style = roleStyle(role);
  const { ghost = false, facing = 'D', time = 0, wobble = 0, hop = 0, squash = 0, reduced = false } = o;
  ctx.save();
  ctx.translate(cx, footY - hop);
  if (wobble) ctx.rotate(wobble);
  if (squash) ctx.scale(1 + squash, 1 - squash);
  if (ghost) {
    const base = ctx.globalAlpha;
    const shift = reduced ? T * 0.06 : Math.sin(time / 240 + role * 1.7) * T * 0.07;
    ctx.globalAlpha = base * 0.3;
    ctx.save();
    ctx.translate(shift, 0);
    drawActorOnce(ctx, T, style, facing);
    ctx.restore();
    ctx.globalAlpha = base * 0.8;
    drawActorOnce(ctx, T, style, facing);
  } else {
    drawActorOnce(ctx, T, style, facing);
  }
  ctx.restore();
}

/** A small tape reel: marks a role that is on tape and cannot be re-recorded. */
export function drawTapeBadge(ctx, cx, cy, r, time = 0, reduced = false) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#f4ecd8';
  ctx.strokeStyle = '#23131a';
  ctx.lineWidth = Math.max(1, r * 0.22);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.rotate(reduced ? 0.4 : time / 700);
  ctx.fillStyle = '#23131a';
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * TAU;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.24, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Draws a role portrait into a small square canvas (HUD chips, cards). */
export function drawAvatar(canvas, role, cssSize = 30) {
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(cssSize * dpr);
  canvas.height = Math.round(cssSize * dpr);
  canvas.style.width = `${cssSize}px`;
  canvas.style.height = `${cssSize}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssSize, cssSize);
  drawActor(ctx, cssSize / 2, cssSize * 0.93, cssSize * 1.08, role);
}

/* ---------------------------------------------------------------- curtains */

function foldGradient(ctx, x0, x1, folds) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  for (let i = 0; i < folds; i += 1) {
    const a = i / folds;
    const span = 1 / folds;
    g.addColorStop(a, CURTAIN.deep);
    g.addColorStop(a + span * 0.4, CURTAIN.mid);
    g.addColorStop(a + span * 0.58, CURTAIN.light);
    g.addColorStop(a + span * 0.8, CURTAIN.dark);
    g.addColorStop(Math.min(1, a + span * 0.999), CURTAIN.deep);
  }
  return g;
}

/**
 * Draws the two main curtains. amount 0 = closed, 1 = fully open (gathered at the sides).
 */
export function drawCurtains(ctx, open, amount, time = 0, reduced = false) {
  const half = open.w / 2;
  const gather = clamp(open.w * 0.055, 12, 64);
  const t = easeInOutCubic(clamp(amount));
  const w = lerp(half + 1, gather, t);
  const folds = Math.max(4, Math.round(half / clamp(open.w * 0.06, 22, 60)));
  const sway = reduced ? 0 : Math.sin(time / 900) * 1.2 * (1 - Math.abs(t - 0.5) * 2 > 0 ? 1 : 0.3);
  const hem = clamp(open.h * 0.018, 3, 7);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? open.x : open.x + open.w - w;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, open.y, w, open.h);
    ctx.clip();
    ctx.fillStyle = foldGradient(ctx, x0 + sway, x0 + w + sway, folds);
    ctx.fillRect(x0, open.y, w, open.h);
    const shade = ctx.createLinearGradient(0, open.y, 0, open.y + open.h);
    shade.addColorStop(0, 'rgba(10,0,4,0.55)');
    shade.addColorStop(0.25, 'rgba(10,0,4,0.08)');
    shade.addColorStop(0.8, 'rgba(10,0,4,0.05)');
    shade.addColorStop(1, 'rgba(10,0,4,0.4)');
    ctx.fillStyle = shade;
    ctx.fillRect(x0, open.y, w, open.h);
    ctx.fillStyle = GOLD_DARK;
    ctx.fillRect(x0, open.y + open.h - hem * 2.2, w, hem * 0.8);
    ctx.fillStyle = GOLD;
    ctx.fillRect(x0, open.y + open.h - hem * 2.2, w, hem * 0.35);
    ctx.restore();
    if (w < half) {
      const edge = side < 0 ? x0 + w : x0;
      const cast = ctx.createLinearGradient(edge, 0, edge + side * -18, 0);
      cast.addColorStop(0, 'rgba(0,0,0,0.45)');
      cast.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cast;
      ctx.fillRect(side < 0 ? edge : edge - 18, open.y, 18, open.h);
    }
  }
  if (w >= half - 2) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(open.x + half - 1, open.y, 2, open.h);
  }
}

function drawValance(ctx, open, depth) {
  const band = depth * 0.5;
  const count = Math.max(3, Math.round(open.w / (depth * 2.6)));
  const sw = open.w / count;
  ctx.save();
  ctx.beginPath();
  ctx.rect(open.x, open.y, open.w, depth * 1.3);
  ctx.clip();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = depth * 0.35;
  ctx.shadowOffsetY = depth * 0.12;
  ctx.fillStyle = foldGradient(ctx, open.x, open.x + open.w, count * 3);
  ctx.beginPath();
  ctx.moveTo(open.x, open.y);
  ctx.lineTo(open.x, open.y + band);
  for (let i = 0; i < count; i += 1) {
    const x = open.x + i * sw;
    ctx.quadraticCurveTo(x + sw / 2, open.y + depth * 1.45, x + sw, open.y + band);
  }
  ctx.lineTo(open.x + open.w, open.y);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const shade = ctx.createLinearGradient(0, open.y, 0, open.y + depth);
  shade.addColorStop(0, 'rgba(10,0,4,0.5)');
  shade.addColorStop(1, 'rgba(10,0,4,0)');
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(1.5, depth * 0.07);
  ctx.beginPath();
  ctx.moveTo(open.x, open.y + band);
  for (let i = 0; i < count; i += 1) {
    const x = open.x + i * sw;
    ctx.quadraticCurveTo(x + sw / 2, open.y + depth * 1.45, x + sw, open.y + band);
  }
  ctx.stroke();
  ctx.fillStyle = GOLD;
  for (let i = 1; i < count; i += 1) {
    ctx.beginPath();
    ctx.arc(open.x + i * sw, open.y + band + depth * 0.1, Math.max(2, depth * 0.09), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------- proscenium */

function frameMetrics(W, H, tight = false) {
  // `tight` is the toy theatre on the title screen: less frame, more stage.
  const f = tight ? clamp(Math.min(W, H) * 0.018, 4, 10) : clamp(Math.min(W, H) * 0.034, 7, 24);
  const apron = tight ? clamp(H * 0.05, 10, 22) : clamp(H * 0.085, 18, 46);
  const open = { x: f, y: f, w: W - f * 2, h: H - f - apron };
  const valance = tight ? clamp(open.h * 0.06, 8, 26) : clamp(open.h * 0.095, 14, 50);
  return { f, apron, open, valance };
}

function drawFrame(ctx, W, H, m) {
  const { open, apron, f } = m;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.rect(open.x, open.y, open.w, open.h);
  ctx.clip('evenodd');
  const wood = ctx.createLinearGradient(0, 0, 0, H);
  wood.addColorStop(0, '#3a2318');
  wood.addColorStop(1, '#1d110d');
  ctx.fillStyle = wood;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // Gold mouldings round the opening.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(1.5, f * 0.16);
  ctx.strokeRect(open.x - ctx.lineWidth / 2, open.y - ctx.lineWidth / 2, open.w + ctx.lineWidth, open.h + ctx.lineWidth);
  ctx.strokeStyle = 'rgba(227,189,98,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(f * 0.35, f * 0.35, W - f * 0.7, H - apron * 0.0 - f * 0.35 - (apron - f * 0.2));
  // Stage front (apron) with footlights.
  const ay = open.y + open.h;
  const front = ctx.createLinearGradient(0, ay, 0, H);
  front.addColorStop(0, '#5a3a22');
  front.addColorStop(0.18, '#3b2416');
  front.addColorStop(1, '#170d0a');
  ctx.fillStyle = front;
  ctx.fillRect(0, ay, W, H - ay);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, ay, W, Math.max(1.5, apron * 0.06));
}

function drawFootlights(ctx, W, H, m, glow) {
  const { open, apron } = m;
  const ay = open.y + open.h;
  const count = Math.max(5, Math.round(open.w / 64));
  const r = clamp(apron * 0.2, 3.5, 8);
  for (let i = 0; i < count; i += 1) {
    const x = open.x + ((i + 0.5) / count) * open.w;
    const y = ay + apron * 0.3;
    ctx.fillStyle = '#20120c';
    ctx.beginPath();
    ctx.arc(x, y + r * 0.25, r * 1.25, 0, Math.PI);
    ctx.fill();
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
    g.addColorStop(0, `rgba(255,236,190,${0.95 * glow})`);
    g.addColorStop(0.3, `rgba(255,196,110,${0.5 * glow})`);
    g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 0, TAU);
    ctx.fill();
  }
}

function drawAudience(ctx, W, H, m, time, applause, reduced) {
  const r = clamp(m.apron * 0.36, 7, 17);
  const count = Math.ceil(W / (r * 2.5)) + 1;
  ctx.fillStyle = '#0b0609';
  for (let i = 0; i < count; i += 1) {
    const jitter = hash(i, 7);
    const x = i * r * 2.5 + (jitter - 0.5) * r * 0.8;
    const bob = reduced ? 0 : applause * Math.abs(Math.sin(time / 110 + jitter * 9)) * r * 0.5;
    const y = H + r * (0.25 + jitter * 0.35) - bob;
    ctx.beginPath();
    ctx.arc(x, y - r * 0.5, r * (0.8 + jitter * 0.25), 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y + r * 1.1, r * 1.5, r, 0, 0, TAU);
    ctx.fill();
  }
}

/* ------------------------------------------------------------- stage view */

const isWall = (level, x, y) => tileAt(level, x, y) === '#';

function wallIsVisible(level, x, y) {
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if ((dx || dy) && !isWall(level, x + dx, y + dy)) return true;
    }
  }
  return false;
}

function drawBoards(ctx, px, py, T, gx, gy, tint) {
  const rows = 3;
  const ph = T / rows;
  for (let k = 0; k < rows; k += 1) {
    const plank = gy * rows + k;
    const n = hash(Math.floor((gx + (plank % 2) * 0.5) / 2), plank);
    const lightness = 40 + n * 9 + tint;
    ctx.fillStyle = `hsl(${27 + n * 6}, ${44 + n * 8}%, ${lightness}%)`;
    ctx.fillRect(px, py + k * ph, T, ph + 0.5);
    ctx.fillStyle = 'rgba(40,18,6,0.42)';
    ctx.fillRect(px, py + (k + 1) * ph - 1, T, 1);
    ctx.fillStyle = 'rgba(255,230,190,0.10)';
    ctx.fillRect(px, py + k * ph, T, 1);
    if (hash(gx, plank) > 0.62) {
      const jx = px + Math.floor(hash(plank, gx) * (T - 4)) + 2;
      ctx.fillStyle = 'rgba(40,18,6,0.5)';
      ctx.fillRect(jx, py + k * ph, 1, ph);
    }
  }
}

/** The largest tile the play stage draws, in CSS pixels. */
export const MAX_TILE = 120;
/** How much of an all-wall edge row or column may be hidden: sideways behind the curtains, and above and below. */
const TUCK_X = 0.6;
const TUCK_Y = 0.35;

/**
 * The tile size that fits a level into a box, letting all-wall edges tuck out of the box.
 * @param {object} level parsed level
 * @param {number} availW box width
 * @param {number} availH box height
 * @param {number} [tuck] 1 to tuck all-wall edges, 0 to keep the whole map inside the box
 * @returns {{T: number, w: number, h: number, left: number, top: number}} T: tile size; w and
 *   h: tiles that must stay inside the box; left and top: tiles hidden on those sides
 */
export function fitTiles(level, availW, availH, tuck = 1) {
  const wall = (cells) => cells.every((tile) => tile === '#');
  const rows = level.tiles;
  const top = wall(rows[0]) ? TUCK_Y * tuck : 0;
  const bottom = wall(rows[rows.length - 1]) ? TUCK_Y * tuck : 0;
  const left = wall(rows.map((row) => row[0])) ? TUCK_X * tuck : 0;
  const right = wall(rows.map((row) => row[row.length - 1])) ? TUCK_X * tuck : 0;
  const w = level.width - left - right;
  const h = level.height - top - bottom;
  const T = Math.max(12, Math.floor(Math.min(availW / w, availH / h, MAX_TILE)));
  return { T, w, h, left, top };
}

/**
 * The play-screen stage. Call `resize()` when the canvas box changes, `setLevel()` when the
 * scene changes, and `draw(view)` every frame.
 */
export class StageRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{tight?: boolean}} [options] tight: thin frame and margins (the title's toy stage)
   */
  constructor(canvas, { tight = false } = {}) {
    this.tight = tight;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.level = null;
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.floorLayer = null;
    this.frameLayer = null;
    this.confetti = [];
    this.light = null;
  }

  setLevel(level) {
    this.level = level;
    this.light = null;
    this.rebuild();
  }

  /** Re-reads the canvas box. Returns true when the size changed. */
  resize() {
    const W = Math.max(50, Math.round(this.canvas.clientWidth));
    const H = Math.max(50, Math.round(this.canvas.clientHeight));
    const dpr = backingScale(W, H);
    if (W === this.W && H === this.H && dpr === this.dpr) return false;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.rebuild();
    return true;
  }

  rebuild() {
    if (!this.W) return;
    const { W, H, dpr } = this;
    const m = frameMetrics(W, H, this.tight);
    this.m = m;
    const makeLayer = () => {
      const layer = document.createElement('canvas');
      layer.width = this.canvas.width;
      layer.height = this.canvas.height;
      const ctx = layer.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return [layer, ctx];
    };
    const [frame, fctx] = makeLayer();
    drawFrame(fctx, W, H, m);
    this.frameLayer = frame;

    const [floor, ctx] = makeLayer();
    this.floorLayer = floor;
    const { open } = m;
    // Bare boards of the dark stage, upstage wall fading to black.
    const back = ctx.createLinearGradient(0, open.y, 0, open.y + open.h);
    back.addColorStop(0, '#120a10');
    back.addColorStop(1, '#22141a');
    ctx.fillStyle = back;
    ctx.fillRect(open.x, open.y, open.w, open.h);
    const level = this.level;
    if (!level) return;
    const side = this.tight ? clamp(open.w * 0.045, 8, 30) : clamp(open.w * 0.06, 14, 70);
    const pad = this.tight ? 3 : clamp(open.h * 0.03, 5, 16);
    const availW = open.w - side * 2;
    const availH = open.h - m.valance * 0.9 - pad * 2;
    // The outer ring of a map is nearly always bare wall. Where a whole edge is, part of it
    // may tuck behind the curtains, the valance or the footlights, so that the tiles the
    // actors use are drawn larger (QA finding R03). An edge with an entrance in it stays
    // fully in view.
    const fit = fitTiles(level, availW, availH, this.tight ? 0 : 1);
    const T = fit.T;
    this.T = T;
    this.gx = Math.round(open.x + side + (availW - T * fit.w) / 2 - T * fit.left);
    this.gy = Math.round(open.y + m.valance * 0.9 + pad + (availH - T * fit.h) / 2 - T * fit.top);
    this.lift = Math.round(T * 0.2);
    // Dim plank lines across the whole stage so the set sits on a real floor.
    ctx.save();
    ctx.beginPath();
    ctx.rect(open.x, open.y, open.w, open.h);
    ctx.clip();
    const ph = T / 3;
    for (let y = this.gy % ph; y < open.y + open.h; y += ph) {
      ctx.fillStyle = 'rgba(255,220,180,0.035)';
      ctx.fillRect(open.x, y, open.w, 1);
    }
    for (let y = 0; y < level.height; y += 1) {
      for (let x = 0; x < level.width; x += 1) {
        const tile = level.tiles[y][x];
        if (tile === '#') continue;
        const px = this.gx + x * T;
        const py = this.gy + y * T;
        drawBoards(ctx, px, py, T, x, y, 0);
        if (isWall(level, x, y - 1)) {
          const g = ctx.createLinearGradient(0, py, 0, py + T * 0.42);
          g.addColorStop(0, 'rgba(15,5,5,0.5)');
          g.addColorStop(1, 'rgba(15,5,5,0)');
          ctx.fillStyle = g;
          ctx.fillRect(px, py, T, T * 0.42);
        }
        if (isWall(level, x - 1, y)) {
          const g = ctx.createLinearGradient(px, 0, px + T * 0.22, 0);
          g.addColorStop(0, 'rgba(15,5,5,0.32)');
          g.addColorStop(1, 'rgba(15,5,5,0)');
          ctx.fillStyle = g;
          ctx.fillRect(px, py, T * 0.22, T);
        }
      }
    }
    ctx.restore();
  }

  tileRect(x, y) {
    return { x: this.gx + x * this.T, y: this.gy + y * this.T };
  }

  /** Starts a burst of confetti for the curtain call. */
  burst(now) {
    const { open } = this.m;
    const colours = [GOLD, '#f4ecd8', ...ROLE_STYLES.map((r) => r.colour), '#d2434c'];
    this.confetti = Array.from({ length: 90 }, (_, i) => ({
      x: open.x + hash(i, 1) * open.w,
      vx: (hash(i, 2) - 0.5) * 60,
      vy: 70 + hash(i, 3) * 120,
      delay: hash(i, 4) * 900,
      spin: 2 + hash(i, 5) * 6,
      size: 3 + hash(i, 6) * 4,
      colour: colours[i % colours.length],
      t0: now,
    }));
  }

  clearConfetti() {
    this.confetti = [];
  }

  drawWall(ctx, x, y) {
    const { T, lift, level } = this;
    const { x: px, y: py } = this.tileRect(x, y);
    const n = hash(x, y);
    const front = !isWall(level, x, y + 1);
    const topH = front ? T - lift : T;
    const top = ctx.createLinearGradient(0, py, 0, py + topH);
    top.addColorStop(0, `hsl(226, 24%, ${25 + n * 3}%)`);
    top.addColorStop(1, `hsl(228, 26%, ${20 + n * 3}%)`);
    ctx.fillStyle = top;
    ctx.fillRect(px, py, T, topH);
    // Flats are framed canvas: a faint inner frame, pale edges where they face the floor.
    ctx.strokeStyle = 'rgba(190,205,240,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + T * 0.16 + 0.5, py + T * 0.16 + 0.5, T * 0.68 - 1, topH - T * 0.32 - 1);
    ctx.fillStyle = 'rgba(205,218,255,0.2)';
    if (!isWall(level, x, y - 1)) ctx.fillRect(px, py, T, 1.5);
    if (!isWall(level, x - 1, y)) ctx.fillRect(px, py, 1.5, topH);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    if (!isWall(level, x + 1, y)) ctx.fillRect(px + T - 1.5, py, 1.5, topH);
    if (front) {
      const face = ctx.createLinearGradient(0, py + topH, 0, py + T);
      face.addColorStop(0, '#161b2b');
      face.addColorStop(1, '#0e1220');
      ctx.fillStyle = face;
      ctx.fillRect(px, py + topH, T, lift);
      ctx.fillStyle = '#8a6238';
      ctx.fillRect(px, py + topH - 1, T, Math.max(2, T * 0.05));
    }
  }

  drawThreshold(ctx, x, y, colour) {
    const { T } = this;
    const { x: px, y: py } = this.tileRect(x, y);
    const style = DOOR_STYLES[colour];
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = style.colour;
    ctx.lineWidth = Math.max(2, T * 0.07);
    ctx.setLineDash([T * 0.16, T * 0.1]);
    ctx.strokeRect(px + T * 0.1, py + T * 0.1, T * 0.8, T * 0.8);
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = style.light;
    drawSymbol(ctx, style.symbol, px + T / 2, py + T / 2, T * 0.13);
    ctx.restore();
  }

  /**
   * A door is an upright set piece: a timber frame with a lintel that stands taller than
   * the tile, and a painted leaf that slides aside into the frame when its plate is held.
   */
  drawDoor(ctx, x, y, colour, openness) {
    const { T } = this;
    const { x: px, y: py } = this.tileRect(x, y);
    const style = DOOR_STYLES[colour];
    // The frame stands only a little taller than its tile, so it never hides the letter
    // of an actor waiting on the tile above.
    const rise = T * 0.13;
    const post = Math.max(2.5, T * 0.1);
    const lintel = Math.max(3, T * 0.11);
    const top = py - rise;
    const bottom = py + T - T * 0.03;
    // Shadow the door throws on the boards in front of it.
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(px - 1, bottom, T + 2, Math.max(2, T * 0.07));
    // The leaf, clipped to the opening so it disappears into the frame as it slides.
    const lx = px + post;
    const ly = top + lintel;
    const lw = T - post * 2;
    const lh = bottom - ly;
    if (openness < 0.995) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(lx, ly, lw, lh);
      ctx.clip();
      ctx.translate(-openness * (lw + 1), 0);
      const face = ctx.createLinearGradient(0, ly, 0, ly + lh);
      face.addColorStop(0, style.light);
      face.addColorStop(0.18, style.colour);
      face.addColorStop(1, style.dark);
      ctx.fillStyle = face;
      ctx.fillRect(lx, ly, lw, lh);
      ctx.strokeStyle = style.dark;
      ctx.lineWidth = Math.max(1, T * 0.035);
      ctx.strokeRect(lx + lw * 0.12, ly + lh * 0.07, lw * 0.76, lh * 0.5);
      ctx.strokeRect(lx + lw * 0.12, ly + lh * 0.64, lw * 0.76, lh * 0.28);
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = style.dark;
      const r = Math.min(lw * 0.3, lh * 0.2);
      ctx.beginPath();
      ctx.arc(lx + lw / 2, ly + lh * 0.32, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = style.dark;
      drawSymbol(ctx, style.symbol, lx + lw / 2, ly + lh * 0.32, r * 0.58);
      ctx.fillStyle = '#20140c';
      ctx.fillRect(lx, ly + lh * 0.14, Math.max(1.5, T * 0.05), lh * 0.1);
      ctx.fillRect(lx, ly + lh * 0.74, Math.max(1.5, T * 0.05), lh * 0.1);
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(lx + lw * 0.88, ly + lh * 0.6, Math.max(1.5, T * 0.04), 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    // Frame: two posts and a lintel carrying the colour and symbol, also when open.
    const timber = ctx.createLinearGradient(px, 0, px + T, 0);
    timber.addColorStop(0, '#6b4726');
    timber.addColorStop(0.5, '#8a6238');
    timber.addColorStop(1, '#4d3119');
    ctx.fillStyle = timber;
    ctx.fillRect(px, top, post, bottom - top);
    ctx.fillRect(px + T - post, top, post, bottom - top);
    ctx.fillRect(px - T * 0.03, top, T * 1.06, lintel);
    ctx.fillStyle = style.colour;
    ctx.fillRect(px + post, top + lintel * 0.25, T - post * 2, lintel * 0.5);
    ctx.strokeStyle = '#24160b';
    ctx.lineWidth = 1;
    ctx.strokeRect(px - T * 0.03 + 0.5, top + 0.5, T * 1.06 - 1, lintel - 1);
  }

  /** A plate is flat: a round disc let into the boards, ringed in its door's colour. */
  drawPlate(ctx, x, y, colour, pressed) {
    const { T } = this;
    const { x: px, y: py } = this.tileRect(x, y);
    const style = DOOR_STYLES[colour];
    const cx = px + T / 2;
    const cy = py + T / 2;
    ctx.fillStyle = '#231a1c';
    ctx.beginPath();
    ctx.arc(cx, cy, T * 0.4, 0, TAU);
    ctx.fill();
    if (pressed) {
      ctx.save();
      ctx.strokeStyle = style.light;
      ctx.lineWidth = Math.max(1.5, T * 0.05);
      ctx.shadowColor = style.light;
      ctx.shadowBlur = T * 0.3;
      ctx.beginPath();
      ctx.arc(cx, cy, T * 0.4, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = pressed ? style.light : style.colour;
    ctx.lineWidth = Math.max(2, T * 0.09);
    ctx.beginPath();
    ctx.arc(cx, cy, T * 0.3, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = pressed ? style.dark : '#3a2c2e';
    ctx.beginPath();
    ctx.arc(cx, cy, T * 0.235, 0, TAU);
    ctx.fill();
    ctx.fillStyle = pressed ? style.light : style.colour;
    drawSymbol(ctx, style.symbol, cx, cy, T * 0.12);
  }

  /**
   * Where each tape goes as the takes stand now: a dashed line in the role's colour through
   * the tiles it visits (drawn on the floor, under everything that stands on it). When that
   * differs from the tape's undisturbed route, the old route stays as a faint dotted line.
   */
  drawPaths(ctx, paths) {
    const { T } = this;
    const count = paths.length;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const { role, stops, solo = null } of paths) {
      const style = roleStyle(role);
      const shift = (role - (count - 1) / 2) * T * 0.14;
      const at = (stop) => [this.gx + (stop.x + 0.5) * T + shift, this.gy + (stop.y + 0.5) * T + shift];
      const line = (points) => {
        ctx.beginPath();
        points.forEach((stop, i) => {
          const [sx, sy] = at(stop);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
      };
      if (solo && solo.length > 1) {
        // The route the tape took before anyone got in its way.
        const r = Math.max(4.5, T * 0.13);
        ctx.strokeStyle = style.colour;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = Math.max(1, T * 0.04);
        ctx.setLineDash([T * 0.05, T * 0.12]);
        line(solo);
        ctx.setLineDash([]);
        ctx.fillStyle = style.colour;
        for (const stop of solo.slice(1)) {
          if (stops.some((s) => s.x === stop.x && s.y === stop.y)) continue;
          const [sx, sy] = at(stop);
          ctx.beginPath();
          ctx.arc(sx, sy, r * 0.42, 0, TAU);
          ctx.fill();
        }
      }
      if (stops.length < 2) continue;
      ctx.strokeStyle = style.colour;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = Math.max(1.5, T * 0.06);
      ctx.setLineDash([T * 0.14, T * 0.1]);
      line(stops);
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /**
   * The beat each tape arrives on each tile, as a small numbered chip in the tile's top-left
   * corner: clear of the mark's cross, and drawn above the actors so one is never hidden
   * under somebody's entrance. A tile the tape is blocked on gets a "!" in its top-right
   * corner.
   */
  drawPathStops(ctx, paths) {
    const { T } = this;
    // Never under 12 px across, so the beat numbers can be read on a phone (W05).
    const r = Math.max(6, T * 0.13);
    ctx.save();
    ctx.font = `800 ${Math.max(8, r * 1.35)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = 0.95;
    const taken = new Map();
    const banged = new Map();
    for (const { role, stops, flubs = [] } of paths) {
      const style = roleStyle(role);
      stops.forEach((stop, i) => {
        if (i === 0) return;
        const key = `${stop.x},${stop.y}`;
        const slot = taken.get(key) ?? 0;
        taken.set(key, slot + 1);
        const sx = this.gx + stop.x * T + r + 1.5 + slot * (r * 2 + 1);
        const sy = this.gy + stop.y * T + r + 1.5;
        ctx.fillStyle = '#1c1116';
        ctx.strokeStyle = style.colour;
        ctx.lineWidth = Math.max(1, T * 0.03);
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = style.light;
        ctx.fillText(String(stop.beat), sx, sy + r * 0.08);
      });
      // One "!" per tape and tile, however many beats the tape loses there.
      const seen = new Set();
      for (const flub of flubs) {
        const key = `${flub.x},${flub.y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const slot = banged.get(key) ?? 0;
        banged.set(key, slot + 1);
        const fx = this.gx + (flub.x + 1) * T - r - 1.5 - slot * (r * 2 + 1);
        const fy = this.gy + flub.y * T + r + 1.5;
        ctx.fillStyle = '#fffaf0';
        ctx.strokeStyle = style.colour;
        ctx.lineWidth = Math.max(1, T * 0.035);
        ctx.beginPath();
        ctx.arc(fx, fy, r * 0.9, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#c62f47';
        ctx.fillText('!', fx, fy + r * 0.08);
      }
    }
    ctx.restore();
  }

  drawMark(ctx, x, y, lit, time, reduced) {
    const { T } = this;
    const { x: px, y: py } = this.tileRect(x, y);
    const cx = px + T / 2;
    const cy = py + T / 2;
    ctx.save();
    ctx.translate(cx, cy);
    if (lit) {
      const pulse = reduced ? 0.8 : 0.7 + Math.sin(time / 300) * 0.15;
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, T * 0.62);
      glow.addColorStop(0, `rgba(255,226,130,${0.55 * pulse})`);
      glow.addColorStop(1, 'rgba(255,226,130,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-T / 2, -T / 2, T, T);
    }
    ctx.rotate(Math.PI / 4 + (hash(x, y) - 0.5) * 0.12);
    const len = T * 0.66;
    const wd = Math.max(3, T * 0.13);
    ctx.fillStyle = 'rgba(30,12,6,0.35)';
    ctx.fillRect(-len / 2 + 1, -wd / 2 + 1.5, len, wd);
    ctx.fillRect(-wd / 2 + 1, -len / 2 + 1.5, wd, len);
    ctx.fillStyle = lit ? '#ffe27a' : '#efe8d6';
    if (lit) {
      ctx.shadowColor = '#ffd24a';
      ctx.shadowBlur = T * 0.3;
    }
    ctx.fillRect(-len / 2, -wd / 2, len, wd);
    ctx.fillRect(-wd / 2, -len / 2, wd, len);
    ctx.restore();
  }

  drawWingMarker(ctx, x, y, role) {
    const { T } = this;
    const { x: px, y: py } = this.tileRect(x, y);
    const style = roleStyle(role);
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = style.colour;
    ctx.lineWidth = Math.max(1.5, T * 0.05);
    ctx.setLineDash([T * 0.1, T * 0.08]);
    ctx.beginPath();
    ctx.arc(px + T / 2, py + T / 2, T * 0.3, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = style.colour;
    ctx.font = `800 ${Math.max(9, T * 0.3)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.letter, px + T / 2, py + T / 2 + T * 0.02);
    ctx.restore();
  }

  drawCrate(ctx, cx, cy) {
    const { T } = this;
    const px = this.gx + cx * T;
    const py = this.gy + cy * T;
    const inset = T * 0.1;
    const up = T * 0.2;
    const w = T - inset * 2;
    const x = px + inset;
    const yTop = py + inset - up + T * 0.06;
    const h = T - inset * 2 - T * 0.06;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(px + T / 2, py + T * 0.92, T * 0.44, T * 0.1, 0, 0, TAU);
    ctx.fill();
    roundRect(ctx, x, yTop + up, w, h, T * 0.06);
    ctx.fillStyle = '#4d2f16';
    ctx.fill();
    roundRect(ctx, x, yTop, w, h, T * 0.06);
    const g = ctx.createLinearGradient(0, yTop, 0, yTop + h);
    g.addColorStop(0, '#b67a3c');
    g.addColorStop(1, '#8b5626');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#3a210e';
    ctx.lineWidth = Math.max(1, T * 0.035);
    ctx.stroke();
    ctx.fillStyle = '#5b3517';
    ctx.fillRect(x + w * 0.2, yTop, w * 0.12, h + up);
    ctx.fillRect(x + w * 0.68, yTop, w * 0.12, h + up);
    ctx.fillStyle = GOLD;
    const stud = Math.max(1.5, T * 0.04);
    for (const [sx, sy] of [[0.09, 0.12], [0.91, 0.12], [0.09, 0.88], [0.91, 0.88]]) {
      ctx.beginPath();
      ctx.arc(x + w * sx, yTop + h * sy, stud, 0, TAU);
      ctx.fill();
    }
    roundRect(ctx, x + w * 0.4, yTop + h * 0.4, w * 0.2, h * 0.2, 2);
    ctx.fill();
  }

  /**
   * @param {object} view
   * @param {object} view.sample output of StageAnimator.sample()
   * @param {object} view.state the state being shown (for plates and marks)
   * @param {number} view.liveRole 0-based live role; -1 when every role is solid (opening night)
   * @param {'play'|'opening'} view.mode
   * @param {number} view.curtain 0 closed .. 1 open
   * @param {number} view.time ms
   * @param {boolean} view.reduced reduced motion
   * @param {number} [view.applause] 0..1
   */
  draw(view) {
    const { ctx, W, H, dpr, level, m } = this;
    if (!W || !level || !m) return;
    const { sample, state, liveRole, mode, time, reduced } = view;
    const { T } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.floorLayer, 0, 0, W, H);
    const { open } = m;
    ctx.save();
    ctx.beginPath();
    ctx.rect(open.x, open.y, open.w, open.h);
    ctx.clip();

    const occupied = new Set();
    state.actors.forEach((a) => occupied.add(`${a.x},${a.y}`));
    const pressed = new Set(occupied);
    state.crates.forEach((c) => pressed.add(`${c.x},${c.y}`));

    // Flat floor decorations.
    for (const [x, y, colour] of level.doors) this.drawThreshold(ctx, x, y, colour);
    for (const [x, y, colour] of level.plates) this.drawPlate(ctx, x, y, colour, pressed.has(`${x},${y}`));
    for (const [x, y] of level.marks) this.drawMark(ctx, x, y, occupied.has(`${x},${y}`), time, reduced);
    if (view.paths?.length) this.drawPaths(ctx, view.paths);
    if (mode === 'play') {
      // Roles that are not on stage yet. (While an earlier role is being re-recorded the
      // later ones are on stage, so this is not simply every role after the live one.)
      for (let role = Math.max(liveRole + 1, state.actors.length); role < level.roles; role += 1) {
        const [x, y] = level.entrances[role];
        this.drawWingMarker(ctx, x, y, role);
      }
    }

    // Upright things, back to front.
    const rowOf = (y) => Math.ceil(y - 0.02);
    const things = [];
    sample.crates.forEach((c) => things.push({ kind: 'crate', row: rowOf(c.y), y: c.y, c }));
    sample.actors.forEach((a, role) => things.push({ kind: 'actor', row: rowOf(a.y), y: a.y + 0.01, a, role }));
    things.sort((p, q) => p.y - q.y);
    let liveSpot = null;
    for (let y = 0; y < level.height; y += 1) {
      for (let x = 0; x < level.width; x += 1) {
        const tile = level.tiles[y][x];
        if (tile === '#') {
          if (wallIsVisible(level, x, y)) this.drawWall(ctx, x, y);
        } else if (isDoor(tile)) {
          this.drawDoor(ctx, x, y, tile.toLowerCase(), sample.doors.get(`${x},${y}`) ?? 0);
        }
      }
      for (const thing of things) {
        if (thing.row !== y) continue;
        if (thing.kind === 'crate') {
          this.drawCrate(ctx, thing.c.x, thing.c.y);
          continue;
        }
        const { a, role } = thing;
        const cx = this.gx + (a.x + 0.5) * T;
        const foot = this.gy + (a.y + 0.9) * T;
        const A = T * 1.2;
        const live = role === liveRole;
        const ghost = mode !== 'opening' && !live;
        const stepT = a.moving >= 0 && !reduced ? a.moving : -1;
        const hop = stepT >= 0 ? Math.sin(stepT * Math.PI) * T * 0.1 : 0;
        const squash = stepT >= 0 ? Math.sin(stepT * Math.PI * 2) * 0.05 : 0;
        ctx.fillStyle = `rgba(0,0,0,${ghost ? 0.2 : 0.38})`;
        ctx.beginPath();
        ctx.ellipse(cx, foot + T * 0.02, T * 0.32, T * 0.1, 0, 0, TAU);
        ctx.fill();
        if (ghost) {
          ctx.save();
          ctx.strokeStyle = roleStyle(role).light;
          ctx.globalAlpha = 0.6;
          ctx.lineWidth = Math.max(1, T * 0.035);
          ctx.setLineDash([T * 0.09, T * 0.08]);
          ctx.lineDashOffset = reduced ? 0 : -time / 45;
          ctx.beginPath();
          ctx.ellipse(cx, foot + T * 0.01, T * 0.4, T * 0.15, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
        } else if (live) {
          ctx.save();
          ctx.strokeStyle = '#fff3c4';
          ctx.globalAlpha = reduced ? 0.8 : 0.65 + Math.sin(time / 260) * 0.2;
          ctx.lineWidth = Math.max(1.5, T * 0.045);
          ctx.beginPath();
          ctx.ellipse(cx, foot + T * 0.01, T * 0.4, T * 0.15, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
          liveSpot = { x: cx, y: foot - T * 0.35 };
        }
        drawActor(ctx, cx, foot, A, role, { ghost, facing: a.facing, time, wobble: reduced ? 0 : a.wobble, hop, squash, reduced });
        if (mode !== 'opening' && role < (view.taped ?? 0)) drawTapeBadge(ctx, cx + T * 0.34, foot - T * 0.12 - hop, Math.max(5.5, T * 0.17), time, reduced);
      }
    }

    if (view.paths?.length) this.drawPathStops(ctx, view.paths);
    this.drawLights(ctx, view, liveSpot);

    // Flub pops sit above the lighting so they always read.
    sample.actors.forEach((a) => {
      if (a.bang < 0) return;
      const cx = this.gx + (a.x + 0.5) * T;
      const top = this.gy + (a.y + 0.9) * T - T * 1.12;
      const grow = reduced ? 1 : easeOutBack(clamp(a.bang / 0.22));
      const fade = clamp((1 - a.bang) / 0.25);
      const r = Math.max(8, T * 0.24) * grow;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(cx + T * 0.3, top + (reduced ? 0 : -a.bang * T * 0.15));
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = '#c62f47';
      ctx.lineWidth = Math.max(1.5, T * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.75);
      ctx.lineTo(-r * 1.0, r * 1.35);
      ctx.lineTo(-r * 0.05, r * 0.98);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c62f47';
      ctx.font = `900 ${r * 1.5}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, r * 0.08);
      ctx.restore();
    });

    drawCurtains(ctx, open, view.curtain, time, reduced);
    drawValance(ctx, open, m.valance);
    this.drawConfetti(ctx, time, reduced);
    ctx.restore();

    ctx.drawImage(this.frameLayer, 0, 0, W, H);
    drawFootlights(ctx, W, H, m, mode === 'opening' ? 1 : 0.8);
    drawAudience(ctx, W, H, m, time, view.applause ?? 0, reduced);
  }

  drawLights(ctx, view, liveSpot) {
    const { open } = this.m;
    const { T } = this;
    const { mode, time, reduced } = view;
    // Footlight wash on the downstage boards.
    const wash = ctx.createLinearGradient(0, open.y + open.h, 0, open.y + open.h * 0.6);
    wash.addColorStop(0, 'rgba(255,190,110,0.16)');
    wash.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = wash;
    ctx.fillRect(open.x, open.y, open.w, open.h);
    ctx.restore();
    if (mode === 'opening' || !liveSpot) {
      const cx = open.x + open.w / 2;
      const cy = open.y + open.h * 0.55;
      const vignette = ctx.createRadialGradient(cx, cy, open.h * 0.35, cx, cy, Math.max(open.w, open.h) * 0.75);
      vignette.addColorStop(0, 'rgba(10,5,14,0)');
      vignette.addColorStop(1, 'rgba(10,5,14,0.4)');
      ctx.fillStyle = vignette;
      ctx.fillRect(open.x, open.y, open.w, open.h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,214,150,0.07)';
      ctx.fillRect(open.x, open.y, open.w, open.h);
      ctx.restore();
      return;
    }
    // The follow spot eases after the live role.
    if (!this.light || reduced) this.light = { ...liveSpot };
    else {
      this.light.x = lerp(this.light.x, liveSpot.x, 0.22);
      this.light.y = lerp(this.light.y, liveSpot.y, 0.22);
    }
    const { x, y } = this.light;
    const flicker = reduced ? 1 : 1 + Math.sin(time / 170) * 0.012;
    const inner = T * 1.25 * flicker;
    const outer = Math.max(T * 5.2, 190);
    const dim = ctx.createRadialGradient(x, y, inner, x, y, outer);
    dim.addColorStop(0, 'rgba(10,5,16,0)');
    dim.addColorStop(0.5, 'rgba(10,5,16,0.24)');
    dim.addColorStop(1, 'rgba(10,5,16,0.42)');
    ctx.fillStyle = dim;
    ctx.fillRect(open.x, open.y, open.w, open.h);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const warm = ctx.createRadialGradient(x, y, 0, x, y, T * 2.1);
    warm.addColorStop(0, 'rgba(255,214,140,0.24)');
    warm.addColorStop(0.6, 'rgba(255,200,120,0.08)');
    warm.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(x - T * 2.2, y - T * 2.2, T * 4.4, T * 4.4);
    const sx = open.x + open.w / 2;
    const beam = ctx.createLinearGradient(sx, open.y, x, y);
    beam.addColorStop(0, 'rgba(255,225,170,0.07)');
    beam.addColorStop(1, 'rgba(255,225,170,0.012)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(sx - T * 0.18, open.y);
    ctx.lineTo(sx + T * 0.18, open.y);
    ctx.lineTo(x + T * 0.95, y + T * 0.3);
    ctx.lineTo(x - T * 0.95, y + T * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawConfetti(ctx, time, reduced) {
    if (!this.confetti.length || reduced) return;
    const { open } = this.m;
    let alive = false;
    for (const p of this.confetti) {
      const t = (time - p.t0 - p.delay) / 1000;
      if (t < 0) {
        alive = true;
        continue;
      }
      const y = open.y + p.vy * t + 30 * t * t;
      if (y > open.y + open.h + 10) continue;
      alive = true;
      const x = p.x + p.vx * t + Math.sin(t * 3 + p.spin) * 10;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * p.spin);
      ctx.fillStyle = p.colour;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (!alive) this.confetti = [];
  }
}

/* ------------------------------------------------------------ title scene */

/** The title screen backdrop: closed house curtains under drifting follow spots. */
export class TitleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
    this.layer = null;
    this.m = null;
  }

  /** Re-reads the canvas box. Returns true when the size changed. */
  resize() {
    const W = Math.max(50, Math.round(this.canvas.clientWidth));
    const H = Math.max(50, Math.round(this.canvas.clientHeight));
    // The backdrop is soft, so on very large screens it may be drawn below one device
    // pixel per CSS pixel to stay inside the pixel budget.
    const dpr = backingScale(W, H, globalThis.devicePixelRatio || 1, 0.5);
    if (W === this.W && H === this.H && dpr === this.dpr) return false;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.buildLayer();
    return true;
  }

  /** Everything that does not move is drawn once: curtain, valance, frame, footlights. */
  buildLayer() {
    const { W, H, dpr } = this;
    const layer = document.createElement('canvas');
    layer.width = this.canvas.width;
    layer.height = this.canvas.height;
    const ctx = layer.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const m = frameMetrics(W, H);
    m.apron = clamp(H * 0.1, 30, 70);
    m.open.h = H - m.f - m.apron;
    m.valance = clamp(H * 0.085, 22, 64);
    const { open } = m;
    ctx.save();
    ctx.beginPath();
    ctx.rect(open.x, open.y, open.w, open.h);
    ctx.clip();
    drawCurtains(ctx, open, 0, 0, true);
    const dark = ctx.createRadialGradient(W / 2, open.y + open.h * 0.42, Math.min(W, H) * 0.2, W / 2, open.y + open.h * 0.42, Math.max(W, H) * 0.75);
    dark.addColorStop(0, 'rgba(12,2,8,0.25)');
    dark.addColorStop(1, 'rgba(12,2,8,0.78)');
    ctx.fillStyle = dark;
    ctx.fillRect(open.x, open.y, open.w, open.h);
    drawValance(ctx, open, m.valance);
    ctx.restore();
    drawFrame(ctx, W, H, m);
    drawFootlights(ctx, W, H, m, 0.9);
    drawAudience(ctx, W, H, m, 0, 0, true);
    this.layer = layer;
    this.m = m;
  }

  /** One frame: the cached backdrop, then only the two drifting follow spots. */
  draw(time, reduced) {
    const { ctx, W, H, dpr, layer } = this;
    if (!layer) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(layer, 0, 0, W, H);
    const { open } = this.m;
    ctx.save();
    ctx.beginPath();
    ctx.rect(open.x, open.y, open.w, open.h);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const spots = [
      [0.5 + Math.sin(reduced ? 0.4 : time / 4200) * 0.16, 0.36, 0.5],
      [0.5 + Math.sin(reduced ? 2.2 : time / 5300 + 2) * 0.2, 0.44, 0.38],
    ];
    for (const [fx, fy, size] of spots) {
      const cx = open.x + open.w * fx;
      const cy = open.y + open.h * fy;
      const r = Math.min(open.w, open.h) * size;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,220,160,0.13)');
      g.addColorStop(0.7, 'rgba(255,200,130,0.055)');
      g.addColorStop(1, 'rgba(255,200,130,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}

/* ----------------------------------------------------------- curtain call */

/**
 * The finale: the whole cast on a bare stage, walking on and bowing. `draw` is given the
 * moment from `finaleMoment` (model.js), which holds all of the timing.
 */
export class FinaleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 0;
    this.H = 0;
    this.dpr = 1;
  }

  /** Re-reads the canvas box. Returns true when the size changed. */
  resize() {
    const W = Math.max(50, Math.round(this.canvas.clientWidth));
    const H = Math.max(50, Math.round(this.canvas.clientHeight));
    const dpr = backingScale(W, H);
    if (W === this.W && H === this.H && dpr === this.dpr) return false;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    return true;
  }

  /**
   * @param {object} moment from finaleMoment
   * @param {number} time ms, for the curtain sway and the audience
   * @param {boolean} reduced reduced motion: no sway, no bobbing, no confetti
   * @returns {boolean} true while confetti is still to fall or in the air: the caller keeps
   *   drawing until it is false, so that no piece is left hanging on a tall stage
   */
  draw(moment, time, reduced) {
    const { ctx, W, H, dpr } = this;
    this.falling = false;
    if (!W) return false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const m = frameMetrics(W, H);
    m.apron = clamp(H * 0.1, 30, 70);
    m.open.h = H - m.f - m.apron;
    m.valance = clamp(H * 0.085, 22, 64);
    const { open } = m;
    const cast = moment.actors.length;
    ctx.save();
    ctx.beginPath();
    ctx.rect(open.x, open.y, open.w, open.h);
    ctx.clip();
    // Upstage wall, then a deep floor of boards running to the footlights.
    const back = ctx.createLinearGradient(0, open.y, 0, open.y + open.h);
    back.addColorStop(0, '#120a10');
    back.addColorStop(1, '#2a1820');
    ctx.fillStyle = back;
    ctx.fillRect(open.x, open.y, open.w, open.h);
    const floorY = open.y + open.h * 0.62;
    const T = clamp(Math.min(open.w / (cast * 1.7 + 1), open.h * 0.3), 34, 190);
    const board = Math.max(24, Math.round(T * 0.6));
    const cols = Math.ceil(open.w / board) + 1;
    const rows = Math.ceil((open.y + open.h - floorY) / board) + 1;
    for (let gy = 0; gy < rows; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) drawBoards(ctx, open.x + gx * board, floorY + gy * board, board, gx, gy, -6);
    }
    const lip = ctx.createLinearGradient(0, floorY, 0, floorY + board * 0.7);
    lip.addColorStop(0, 'rgba(10,4,8,0.75)');
    lip.addColorStop(1, 'rgba(10,4,8,0)');
    ctx.fillStyle = lip;
    ctx.fillRect(open.x, floorY, open.w, board * 0.7);

    // One warm pool of light per actor, then the actors on the bow line.
    const footY = open.y + open.h * 0.86;
    const place = (actor) => open.x + actor.x * open.w;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const actor of moment.actors) {
      const cx = place(actor);
      const pool = ctx.createRadialGradient(cx, footY, 0, cx, footY, T * 1.5);
      pool.addColorStop(0, 'rgba(255,214,140,0.26)');
      pool.addColorStop(0.6, 'rgba(255,200,120,0.08)');
      pool.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(cx, footY, T * 1.5, T * 0.6, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    for (const actor of moment.actors) {
      const cx = place(actor);
      const hop = actor.walking >= 0 ? Math.abs(Math.sin(actor.walking * Math.PI * 6)) * T * 0.09 : 0;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(cx, footY + T * 0.02, T * 0.34, T * 0.1, 0, 0, TAU);
      ctx.fill();
      // A bow: the whole figure dips towards its feet and leans a little.
      drawActor(ctx, cx, footY, T * 1.25, actor.role, { facing: actor.facing, time, hop, squash: actor.bow * 0.3, wobble: actor.bow * 0.1 * (actor.role % 2 ? -1 : 1), reduced });
    }

    // Confetti from the flies once the bows begin.
    if (!reduced && moment.party >= 0) {
      const colours = [GOLD, '#f4ecd8', ...ROLE_STYLES.map((style) => style.colour), '#d2434c'];
      for (let i = 0; i < 110; i += 1) {
        const t = (moment.party - hash(i, 4) * 1800) / 1000;
        if (t < 0) {
          this.falling = true;
          continue;
        }
        const y = open.y + (60 + hash(i, 3) * 110) * t + 26 * t * t;
        if (y > open.y + open.h + 10) continue;
        this.falling = true;
        const x = open.x + hash(i, 1) * open.w + (hash(i, 2) - 0.5) * 60 * t + Math.sin(t * 3 + i) * 10;
        const size = 3 + hash(i, 6) * 5;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * (2 + hash(i, 5) * 6));
        ctx.fillStyle = colours[i % colours.length];
        ctx.fillRect(-size / 2, -size / 4, size, size / 2);
        ctx.restore();
      }
    }
    const vignette = ctx.createRadialGradient(W / 2, footY - T * 0.5, Math.min(open.w, open.h) * 0.3, W / 2, footY - T * 0.5, Math.max(open.w, open.h) * 0.8);
    vignette.addColorStop(0, 'rgba(10,5,14,0)');
    vignette.addColorStop(1, 'rgba(10,5,14,0.55)');
    ctx.fillStyle = vignette;
    ctx.fillRect(open.x, open.y, open.w, open.h);
    drawCurtains(ctx, open, moment.curtain, time, reduced);
    drawValance(ctx, open, m.valance);
    ctx.restore();
    drawFrame(ctx, W, H, m);
    drawFootlights(ctx, W, H, m, 1);
    drawAudience(ctx, W, H, m, time, moment.applause, reduced);
    return this.falling;
  }
}

/* -------------------------------------------------------------- thumbnail */

/** Draws a tiny map of a scene for the scene-select cards. */
export function drawThumbnail(canvas, level, cssW = 88, cssH = 64) {
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const cell = Math.floor(Math.min(cssW / level.width, cssH / level.height));
  const ox = Math.round((cssW - cell * level.width) / 2);
  const oy = Math.round((cssH - cell * level.height) / 2);
  for (let y = 0; y < level.height; y += 1) {
    for (let x = 0; x < level.width; x += 1) {
      const tile = level.tiles[y][x];
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (tile === '#') {
        if (wallIsVisible(level, x, y)) {
          ctx.fillStyle = '#3a4666';
          ctx.fillRect(px, py, cell, cell);
        }
        continue;
      }
      ctx.fillStyle = (x + y) % 2 ? '#a9733d' : '#b27b43';
      ctx.fillRect(px, py, cell, cell);
      if (tile === 'x') {
        ctx.strokeStyle = '#fff3c4';
        ctx.lineWidth = Math.max(1, cell * 0.2);
        ctx.beginPath();
        ctx.moveTo(px + cell * 0.2, py + cell * 0.2);
        ctx.lineTo(px + cell * 0.8, py + cell * 0.8);
        ctx.moveTo(px + cell * 0.8, py + cell * 0.2);
        ctx.lineTo(px + cell * 0.2, py + cell * 0.8);
        ctx.stroke();
      } else if (isPlate(tile)) {
        // Plates are rings on the floor; doors are solid framed blocks.
        ctx.strokeStyle = DOOR_STYLES[tile].colour;
        ctx.lineWidth = Math.max(1.5, cell * 0.22);
        ctx.beginPath();
        ctx.arc(px + cell / 2, py + cell / 2, cell * 0.28, 0, TAU);
        ctx.stroke();
      } else if (isDoor(tile)) {
        ctx.fillStyle = '#4d3119';
        ctx.fillRect(px, py, cell, cell);
        ctx.fillStyle = DOOR_STYLES[tile.toLowerCase()].colour;
        ctx.fillRect(px + cell * 0.14, py + cell * 0.2, cell * 0.72, cell * 0.8);
      }
    }
  }
  ctx.fillStyle = '#6b4220';
  for (const [x, y] of level.crates) {
    ctx.fillRect(ox + x * cell + cell * 0.15, oy + y * cell + cell * 0.15, cell * 0.7, cell * 0.7);
  }
  level.entrances.forEach(([x, y], role) => {
    ctx.fillStyle = roleStyle(role).colour;
    ctx.strokeStyle = '#2b1820';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, cell * 0.36, 0, TAU);
    ctx.fill();
    ctx.stroke();
  });
}
