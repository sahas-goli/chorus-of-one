# Scenes

The 18 scenes in `src/levels.js`, in play order. Evidence was produced by `node tools/design/evidence.mjs` (stock solver for the free search, `tools/design/dsolve.mjs` for searches with given takes locked) and is re-checked by `tests/levels.test.js`.

## Read this first: Act III depends on `given` takes

**Under the rules in PRD section 4, no scene can require a flub.** A blocked move changes nothing, so in the final run it is identical to a wait. Any solution that contains flubs can be rewritten as a clean one by replacing each blocked move with `W`, and the player is free to record that script instead. `--forbid-flub` therefore succeeds on every solvable scene, whatever the map. The test "without the lock a flub is never required" demonstrates this on all six Act III scenes.

A flub becomes necessary only when the player cannot re-record the role that flubs. So each Act III scene carries one extra field:

```js
given: ['RRRRD'],   // scripts of the leading roles, already on tape and locked
```

The player rehearses only the remaining roles and has to change where the locked echoes end up by standing in their way, dropping a crate in their path or shutting a door on them. With the given takes locked, all six scenes are unsolvable without a flub (exhaustive search), and each given take replays cleanly when nobody interferes.

**What the interface needs to do** (no core change):
1. Start the session with `createSession(level, { recorded: def.given })`.
2. Disable "previous role" while `session.liveRole === def.given.length`.
3. Show the locked roles as locked (a padlock on their row of the beat track is enough).

`parseLevel` ignores the extra field. `solution` contains the given scripts as its first entries, so `verifySolution` and the opening-night replay work unchanged. `par` for these scenes counts the given scripts' steps too, as `session.steps` does.

**If `given` is not adopted,** Act III is still playable and its stored solutions still verify, but every scene can be solved by recording the first role differently, the hints for a3s1 no longer apply, and the "can only be solved with a flub" claim is false. The free-search minimum (column "free min") would then be the honest par.

## The scenes

Sizes include the border wall. "Endings" is the solver's count of distinct solved final layouts (capped at 200). All searches are exhaustive unless marked.

### Act I: Rehearsal

| id | Title | Roles | Beats (slack) | Par | Size | The idea | Evidence |
|---|---|---|---|---|---|---|---|
| a1s1 | Enter, Stage Left | 1 | 4 (0) | 4 | 6x4 | Walk to the mark. | 1 ending, 11 nodes, clean |
| a1s2 | Hold for Applause | 1 | 7 (1) | 6 | 7x6 | Beats are a budget: the long way round does not fit; arrive, then hold. | 1 ending, 39 nodes, clean |
| a1s3 | Upstage First | 2 | 7 (1) | 11 | 8x5 | Takes, and planning for the next one: two marks in a dead end, so the first role in must take the far one. | 1 ending, 237 nodes, clean. Near mark first: fails |
| a1s4 | The Butler Holds the Door | 2 | 5 (1) | 7 | 8x4 | Stand on the plate for the other role, then leave it for your own mark. | 2 endings (either role may be the butler), 345 nodes, clean. Never leaving: fails |
| a1s5 | As If It Were Open | 2 | 5 (1) | 6 | 10x4 | The order question: role 1 is the one who needs the door, and role 2 is the only one who can open it. Record walking into the shut door; a take stores what you try. | 1 ending, 202 nodes, clean. Swapping jobs is impossible; a second role that walks over the plate without holding fails |
| a1s6 | After You | 2 | 8 (0) | 11 | 8x5 | Act finale: hold the door from outside, then have it held for you from inside. | 2 endings (who takes which mark), 585 nodes, clean. Without the inner plate: unsolvable |

### Act II: Props

| id | Title | Roles | Beats (slack) | Par | Size | The idea | Evidence |
|---|---|---|---|---|---|---|---|
| a2s1 | Props | 1 | 12 (2) | 10 | 7x5 | A crate holds a plate down; getting it there takes two pushes round a corner. | 1 ending, 770 nodes, clean |
| a2s2 | Pass the Prop | 2 | 7 (2) | 7 | 7x6 | The crate blocks the corridor and one pusher can only shove it onto a mark. One role brings it to the junction, the other pushes it down the side passage. | 4 endings (same idea, marks and timing vary), 1,355 nodes, clean. Pushing straight through: fails |
| a2s3 | Leapfrog | 2 | 9 (2) | 9 | 8x5 | Two colours interlock: a opens for B's holder, who opens for a's holder, who opens again. | 1 ending, 505 nodes, clean |
| a2s4 | On Her Heels | 2 | 5 (0) | 9 | 8x6 | Role 1 needs every beat for her own walk, so the plate is pressed only as she passes. Let her by, then be directly behind her. | 1 ending, 79 nodes, clean. Following a beat late: fails. Her stopping on the plate: fails |
| a2s5 | Foot in the Door | 2 | 6 (0) | 9 | 10x5 | A door cannot close on something in the doorway. Shove the crate into it on the one beat it is open; role 1 pushes it through much later. | 1 ending, 113 nodes, clean. No wedge, or a mistimed one: fails |
| a2s6 | The Prop Room | 3 | 13 (1) | 21 | 9x6 | Act finale, three roles: a opens A for the b-holder, b opens the prop room, the crate comes out to replace the a-holder, and the first one in must take the deepest mark. | 4 endings, 24,098 nodes, clean. Par solution ends with the crate on the plate |

