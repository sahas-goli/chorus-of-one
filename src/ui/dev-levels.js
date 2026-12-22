/**
 * A few small scenes used while the interface was built, and by `?levels=dev`.
 * The shipped scenes live in src/levels.js.
 */
export const LEVELS = [
  {
    id: 'dev-solo',
    act: 1,
    title: 'Enter, stage left',
    direction: 'Walk to your mark before the curtain falls.',
    hint: 'The tape cross is your mark. Be standing on it when the beats run out.',
    beats: 6,
    par: 4,
    map: ['#######', '#1...x#', '#######'],
    solution: ['RRRRWW'],
  },
  {
    id: 'dev-door',
    act: 1,
    title: 'Hold the door',
    direction: 'Someone has to stand on the plate.',
    hint: ['Walk at the door as if it were open. It will be.', 'Now be the one who holds it for yourself.'],
    beats: 6,
    par: 6,
    map: ['########', '#1..A.x#', '#.2a####', '########'],
    solution: ['RRRRRW', 'RWWWWW'],
  },
  {
    id: 'dev-crate',
    act: 2,
    title: 'Props',
    direction: 'Let the trunk do the standing.',
    beats: 8,
    par: 12,
    map: ['#########', '#1o.a####', '#.....Bx#', '#2.b.Ax##', '#########'],
    solution: ['RRDRRRRW', 'RRWWWRRR'],
  },
  {
    id: 'dev-big',
    act: 3,
    title: 'Dress rehearsal',
    direction: 'Everyone, places.',
    beats: 12,
    par: 19,
    map: ['###########', '#1..A...xx#', '#.a.#..o.b#', '#2..#B###.#', '#...C..x.3#', '#.c.#.....#', '###########'],
    solution: ['RRRWRRRRRWWW', 'URURRRRRRWWW', 'LLWWWWWWWWWW'],
  },
];
