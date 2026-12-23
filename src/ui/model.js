/**
 * Pure helpers for the interface: key mapping, swipe detection, the beat-track model,
 * scene unlocking and labels. No browser APIs, so `node --test` can cover them.
 */

const KEY_COMMANDS = Object.freeze({
  arrowup: 'U', w: 'U',
  arrowdown: 'D', s: 'D',
  arrowleft: 'L', a: 'L',
  arrowright: 'R', d: 'R',
  ' ': 'W', spacebar: 'W',
  z: 'undo', backspace: 'undo',
  r: 'retake',
  p: 'prev',
  h: 'hold',
  t: 'tapes',
  g: 'paths',
  n: 'nudge',
  x: 'hide-nudge',
  // 1 to 4 pick a role (A to D) to record again while the other takes are kept.
  1: 'amend0', 2: 'amend1', 3: 'amend2', 4: 'amend3',
  enter: 'continue',
  escape: 'menu', esc: 'menu',
  m: 'mute',
});

/** Letter keys by physical position, so WASD and Z sit in the same place on any layout. */
const CODE_COMMANDS = Object.freeze({
  KeyW: 'U', KeyA: 'L', KeyS: 'D', KeyD: 'R',
  KeyZ: 'undo', KeyR: 'retake', KeyP: 'prev', KeyH: 'hold', KeyT: 'tapes', KeyG: 'paths', KeyN: 'nudge', KeyX: 'hide-nudge', KeyM: 'mute',
});

export const MOVES = Object.freeze(['U', 'D', 'L', 'R', 'W']);

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for use inside HTML. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * Maps a key press to a game command (PRD section 6), or null. Letter keys are matched on
 * `event.code` (the physical key) when the browser gives one, everything else on
 * `event.key`.
 * @param {string} key KeyboardEvent.key
 * @param {string} [code] KeyboardEvent.code
 * @returns {string|null}
 */
export function keyToCommand(key, code) {
  if (typeof code === 'string' && code.startsWith('Key')) return CODE_COMMANDS[code] ?? null;
  if (typeof key !== 'string') return null;
  return KEY_COMMANDS[key.toLowerCase()] ?? null;
}

/**
 * Classifies a pointer gesture on the stage.
 * @param {number} dx horizontal travel in CSS pixels
 * @param {number} dy vertical travel
 * @param {number} [ms] duration of the gesture
 * @param {{threshold?: number, slop?: number, maxTapMs?: number}} [options]
 * @returns {'U'|'D'|'L'|'R'|'W'|null} a direction for a swipe, 'W' for a tap, null when the
 *   gesture is ambiguous (a long press, or a drag too short to be a swipe)
 */
export function swipeDirection(dx, dy, ms = 0, options = {}) {
  const { threshold = 22, slop = 9, maxTapMs = 600 } = options;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax <= slop && ay <= slop) return ms <= maxTapMs ? 'W' : null;
  if (Math.max(ax, ay) < threshold) return null;
  if (ax >= ay) return dx > 0 ? 'R' : 'L';
  return dy > 0 ? 'D' : 'U';
}

function outcomeOf(beatEvents, role) {
  if (!beatEvents) return null;
  const event = beatEvents.find(
    (e) => e.role === role && (e.type === 'move' || e.type === 'bump' || e.type === 'flub'),
  );
  return event ? event.type : null;
}

/**
 * Builds the rows of the beat track.
 * @param {object} input
 * @param {number} input.roles roles in the scene
 * @param {number} input.beats beats per take
 * @param {number} input.liveRole 0-based live role, or -1 when every role is replaying
 * @param {string[]} input.recorded full scripts of recorded roles
 * @param {string} [input.live] the live role's actions so far
 * @param {object[][]} [input.events] events per played beat of the current run
 * @param {number} [input.playhead] beats shown as played; defaults to the live length
 * @returns {{role: number, status: 'recorded'|'live'|'waiting',
 *   cells: {action: string|null, kind: string, played: boolean, now: boolean}[]}[]}
 *   kind is 'move', 'wait', 'bump', 'flub' or 'empty'
 */