### Act III: Improv

"Locked" columns are with the given takes held fixed.

| id | Title | Roles (given) | Beats (slack) | Par | Size | The idea | Locked: endings, nodes | Locked, no flub | Free search (if `given` is ignored) |
|---|---|---|---|---|---|---|---|---|---|
| a3s1 | Stepping on a Line | 2 (1) | 5 (0) | 8 | 7x5 | The tape overshoots by one. Step into its path for exactly one beat and step back out: it loses that step. Two beats is one too many. | 1 ending, 57 nodes, 1 flub | unsolvable, 26 nodes | min 5 steps, clean exists |
| a3s2 | Prop in the Aisle | 2 (1) | 5 (1) | 7 | 7x4 | The tape turns down the wrong aisle. The crate sits between you and the corner, so push it there: the tape bumps it, misses its turn and carries on along the upper aisle. Must be done before the tape arrives. | 1 ending, 92 nodes, 1 flub | unsolvable, 50 nodes | min 4 steps, clean exists |
| a3s3 | Double Duty | 2 (1) | 6 (0) | 10 | 8x5 | The tape ends on the plate, one past its mark. Drop the crate in its lane: the tape pushes it onto the plate, is stopped on its mark, and the door opens a beat early for you. | 1 ending, 45 nodes, 1 flub | unsolvable, 42 nodes | min 9 steps, clean exists |
| a3s4 | A Comedy of Errors | 3 (2) | 6 (0) | 12 | 8x7 | Two tapes, both a step long; one crosses the plate just as the other reaches the door. Cross in front of the first: it arrives a beat late, so the door closes on the second for one beat. One block, two flubs, both fixed. | 1 ending, 125 nodes, 2 flubs | unsolvable, 40 nodes | min 10 steps, clean exists |
| a3s5 | New Blocking | 3 (1) | 7 (0) | 13 | 8x6 | Cutting one step sends the tape down the other aisle, which has a door in it. One role cuts in at the corner, the other holds the plate for the echo. | 1 ending, 1,041 nodes, 1 flub | unsolvable, 795 nodes | min 8 steps, clean exists |
| a3s6 | Curtain Call | 4 (3) | 14 (1) | 24 | 10x8 | The whole company is on tape and all three miss the bow line. One crossing fixes them: cut in front of the first (which also shuts the door on the second for a beat), wait for the second to clear, leave the crate in the third's lane (it carries it onto the plate, stops on its mark and opens your door), follow on its heels and take the fourth mark. | 1 ending, 1,173 nodes, 3 flubs | unsolvable, 217 nodes | best found 21 steps, 222,062 nodes, not exhaustive; clean exists |

## Checks behind the table

- Par: for Acts I and II, `solve(level, { minSteps: true })` is exhaustive and equals `par`. For Act III, `dsolve(level, { fixed: given, minSteps: true })` is exhaustive and equals `par`.
- Stored solutions: all verify; Acts I and II are stored with zero flubs, Act III with at least one.
- Beats: "slack" is the stored beat count minus the fewest beats at which the scene is still solvable (`node tools/design/minbeats.mjs`).
- Naive lines of play that should fail are replayed in the test file ("the ideas hold").

## Rule consequences worth knowing

These are not bugs; they follow from PRD 4.3 and the solver finds them. They shaped several maps.

- **Tailgating.** A doorway stays passable for the whole beat its occupant leaves, and roles move in role order. So a lower-numbered role can stop in a doorway and a higher-numbered role can step in as it steps out, with no plate pressed. The reverse order does not work. Any "the last one through needs a holder" design leaks if the beat count allows this. a1s6 was checked against it: at 8 beats it is unsolvable without the inner plate. a2s6 is not proof against it: with the crate deleted from the map the scene is still solvable in 12 beats by tailgating. In the real map the crate stands in the stagehand's only way out and has to be pushed along the corridor anyway, so parking it on the plate is the natural line and the par line.
- **Following.** For the same reason role 2 can step into the tile role 1 leaves on the same beat, but role 1 can never follow role 2 that closely. a2s4 and a3s6 rely on this.
- **Self-service doors.** A plate next to the tile in front of its own door lets one actor open the door for itself. Scenes keep plates away from the approach to their own door; the one exception is the inner plate of a1s6, which only opens the way back out.
- **Crates cannot start on plates** in the map legend, so a door cannot begin a scene open. a3s4 gets an initially "working" door from a second given take instead.
- **The live role's bumps are free.** In a2s4 holding Up through the whole take works, because the bump against the passing echo costs nothing. The decision in that scene is made in take 1.

## Design tools (`tools/design/`)

| File | Use |
|---|---|
| `dsolve.mjs` | The stock layered search with `fixed` scripts for leading roles; lists every distinct ending. Uses the core `step`. |
| `check.mjs` | Per-scene report: `node tools/design/check.mjs src/levels.js [id] [--endings] [--trace] [--given-only]` |
| `try.mjs` | Search or replay one scene with an ASCII film strip: `node tools/design/try.mjs a2s6 [beats=N] [script,script]` |
| `variant.mjs` | Search an ad-hoc map: `node tools/design/variant.mjs 12 "###/#1x#/###" [given,given]` |
| `minbeats.mjs` | Fewest beats at which each scene is solvable |
| `evidence.mjs` | Regenerates the numbers in this file |
