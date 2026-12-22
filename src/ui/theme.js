/**
 * Shared look-up tables for roles and door colours. Colour never carries meaning alone:
 * every role also has a body shape, a hat and a letter; every door colour has a symbol.
 */

export const ROLE_STYLES = Object.freeze([
  { letter: 'A', name: 'The Lead', colour: '#f5c451', light: '#ffe7a3', dark: '#a8761a', shape: 'circle', hat: 'tophat' },
  { letter: 'B', name: 'The Rival', colour: '#5fcfe6', light: '#bff1fb', dark: '#1f7d92', shape: 'square', hat: 'bicorne' },
  { letter: 'C', name: 'The Fool', colour: '#f58bb8', light: '#ffd0e3', dark: '#a8386b', shape: 'triangle', hat: 'jester' },
  { letter: 'D', name: 'The Queen', colour: '#bda6fb', light: '#e4dbff', dark: '#6b4fb8', shape: 'diamond', hat: 'crown' },
]);

export const DOOR_STYLES = Object.freeze({
  a: { colour: '#4b86f0', light: '#9cc0ff', dark: '#1d3f8f', symbol: 'circle', name: 'blue circle' },
  b: { colour: '#3dbb74', light: '#9be8bd', dark: '#156a3a', symbol: 'triangle', name: 'green triangle' },
  c: { colour: '#f0903a', light: '#ffc995', dark: '#93480c', symbol: 'square', name: 'orange square' },
});

/** @param {number} role 0-based */
export function roleStyle(role) {
  return ROLE_STYLES[role] ?? ROLE_STYLES[ROLE_STYLES.length - 1];
}
