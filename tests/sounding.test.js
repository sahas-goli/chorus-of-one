// Outside review of the music, finding 1: what is written on each beat was in harmony, but old
// notes rang on into the next chord. Here whole takes and the replay are played through the
// real flow and the real band, and every overlap is measured (fixtures/sounding.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseLevel } from '../src/core/level.js';
import { LEVELS } from '../src/levels.js';
import { pulseOf } from '../src/ui/score.js';
import { soundOf } from './fixtures/sounding.js';

describe('no note rings on into a chord it does not belong to', () => {
  // The same "random" takes every time.
  let seed = 7;
  const any = (actions) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return actions[Math.floor((seed / 2 ** 32) * actions.length)];
  };

  for (const ms of [75, 135, 340, 600, 2000, 'tempo']) {
    test(`all 24 scenes, ${ms === 'tempo' ? 'in tempo' : `${ms} ms from press to press`}`, () => {
      for (const def of LEVELS) {
        const level = parseLevel(def);
        const own = def.solution.slice(level.given.length);
        const pace = ms === 'tempo' ? { ms: pulseOf(level.act), tempo: true } : { ms };
        for (const scripts of [own, own.map((script) => Array.from(script, () => any('UDLRWW')).join(''))]) {
          const { clashes, night, solved, notes } = soundOf({ level, scripts, ...pace });
          assert.deepEqual(clashes, [], `${def.id} ${scripts.join(' / ')}`);
          if (scripts === own) assert.ok(solved && night && notes > level.beats, 'the whole scene was heard, and its replay');
        }
      }
    });
  }
});