export function beatTrackModel({ roles, beats, liveRole, recorded, live = '', events = [], playhead }) {
  const head = playhead ?? live.length;
  const rows = [];
  for (let role = 0; role < roles; role += 1) {
    const isLive = role === liveRole;
    const script = isLive ? live : recorded[role];
    const status = isLive ? 'live' : script === undefined ? 'waiting' : 'recorded';
    const cells = [];
    for (let beat = 0; beat < beats; beat += 1) {
      const action = script?.[beat] ?? null;
      const played = beat < head;
      let kind = 'empty';
      if (action === 'W') kind = 'wait';
      else if (action) {
        const outcome = played ? outcomeOf(events[beat], role) : null;
        kind = outcome === 'bump' || outcome === 'flub' ? outcome : 'move';
      }
      cells.push({ action, kind, played: played && action !== null, now: beat === head && status !== 'waiting' });
    }
    rows.push({ role, status, cells });
  }
  return rows;
}

/**
 * The scenes that are open from the start: the first scene of each act. Inside an act the
 * scenes still open one after another. A player with a few minutes can so go straight to
 * Act III, where the tapes are, without the Settings switch that unlocks everything.
 * @param {{act?: number}[]} levels scenes in play order
 * @returns {number[]} indices, in play order
 */
export function actStarts(levels) {
  return groupByAct(levels).map((group) => group.scenes[0].index);
}

/**
 * Which scenes are open: the ones open from the start (`starts`; the very first scene when
 * none are named), any solved or skipped one, and the one after a solved or skipped one.
 * @param {string[]} ids scene ids in play order
 * @param {Record<string, unknown>} solved map of solved scene ids
 * @param {boolean} [unlockAll]
 * @param {Record<string, unknown>} [skipped] scenes the player skipped without solving
 * @param {number[]} [starts] indices of the scenes that are open from the start (see actStarts)
 * @returns {boolean[]}
 */
export function unlockedFlags(ids, solved, unlockAll = false, skipped = {}, starts = [0]) {
  const passed = (id) => Boolean(solved[id]) || Boolean(skipped[id]);
  return ids.map((id, index) => unlockAll || starts.includes(index) || passed(id) || passed(ids[index - 1]));
}

/**
 * The scene "Play" should open: the first open scene that is neither solved nor skipped;
 * failing that the first skipped scene (it is still waiting to be solved); and the first
 * scene when everything is solved. Scenes are tried in play order, so an act that is open
 * from the start (`starts`) never comes before an unsolved scene of an earlier act.
 */
export function nextSceneIndex(ids, solved, unlockAll = false, skipped = {}, starts = [0]) {
  const open = unlockedFlags(ids, solved, unlockAll, skipped, starts);
  const fresh = ids.findIndex((id, i) => open[i] && !solved[id] && !skipped[id]);
  if (fresh >= 0) return fresh;
  const owed = ids.findIndex((id, i) => open[i] && !solved[id]);
  return owed < 0 ? 0 : owed;
}

/**
 * Where the title's "Back to Act III" link leads (Y03): the first open scene of that act
 * that is neither solved nor skipped, failing that its first open unsolved scene. -1 while
 * the act's first scene is unsolved (the link is then still the jump to it) and when the
 * act has nothing left to solve.
 * @param {{id: string, act?: number}[]} levels scenes in play order
 * @param {number} act the act's number
 * @param {Record<string, unknown>} solved map of solved scene ids
 * @param {boolean[]} open which scenes are unlocked (see unlockedFlags)
 * @param {Record<string, unknown>} [skipped] scenes the player skipped without solving
 */
export function actReturnIndex(levels, act, solved, open, skipped = {}) {
  const first = levels.findIndex((level) => (level.act ?? 1) === act);
  if (first < 0 || !solved[levels[first].id]) return -1;
  const waiting = (index, skippedToo) => (levels[index].act ?? 1) === act && open[index] && !solved[levels[index].id] && (skippedToo || !skipped[levels[index].id]);
  const fresh = levels.findIndex((_, index) => waiting(index, false));
  return fresh >= 0 ? fresh : levels.findIndex((_, index) => waiting(index, true));
}

/**
 * The line over the credits after the curtain call. It only says that every part was played
 * when every scene has been solved (Y08).
 * @param {{solved: number, total: number}} summary
 */
export function creditsLine({ solved, total }) {
  if (solved >= total) return 'You played every part, and the house is on its feet. Bravo.';
  const owed = total - solved;
  return `You took your bow, and the house is on its feet. ${owed === 1 ? 'One scene is' : `${owed} scenes are`} still waiting for you.`;
}

/**
 * The scene whose rehearsal is saved, if it can still be opened: where the title's button
 * leads, whatever else is solved. -1 when there is no rehearsal to go back to.
 * @param {string[]} ids scene ids in play order
 * @param {{id?: string}|null|undefined} progress the saved rehearsal
 * @param {boolean[]} open which scenes are unlocked (see unlockedFlags)
 */
