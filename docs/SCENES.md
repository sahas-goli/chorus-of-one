# Scenes

The 18 scenes in `src/levels.js`, in play order. Evidence was produced by `node tools/design/evidence.mjs` (stock solver for the free search, `tools/design/dsolve.mjs` for searches with given takes locked) and is re-checked by `tests/levels.test.js`.

## Tapes (Act III)

Under PRD 4.5 a blocked move is the same as a wait, so a role the player records never needs to flub; `--forbid-flub` on the stock solver succeeds on every solvable scene. Each Act III scene therefore declares `given` tapes: the leading roles, locked. With them locked, all six scenes are unsolvable unless a tape flubs (exhaustive search with `tools/design/dsolve.mjs`). `solution` starts with the given scripts and `par` counts their steps, as `session.steps` does. Every tape replays without a bump when left alone, except a3s5's, which the fiction says was "recorded with the doors propped open" and which bumps at its shut door.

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
| a2s4 | Coat-tails | 2 | 9 (1) | 12 | 10x4 | Tailgating, on purpose: no inner plate and no crate, so role 1 walks in and pauses in the doorway (a door cannot close on its occupant) while role 2 holds the plate, walks over and steps in on the beat role 1 steps out. | 2 endings (who takes which mark), 436 nodes, clean. Leader walking straight through: fails. Holder leaving the plate a beat early: fails. Entrances swapped (higher-numbered leader): unsolvable |
| a2s5 | Foot in the Door | 2 | 6 (0) | 9 | 10x5 | A door cannot close on something in the doorway. Shove the crate into it on the one beat it is open; role 1 pushes it through much later. | 1 ending, 113 nodes, clean. No wedge, or a mistimed one: fails |
| a2s6 | The Prop Room | 3 | 13 (1) | 21 | 9x6 | Act finale, three roles: a opens A for the b-holder, b opens the prop room, the crate comes out to replace the a-holder, and the first one in must take the deepest mark. | 1 ending, 8,399 nodes, clean. Crate strictly required: the stagehand cannot leave the prop room corridor until the crate is on the plate (wall beyond it), and every solved ending has it there |

### Act III: Improv

"Locked" columns are with the given takes held fixed.

| id | Title | Roles (given) | Beats (slack) | Par | Size | The idea | Locked: endings, nodes | Locked, no flub | Free search (if `given` is ignored) |
|---|---|---|---|---|---|---|---|---|---|
| a3s1 | Stepping on a Line | 2 (1) | 6 (0) | 8 | 8x4 | Introduction to tapes. The tape overshoots by one and your mark is across its corridor: cross in front of it (it loses a step) rather than politely behind. Player: 2 actions. | 1 ending, 104 nodes, 1 flub | unsolvable, 33 nodes | min 7 steps, clean exists |
| a3s2 | New Blocking | 3 (1) | 7 (0) | 13 | 8x6 | Flub plus "hold the door" (a1s4): one role cuts in at the corner so the tape turns down the other aisle, the other holds the plate so the echo can pass the door there. Player: 6 actions. | 1 ending, 1,041 nodes, 1 flub | unsolvable, 795 nodes | min 8 steps, clean exists |
| a3s3 | Double Duty | 3 (1) | 12 (1) | 16 | 10x6 | Flub plus crate work (a2s1): steer the crate round a corner and up the chute before the late tape gets there. The tape carries it onto the plate, is stopped short of its wrong turning and takes the right one, and the door opens for your second role. Player: 9 actions. | 1 ending, 841 nodes, 1 flub | unsolvable, 706 nodes | min 13 steps, clean exists |
| a3s4 | A Comedy of Errors | 3 (2) | 8 (0) | 17 | 9x7 | Flub plus tailgating (a2s4): cross in front of the lower tape so it reaches the plate a beat late; the door shuts on the upper tape for a beat, fixing both. Then run up behind the upper tape and slip through its doorway as it leaves, the only beat that door is passable for you. Player: 6 actions. | 1 ending, 75 nodes, 2 flubs | unsolvable, 23 nodes | min 15 steps, clean exists |
| a3s5 | Blink | 3 (1) | 8 (0) | 18 | 10x7 | Flub plus mutual holding (a1s6, a2s3): the tape needs its door shut for exactly one beat, but your partner needs the same plate held before that and you need theirs after. On, off for the one beat the tape arrives, on again. Player: 12 actions. | 1 ending, 569 nodes, 1 flub | unsolvable, 238 nodes | min 15 steps, clean exists |
| a3s6 | Curtain Call | 4 (3) | 14 (1) | 24 | 10x8 | Three tapes all miss the bow line. One crossing fixes them: cut in front of the first (which also shuts the door on the second for a beat), wait for the second to clear, leave the crate in the third's lane (it carries it onto the plate, stops on its mark and opens your door), follow on its heels and take the fourth mark. Player: 9 actions. | 1 ending, 1,173 nodes, 3 flubs | unsolvable, 217 nodes | best found 21 steps, 222,062 nodes, not exhaustive; clean exists |

