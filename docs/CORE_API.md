# Core API (as built)

`src/core/` is pure logic with no browser or Node APIs.

## level.js
- `parseLevel(def) -> Level` (frozen). Adds `plates: [x,y,colour][]`, `doors: [x,y,colour][]`, `solution: string[]|null`, `given: string[]`; `par` is null if absent. Rejects more marks than roles.
- `given` (PRD 4.5, tapes) is validated here and nowhere else: it must be an array of fewer scripts than the scene has roles (one role is left to play), each exactly `beats` actions of U, D, L, R, W. A malformed `given` throws; an absent one is `[]`.
- `tileAt(level,x,y)`, `isPlate(tile)`, `isDoor(tile)`, `isScript(s)`, `COLOURS`.

## sim.js
- `initialState(level, liveRole)`
- `step(level, state, actions, liveRole = lastActor) -> {state, events}`
- `runTake(level, scripts) -> {states, events, flubs}` (the last script is live and may be partial)
- `isSolved(level, state, rolesOnStage)`, `verifySolution(level, scripts) -> {solved, flubs, steps}`
- `isDoorOpen(level, state, x, y)`, `totalFlubs(state)`, `countSteps(scripts)`, `ACTIONS`, `WAIT`
- Events:
  - `{type:'move'|'bump'|'flub', role, action, from:[x,y], to:[x,y]}`
  - `{type:'push', role, action, crate, from, to}`, emitted before its `move`
  - `{type:'door', colour, open}`

## session.js
- `createSession(level, saved?: {recorded?, live?})`. The session starts from `level.given`: the taped roles are recorded and the first role without a tape is live. A restored `saved.recorded` must begin with the scene's taped scripts, or it throws.
- The session owns the tape lock: `previousRole()` returns false once only taped roles come before the live one, so a tape can never be discarded or re-recorded. `retake()` and `undo()` only ever touch the live take.
- `act(a) -> Event[]|null`, `undo() -> bool`, `hold() -> Event[][]`, `retake()`, `previousRole() -> bool`, `nextTake() -> bool`
- Getters: `level, locked` (number of taped roles)`, liveRole, beat, state, states, events, lastEvents, recorded, live, status, canAdvance, flubs, steps, ribbons`
- `ribbons` is `{clean, brisk}` or `{improv: true, brisk}`, null until solved.
- `computeRibbons(level, flubs, steps)`
- `replayFrames(level, scripts) -> {states, events, flubs, steps, solved, ribbons}`

## Rule details settled during the build
- Scripts record the attempted action, bumps included.
- `state.openDoors` is the plate state after the beat, so it says which doors are open during the next beat.
- An occupied doorway holds only that door tile open (render with `isDoorOpen`), and it stays passable for the whole beat its holder leaves.
- A blocked replaying role emits `flub` instead of `bump`. In the final run the last role is live, so its bumps are not flubs.

## tools/solver.mjs
- `solve(level, {maxNodes?, minSteps?, flub?: 'any'|'require'|'forbid', count?}) -> {solved, scripts, flubs, steps, nodes, exhaustive, endings}`
- Command line: `node tools/search.mjs <levels file> <scene id> [--min-steps] [--count N] [--max-nodes N] [--require-flub|--forbid-flub]`