export function resumeIndex(ids, progress, open) {
  const index = progress?.id ? ids.indexOf(progress.id) : -1;
  return index >= 0 && open[index] ? index : -1;
}

/** Failed curtains in one scene before a nudge is offered, and before the scene may be skipped. */
export const NUDGE_AFTER = 2;
export const SKIP_AFTER = 4;

/**
 * What a stuck player is offered (PRD 4.7), from the number of curtains that have fallen on
 * a scene that was not working.
 * @param {number} fails failed curtains in this scene so far
 * @param {number} nudges how many nudges the scene has
 * @param {number} shown how many of them the player has already asked for
 * @returns {{nudge: boolean, more: boolean, skip: boolean}} nudge: a nudge may be asked
 *   for; more: asking again shows one that has not been seen; skip: the scene may be skipped
 */
export function helpOffer(fails, nudges, shown = 0) {
  const nudge = nudges > 0 && fails >= NUDGE_AFTER;
  return { nudge, more: nudge && shown < nudges, skip: fails >= SKIP_AFTER };
}

const NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Roman numeral for small numbers (acts); falls back to digits. */
export function roman(n) {
  return NUMERALS[n] ?? String(n);
}

/**
 * Groups scenes by act, numbering scenes within each act from 1.
 * @param {{act?: number}[]} levels
 * @returns {{act: number, scenes: {index: number, number: number, level: object}[]}[]}
 */
export function groupByAct(levels) {
  const groups = [];
  levels.forEach((level, index) => {
    const act = Number.isInteger(level.act) ? level.act : 1;
    let group = groups.find((g) => g.act === act);
    if (!group) {
      group = { act, scenes: [] };
      groups.push(group);
    }
    group.scenes.push({ index, number: group.scenes.length + 1, level });
  });
  return groups.sort((a, b) => a.act - b.act);
}

/** "Act II · Scene 3" for the scene at `index`. */
export function sceneLabel(levels, index) {
  for (const group of groupByAct(levels)) {
    const scene = group.scenes.find((s) => s.index === index);
    if (scene) return `Act ${roman(group.act)} · Scene ${scene.number}`;
  }
  return '';
}

/**
 * The acts: a one-word name and what the act is about. The Scenes page shows both under
 * the act's number; the title card of Acts II and III shows them when the act begins.
 */
export const ACTS = Object.freeze({
  1: Object.freeze({ name: 'Rehearsal', line: 'Marks, takes and held doors.' }),
  2: Object.freeze({ name: 'Props', line: 'Crates, plates and tight timing.' }),
  3: Object.freeze({ name: 'Tapes', line: 'Locked takes you can only get in the way of.' }),
});

/**
 * The title card for the act that the scene at `index` opens, or null: only the first scene
 * of an act has one, and the first act does not (the game's own title stands in for it).
 * @returns {{label: string, name: string, line: string}|null}
 */
export function actCardFor(levels, index) {
  const groups = groupByAct(levels);
  const at = groups.findIndex((group) => group.scenes[0].index === index);
  const act = at > 0 ? ACTS[groups[at].act] : null;
  return act ? { label: `Act ${roman(groups[at].act)}`, name: act.name, line: act.line } : null;
}

/**
 * Where to put a card of `w` by `h` so that it covers none of the rectangles in `avoid`
 * (the actors in their final pose): the middle of the stage when that is clear, otherwise
 * the clear place that keeps most of the card over the stage and is nearest its middle. The
 * card always stays inside the window. When no place is clear the middle of the stage is
 * returned.
 * @param {object} input
 * @param {number} input.w card width
 * @param {number} input.h card height
 * @param {number} input.vw window width
 * @param {number} input.vh window height
 * @param {{left: number, top: number, right: number, bottom: number}} input.stage
 * @param {{left: number, top: number, right: number, bottom: number}[]} input.avoid
 * @param {number} [input.margin] room left around each rectangle
 * @returns {{left: number, top: number, clear: boolean}}
 */