"Free search" is what the stock solver finds if the tapes are ignored; it is listed only to show that the lock is what makes the flub necessary.

## Checks behind the table

- Par: for Acts I and II, `solve(level, { minSteps: true })` is exhaustive and equals `par`. For Act III, `dsolve(level, { fixed: given, minSteps: true })` is exhaustive and equals `par`.
- Stored solutions: all verify; Acts I and II are stored with zero flubs, Act III with at least one.
- Beats: "slack" is the stored beat count minus the fewest beats at which the scene is still solvable (`node tools/design/minbeats.mjs`).
- Naive lines of play that should fail are replayed in the test file ("the ideas hold").

## Rule consequences worth knowing

These are not bugs; they follow from PRD 4.3 and the solver finds them. They shaped several maps.

- **Tailgating.** A doorway stays passable for the whole beat its occupant leaves, and roles move in role order. So a lower-numbered role can stop in a doorway and a higher-numbered role can step in as it steps out, with no plate pressed. The reverse order does not work. This is now the deliberate idea of a2s4 and returns in a3s4. It also means "the last one through needs a holder" is never true by itself: a1s6 is tight enough on beats that it is unsolvable without the inner plate, and a2s6 is closed by geometry (see its row).
- **Following.** For the same reason role 2 can step into the tile role 1 leaves on the same beat, but role 1 can never follow role 2 that closely. a3s6 relies on this.
- **Self-service doors.** A plate next to the tile in front of its own door lets one actor open the door for itself. Scenes keep plates away from the approach to their own door; the one exception is the inner plate of a1s6, which only opens the way back out.
- **Crates cannot start on plates** in the map legend, so a door cannot begin a scene open. a3s4 gets a "working" door from a second tape; a3s5 uses a tape that bumps when left alone.
- **The live role's bumps are free**, so a player can lean on a key instead of timing a step. a2s4 and a3s5 are built so that leaning fails (the plate must be held, or left, on a particular beat).

## Design tools (`tools/design/`)

| File | Use |
|---|---|
| `dsolve.mjs` | The stock layered search with `fixed` scripts for leading roles; lists every distinct ending. Uses the core `step`. |
| `check.mjs` | Per-scene report: `node tools/design/check.mjs src/levels.js [id] [--endings] [--trace] [--given-only]` |
| `try.mjs` | Search or replay one scene with an ASCII film strip: `node tools/design/try.mjs a2s6 [beats=N] [script,script]` |
| `variant.mjs` | Search an ad-hoc map: `node tools/design/variant.mjs 12 "###/#1x#/###" [given,given]` |
| `minbeats.mjs` | Fewest beats at which each scene is solvable |
| `evidence.mjs` | Regenerates the numbers in this file |
