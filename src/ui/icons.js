/** Inline SVG icons (drawn for this game). All use currentColor and are aria-hidden. */

const svg = (body, viewBox = '0 0 24 24') =>
  `<svg class="icon" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

const ARROW = '<path d="M12 4l7 8h-4.5v8h-5v-8H5z" fill="currentColor"/>';
const rotated = (deg) => svg(`<g transform="rotate(${deg} 12 12)">${ARROW}</g>`);

export const ICONS = {
  U: rotated(0),
  R: rotated(90),
  D: rotated(180),
  L: rotated(270),
  W: svg('<circle cx="12" cy="12" r="4" fill="currentColor"/>'),
  undo: svg('<path d="M9 5L3 11l6 6v-4h5a4 4 0 010 8h-3v2.2h3a6.2 6.2 0 000-12.4H9z" fill="currentColor" transform="translate(0 -2)"/>'),
  wait: svg('<path d="M6 3h12v2.2c0 3-2 4.7-4 6.8 2 2.100 4 3.800 4 6.800V21H6v-2.200c0-3 2-4.700 4-6.800-2-2.100-4-3.800-4-6.800z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 18.500c1-1.800 2-2.300 3-3.500 1 1.200 2 1.700 3 3.500z" fill="currentColor"/>'),
  hold: svg('<path d="M3 5l8 7-8 7zM11 5l8 7-8 7z" fill="currentColor"/><rect x="19" y="5" width="2.6" height="14" fill="currentColor"/>'),
  retake: svg('<path d="M3 9.500h18V20H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M2.600 6.200l17.600-3.400.7 3.400L3.300 9.600z" fill="currentColor"/><path d="M7 12.800v4M11 12.800v4M15 12.800v4" stroke="currentColor" stroke-width="0"/>'),
  prev: svg('<rect x="3" y="5" width="2.600" height="14" fill="currentColor"/><path d="M21 5l-8 7 8 7zM13 5l-8 7 8 7z" fill="currentColor"/>'),
  menu: svg('<path d="M4 6.500h16M4 12h16M4 17.500h16" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>'),
  soundOn: svg('<path d="M3 9.500v5h4l5 4.500v-14L7 9.500z" fill="currentColor"/><path d="M15.500 8.500a5 5 0 010 7M18 6a8.500 8.500 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  soundOff: svg('<path d="M3 9.500v5h4l5 4.500v-14L7 9.500z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>'),
  lock: svg('<rect x="5" y="10.500" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10.500V8a4 4 0 018 0v2.500" fill="none" stroke="currentColor" stroke-width="2.200"/>'),
  back: svg('<path d="M14.500 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>'),
  tape: svg('<circle cx="7" cy="10" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="10" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="10" r="1.6" fill="currentColor"/><circle cx="17" cy="10" r="1.6" fill="currentColor"/><path d="M7 15h10M4 19.5h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  paths: svg('<path d="M4 18h6V8h9" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5" stroke-linejoin="round"/><circle cx="4" cy="18" r="2.6" fill="currentColor"/><circle cx="19.5" cy="8" r="2.6" fill="currentColor"/>'),
  note: svg('<path d="M9 17.500V5l10-2v12.500" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/><ellipse cx="6.500" cy="17.500" rx="3.200" ry="2.600" fill="currentColor"/><ellipse cx="16.500" cy="15.500" rx="3.200" ry="2.600" fill="currentColor"/>'),
  handoff: svg('<circle cx="8" cy="12" r="5.500" fill="none" stroke="currentColor" stroke-width="2.200"/><circle cx="16" cy="12" r="5.500" fill="none" stroke="currentColor" stroke-width="2.200"/>'),
  bang: svg('<path d="M10.400 3h3.200l-.6 11h-2z" fill="currentColor"/><circle cx="12" cy="18.500" r="2" fill="currentColor"/>'),
};

const RIBBON_GLYPHS = {
  clean: '<path d="M11.500 16.200l3 3 6-6.400" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>',
  improv: '<path d="M14.700 10h2.600l-.5 6.500h-1.600z" fill="#fff"/><circle cx="16" cy="19.800" r="1.500" fill="#fff"/>',
  brisk: '<path d="M11.500 11.500l4 4.500-4 4.500M16.500 11.500l4 4.500-4 4.500" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
};

/**
 * A rosette. Earned rosettes are filled; unearned ones are a dashed outline.
 * @param {'clean'|'improv'|'brisk'} kind
 * @param {boolean} earned
 */
export function rosette(kind, earned) {
  const cls = `rosette rosette-${kind}${earned ? ' earned' : ''}`;
  const scallops = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    return `<circle cx="${(16 + Math.cos(a) * 9).toFixed(2)}" cy="${(16 + Math.sin(a) * 9).toFixed(2)}" r="3.400"/>`;
  }).join('');
  return `<svg class="${cls}" viewBox="0 0 32 42" aria-hidden="true" focusable="false">
    <path class="tails" d="M10 22l-3.500 17 5.500-3.500 3 5 2.500-15zM22 22l3.500 17-5.500-3.500-3 5-2.500-15z"/>
    <g class="scallops">${scallops}</g>
    <circle class="disc" cx="16" cy="16" r="9"/>
    <g class="glyph">${RIBBON_GLYPHS[kind]}</g>
  </svg>`;
}