export function placeClear({ w, h, vw, vh, stage, avoid, margin = 6 }) {
  const edge = 8;
  const step = 8;
  const maxLeft = Math.max(edge, vw - w - edge);
  const maxTop = Math.max(edge, vh - h - edge);
  const within = (value, max) => Math.max(edge, Math.min(value, max));
  const middle = {
    left: within(stage.left + (stage.right - stage.left - w) / 2, maxLeft),
    top: within(stage.top + (stage.bottom - stage.top - h) / 2, maxTop),
  };
  const hits = (left, top) => avoid.some((r) => r.left - margin < left + w && r.right + margin > left && r.top - margin < top + h && r.bottom + margin > top);
  if (!hits(middle.left, middle.top)) return { ...middle, clear: true };
  const range = (max) => {
    const values = [];
    for (let v = edge; v < max; v += step) values.push(v);
    values.push(max);
    return values;
  };
  let best = null;
  for (const top of range(maxTop)) {
    for (const left of range(maxLeft)) {
      if (hits(left, top)) continue;
      const overW = Math.max(0, Math.min(left + w, stage.right) - Math.max(left, stage.left));
      const overH = Math.max(0, Math.min(top + h, stage.bottom) - Math.max(top, stage.top));
      // Every pixel of the card that leaves the stage costs more than moving it a little.
      const cost = w * h - overW * overH + 20 * Math.hypot(left - middle.left, top - middle.top);
      if (!best || cost < best.cost) best = { left, top, cost };
    }
  }
  return best ? { left: best.left, top: best.top, clear: true } : { ...middle, clear: false };
}

/**
 * The rule behind the "N blocked so far" count, as its tooltip and as the line a tap on the
 * count shows (Z01). It holds for a role that a later role will free and for a tape the
 * live role itself stands in front of (Z03).
 */
export const BLOCKED_RULE = 'Not flubs yet: a blocked move counts only if it is still blocked on opening night';

/**
 * Joins the parts of a status line with " · " so that the line can only wrap between
 * parts: each part is a span that does not wrap, and the dot stays at the end of the part
 * before the break. Empty parts are left out. The parts are HTML.
 *
 * A part given as `{ html, ghost: true }` keeps its place and is not seen (nor read out),
 * and neither is the dot before it: the line is then laid out as it will be once the part
 * has something to show, so that it does not wrap, and move what is under it, in the
 * middle of a take (Z02).
 * @param {(string|{html: string, ghost?: boolean})[]} parts
 */
export function statusLine(parts) {
  const shown = parts.filter(Boolean).map((part) => (typeof part === 'string' ? { html: part, ghost: false } : part)).filter((part) => part.html);
  return shown
    .map((part, i) => {
      const next = shown[i + 1];
      const dot = !next ? '' : next.ghost && !part.ghost ? '<span class="ghost" aria-hidden="true"> ·</span>' : ' ·';
      return part.ghost ? `<span class="seg ghost" aria-hidden="true">${part.html}${dot}</span>` : `<span class="seg">${part.html}${dot}</span>`;
    })
    .join(' ');
}

/**
 * The count at the end of the beat line: "N blocked so far" while part of the cast is
 * still to come, "N flubs" once it is complete, nothing while there is nothing to count.
 * In a scene with tapes the line shares its row with two buttons and is narrow, so there
 * the count is the shorter "N blocked" and it holds its place from the first beat on, as
 * a ghost part (see statusLine) at 0 and with an unseen "s" behind "1 flub" (Z02).
 * @param {{flubs: number, soFar: boolean, taped: number}} hud
 * @returns {string|{html: string, ghost: boolean}}
 */
export function countPart(hud) {
  const narrow = hud.taped > 0;
  if (!hud.flubs && !narrow) return '';
  const html = hud.soFar
    ? `<span class="blocked-count" title="${BLOCKED_RULE}">${hud.flubs} blocked${narrow ? '' : ' so far'}</span>`
    : `<span class="flub-count">${hud.flubs} flub${hud.flubs === 1 ? (narrow ? '<span class="ghost" aria-hidden="true">s</span>' : '') : 's'}</span>`;
  return { html, ghost: !hud.flubs };
}

/**
 * The hint line for a scene: its optional `hint`, falling back to the stage direction. A
 * hint that names keys has a `hintTouch` twin, used when the player is on a touch screen.
 */
export function hintFor(def, touch = false) {
  if (touch && typeof def.hintTouch === 'string' && def.hintTouch) return def.hintTouch;
  if (typeof def.hint === 'string' && def.hint) return def.hint;
  return typeof def.direction === 'string' ? def.direction : '';
}

/**
 * The scene shown on the title screen: the last one with the most roles.
 * @param {{roles: number, solution: string[]|null}[]} levels parsed levels
 * @returns {number} index, or -1 when no scene has a stored solution
 */
export function pickAttractScene(levels) {
  let best = -1;
  levels.forEach((level, index) => {
    if (!level.solution) return;
    if (best < 0 || level.roles >= levels[best].roles) best = index;
  });
  return best;
}

/**
 * One-line summary of a finished run for the result card. `steps` counts every move that
 * was tried, bumps included, which is what par counts too; so the word shown is "moves".
 */
