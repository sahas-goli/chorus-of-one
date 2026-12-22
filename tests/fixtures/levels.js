/** Tiny hand-made scenes used by the unit tests and as examples for tools/search.mjs. */

/** One role walks two tiles to its mark. */
export const solo = {
  id: 'solo',
  act: 1,
  title: 'Enter, stage left',
  direction: 'Walk to your mark.',
  beats: 4,
  par: 2,
  map: ['#####', '#1.x#', '#####'],
  solution: ['RRWW'],
};

/** Two roles, two marks, no obstacles. */
export const duet = {
  id: 'duet',
  act: 1,
  title: 'Side by side',
  direction: 'Both of you, to your marks.',
  beats: 4,
  par: 4,
  map: ['#####', '#1.x#', '#2.x#', '#####'],
  solution: ['RRWW', 'RRWW'],
};

/** Role 2 holds a plate so that role 1, recorded earlier, can pass the door. */
export const door = {
  id: 'door',
  act: 1,
  title: 'Hold the door',
  direction: 'Someone has to stand on the plate.',
  beats: 5,
  par: 5,
  map: ['#######', '#1.A.x#', '#2a####', '#######'],
  solution: ['RRRRW', 'RWWWW'],
};

/** One role parks a crate on the plate, then walks through the door. */
export const crateDoor = {
  id: 'crate-door',
  act: 2,
  title: 'Props',
  direction: 'Let the crate do the standing.',
  beats: 6,
  par: 6,
  map: ['########', '#1o.a###', '#....Ax#', '########'],
  solution: ['RRDRRR'],
};

/** The mark cannot be reached: no solution exists. */
export const walledOff = {
  id: 'walled-off',
  act: 1,
  title: 'No way through',
  direction: 'There is no door.',
  beats: 4,
  par: 0,
  map: ['#####', '#1#x#', '#####'],
};

/** Three roles: role 3 holds door B for role 2, who holds door A for role 1. */
export const relay = {
  id: 'relay',
  act: 3,
  title: 'Pass it on',
  direction: 'Everyone holds a door for someone.',
  beats: 6,
  par: 8,
  map: ['#########', '#1.A.x###', '#########', '#2.Ba####', '#########', '#3b######'],
  solution: ['RWWRRR', 'RRRWWW', 'RWWWWW'],
};
