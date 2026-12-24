# Core API (as built)

`src/core/` is pure logic with no browser or Node APIs.

## level.js
- `parseLevel(def) -> Level` (frozen). Adds `plates: [x,y,colour][]`, `doors: [x,y,colour][]`, `solution: string[]|null`, `given: string[]`; `par` is null if absent. Rejects more marks than roles.
- `given` (PRD 4.5, tapes) is validated here and nowhere else: it must be an array of fewer scripts than the scene has roles (one role is left to play), each exactly `beats` actions of U, D, L, R, W. A malformed `given` throws; an absent one is `[]`.
- `tileAt(level,x,y)`, `isPlate(tile)`, `isDoor(tile)`, `isScript(s)`, `COLOURS`.

## sim.js
- `initialState(level, liveRole)`
- `step(level, state, actions, liveRole = lastActor) -> {state, events}`
- `runTake(level, scripts, live = scripts.length - 1, wholeCast = false) -> {states, events, flubs}` (with `wholeCast` every blocked move is a flub, the live role's too: the session passes true when every role of the scene is on stage; the live script may be partial; it is the last one unless `live` names an earlier role, which is how an amended take is run: every role in `scripts` is on stage and they still act in role order)
- `isSolved(level, state, rolesOnStage)`, `verifySolution(level, scripts) -> {solved, flubs, steps}`
- `isDoorOpen(level, state, x, y)`, `totalFlubs(state)`, `countSteps(scripts)`, `ACTIONS`, `WAIT`
- Events:
  - `{type:'move'|'bump'|'flub', role, action, from:[x,y], to:[x,y]}`
  - `{type:'push', role, action, crate, from, to}`, emitted before its `move`
  - `{type:'door', colour, open}`

## session.js
- `createSession(level, saved?: {recorded?, live?, amend?})`. The session starts from `level.given`: the taped roles are recorded and the first role without a tape is live. A restored `saved.recorded` must begin with the scene's taped scripts, or it throws. `saved.amend` is the role being re-recorded when the rehearsal stopped in an amended take; it must be a recorded role that is not on tape, and `saved.recorded` may then hold a script for every role. `saved.pending` is the unfinished take of the next role that was set aside for the amendment (allowed only while amending with a role still to record, and shorter than the scene). `saved.marks` (`{recorded, live, pending}`, lists that run along those scripts) are notes the caller kept about each beat.
- `note(mark)` keeps a note about the beat just played, `marksOf(role)` gives the notes of a role's take as it stands, and the getter `marks` gives them all in the shape `saved.marks` takes. A note belongs to its beat: it is undone, set aside, brought back and recorded with it, and a wait that `hold()` fills in has none (null). The rules never read them; "Play in tempo" keeps there how a press sat on the pulse.
- The session owns the tape lock: `previousRole()` returns false once only taped roles come before the live one, so a tape can never be discarded or re-recorded. `retake()` and `undo()` only ever touch the live take.
- `act(a) -> Event[]|null`, `undo() -> bool`, `hold() -> Event[][]`, `retake()`, `previousRole() -> bool`, `nextTake() -> bool`
- Amending one take (PRD 4.4): `canAmend(role) -> bool`, `amend(role) -> bool`, `cancelAmend() -> bool`.
  - `amend(role)` makes a recorded role live again at beat 0. Every other recorded role replays, the later ones too. A take in hand that has reached its curtain is kept as that role's script; an unfinished take of a role that had no script is set aside; an unfinished amendment is dropped.
  - While a role is being amended, `recorded` still holds its earlier take at that role's index, `scripts` gives every script as it stands with the live one in its role's place, `liveRole` and `amending` are that role, and `previousRole()` returns false.
  - At the curtain of an amended take: if a role still has no script, `canAdvance` is true and `nextTake()` puts the new script in place and makes that role live at beat 0. If every role has a script the status is `solved` or `curtain` as after the last role.
  - `cancelAmend()` keeps the earlier take and goes back to the first role with no script (beat 0), or to the curtain of the last role when every role has one.
- Getters: `level, locked` (number of taped roles)`, liveRole, amending` (a role, or null)`, pending` (the set-aside take, or '')`, wholeCast, beat, state, states, events, lastEvents, recorded, live, scripts, status, canAdvance, flubs, steps, ribbons`
- `ribbons` is `{clean, brisk}` or `{improv: true, brisk}`, null until solved. It is judged on `scripts` run as opening night runs them (the whole cast on stage, every blocked move a flub), so it is the same whichever role was recorded last. `flubs` is the count in the take as it stands: the live role's blocked moves are bumps until the whole cast is on stage, and flubs from then on, so a solved take's count is the final one.
- `computeRibbons(level, flubs, steps)`
- `replayFrames(level, scripts) -> {states, events, flubs, steps, solved, ribbons}`

## Rule details settled during the build
- Scripts record the attempted action, bumps included.
- `state.openDoors` is the plate state after the beat, so it says which doors are open during the next beat.
- An occupied doorway holds only that door tile open (render with `isDoorOpen`), and it stays passable for the whole beat its holder leaves.
- A blocked replaying role emits `flub` instead of `bump`. So does the live role once every role of the scene is on stage; `replayFrames` and `verifySolution` count that way too. `amend(role)` in the middle of a role's first take sets that take aside (`pending`); `nextTake()` after the amended take and `cancelAmend()` make it live again.

## tools/solver.mjs
- `solve(level, {maxNodes?, minSteps?, flub?: 'any'|'require'|'forbid', count?}) -> {solved, scripts, flubs, steps, nodes, exhaustive, endings}`
- Command line: `node tools/search.mjs <levels file> <scene id> [--min-steps] [--count N] [--max-nodes N] [--require-flub|--forbid-flub]`