export function runSummary({ steps, par, flubs }) {
  const stepText = `${steps} move${steps === 1 ? '' : 's'}`;
  const parText = par === null || par === undefined ? '' : ` (par ${par})`;
  const flubText = flubs === 0 ? 'no flubs' : `${flubs} flub${flubs === 1 ? '' : 's'}`;
  return `${stepText}${parText} · ${flubText}`;
}

/** The scenes' nudges, mildest first (PRD 4.7). */
export function nudgesOf(def) {
  return [def.nudge, def.nudge2].filter((text) => typeof text === 'string' && text);
}

/* ------------------------------------------------------------ curtain call */

const FINALE = Object.freeze({ open: 800, walkAt: 500, walk: 1500, stagger: 260, bowAt: 3100, bow: 900, bows: 2, lineAt: 3300 });

/** How long the curtain-call finale runs before it rests on its last picture. */
export function finaleLength(roles = 4, reduced = false) {
  if (reduced) return 0;
  return Math.max(FINALE.bowAt + FINALE.bows * FINALE.bow, FINALE.walkAt + (roles - 1) * FINALE.stagger + FINALE.walk) + 400;
}

/**
 * The curtain-call finale at `elapsed` ms: every role walks on from the wings to a bow line
 * and the company bows twice. With reduced motion there is one still picture: the cast in
 * line, upright, with the curtain open.
 * @param {number} elapsed ms since the finale began
 * @param {number} [roles] cast size
 * @param {boolean} [reduced] reduced motion
 * @returns {{curtain: number, applause: number, party: number, line: boolean, done: boolean,
 *   actors: {role: number, x: number, walking: number, bow: number, facing: string}[]}}
 *   curtain 0..1 open; applause 0..1; party: ms since the first bow began (negative
 *   before it); line: the closing words are up; actors[].x is 0..1
 *   across the stage opening (outside that range is in the wings), walking is 0..1 through
 *   the walk or -1, bow is 0 (upright) to 1 (deepest)
 */
export function finaleMoment(elapsed, roles = 4, reduced = false) {
  const t = Math.max(0, elapsed);
  const slot = (role) => (role + 1) / (roles + 1);
  const total = finaleLength(roles, reduced);
  if (reduced) {
    return {
      curtain: 1, applause: 0, party: -1, line: true, done: true,
      actors: Array.from({ length: roles }, (_, role) => ({ role, x: slot(role), walking: -1, bow: 0, facing: 'D' })),
    };
  }
  const ease = (p) => 1 - (1 - p) ** 3;
  const unit = (v) => Math.min(1, Math.max(0, v));
  const actors = Array.from({ length: roles }, (_, role) => {
    // The two halves of the cast enter from opposite wings, the middle of the line first.
    const fromLeft = role < roles / 2;
    const order = fromLeft ? Math.ceil(roles / 2) - 1 - role : role - Math.ceil(roles / 2);
    const p = unit((t - FINALE.walkAt - order * FINALE.stagger) / FINALE.walk);
    const start = fromLeft ? -0.12 : 1.12;
    const x = start + (slot(role) - start) * ease(p);
    const bowT = (t - FINALE.bowAt) / FINALE.bow;
    const bow = bowT >= 0 && bowT < FINALE.bows ? Math.sin((bowT % 1) * Math.PI) ** 2 : 0;
    return { role, x, walking: p > 0 && p < 1 ? p : -1, bow, facing: p < 1 ? (fromLeft ? 'R' : 'L') : 'D' };
  });
  const applause = t < FINALE.bowAt - 300 ? 0 : unit(1 - (t - FINALE.bowAt - 2600) / 2400);
  return { curtain: unit(t / FINALE.open), applause, party: t - FINALE.bowAt, line: t >= FINALE.lineAt, done: t >= total, actors };
}

/** The closing line of the finale: ribbons earned out of those on offer, and what is owed. */
export function finaleLine({ ribbons, ribbonTotal, solved, total }) {
  const count = `${ribbons} of ${ribbonTotal} ribbons`;
  if (solved < total) {
    const owed = total - solved;
    return `You took your bow with ${count}. ${owed === 1 ? 'One scene is' : `${owed} scenes are`} still waiting to be solved.`;
  }
  if (ribbons >= ribbonTotal) return `Every part played and all ${ribbonTotal} ribbons won. A full house, on its feet.`;
  return `Every part played, and ${count} won. ${ribbonTotal - ribbons === 1 ? 'The last one is' : 'The rest are'} still on offer.`;
}
