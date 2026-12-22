import { runTake } from '../../src/core/sim.js';

/** ASCII film strip of a run, six beats per row, with flubs noted above each frame. */
export function trace(level, scripts) {
  const { states, events } = runTake(level, scripts);
  const frames = states.map((state, i) => {
    const grid = level.tiles.map((row) => row.map((t) => (t === '.' ? ' ' : t)));
    state.crates.forEach((c) => (grid[c.y][c.x] = 'o'));
    state.actors.forEach((a, r) => (grid[a.y][a.x] = String(r + 1)));
    const flubs = i > 0 ? events[i - 1].filter((e) => e.type === 'flub').map((e) => `!${e.role + 1}`).join('') : '';
    return [`${i}:${i > 0 ? scripts.map((s) => s[i - 1] ?? '-').join('') : ''}${flubs}`, ...grid.map((r) => r.join(''))];
  });
  const lines = [];
  for (let i = 0; i < frames.length; i += 6) {
    const chunk = frames.slice(i, i + 6);
    for (let r = 0; r < chunk[0].length; r += 1) lines.push(chunk.map((c) => c[r].padEnd(level.width + 3)).join(''));
    lines.push('');
  }
  return lines.join('\n');
}
