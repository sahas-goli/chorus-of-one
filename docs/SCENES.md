# Scenes

The 20 scenes in `src/levels.js`, in play order (acts of 6, 6 and 8). `src/levels.js` is generated: edit `tools/design/draft.mjs` and run `node tools/design/build.mjs`, which assigns ids from position, searches each scene exhaustively and stores the fewest-step solution and its count as `solution` and `par`. Everything below is re-checked by `tests/levels.test.js`.

Columns: **Player** is the non-wait key presses in the par solution, tapes excluded (217 in total; it was 157). **Slack** is the stored beat count minus the fewest beats at which the scene is still solvable. **Endings** is the number of distinct solved final layouts found by exhaustive search (tapes locked in Act III). Sizes include the border wall. Roles are The Lead (1), The Rival (2), The Fool (3) and The Queen (4).

## Act I: Rehearsal

| id | Title | Roles | Beats (slack) | Par | Player | Size | Endings | The idea |
|---|---|---|---|---|---|---|---|---|
| a1s1 | Enter, Stage Left | 1 | 7 (1) | 6 | 6 | 7x6 | 1 | Moving, the beat budget and Hold in one screen: the long way round does not fit. |
| a1s2 | The Butler Holds the Door | 2 | 5 (1) | 7 | 7 | 8x4 | 2 | The hook, on the second screen: stand on a plate so that your next take can walk through, then leave for your own mark. Never leaving fails. |
| a1s3 | Upstage First | 2 | 7 (1) | 11 | 11 | 8x5 | 1 | Take 1 has to plan for take 2: two marks in a dead end, so the first one in takes the far one. |
| a1s4 | As If It Were Open | 2 | 5 (1) | 6 | 6 | 10x4 | 1 | The Lead needs a door only The Rival can open: record walking into it shut. A Rival who walks over the plate without holding fails. |
| a1s5 | Stage Door | 2 | 8 (1) | 10 | 10 | 9x5 | 1 | New. Introduces the doorway rule on its own: two doors back to back, one holder for both plates, so the walker has to wait inside the first doorway while the holder changes plates. |
| a1s6 | After You | 2 | 8 (0) | 11 | 11 | 8x5 | 2 | Act finale: hold from outside, then be held for from inside. Unsolvable without the inner plate. |

## Act II: Props

| id | Title | Roles | Beats (slack) | Par | Player | Size | Endings | The idea |
|---|---|---|---|---|---|---|---|---|
| a2s1 | Pass the Prop | 2 | 7 (2) | 7 | 7 | 7x6 | 4 | Crates arrive inside a two-take idea: one role brings the crate to the junction, the other pushes it down the side passage. Pushing it straight through parks it on a mark. |
| a2s2 | The Doorstop | 2 | 11 (1) | 15 | 15 | 8x4 | 2 | New. Crate as plate weight, in two takes: The Lead holds the door from outside, The Rival pushes the crate out through it onto the second plate, and both go in. Pushing the crate back in instead would park it on a mark. Every ending has the crate on a plate. |
| a2s3 | Standing Room | 2 | 13 (1) | 17 | 17 | 8x6 | 1 | New, replaces Leapfrog. Two colours, one crate: it can go on either plate, and the right one is the door that is needed twice. The Lead is the one left outside, so nobody can tailgate. |
| a2s4 | Coat-tails | 2 | 9 (1) | 12 | 12 | 10x4 | 2 | Tailgating on purpose, after a1s5 has shown the doorway rule: The Lead pauses in the doorway, The Rival holds the plate, walks over and steps in as The Lead steps out. Unsolvable with the entrances swapped. The hint states the role-order rule. |
| a2s5 | Foot in the Door | 2 | 7 (1) | 9 | 9 | 10x5 | 1 | The doorway rule with a crate: wedge it in the doorway on the one beat the door is open; The Lead pushes it through later. Now has a spare beat. |
| a2s6 | The Prop Room | 3 | 13 (1) | 21 | 21 | 9x6 | 1 | Act finale, three roles: a2s2's idea with one more link (a second colour unlocks the prop room). Crate strictly required. |

## Act III: Tapes

Every scene here is unsolvable unless a tape flubs (exhaustive, tapes locked; node counts in the last column), and every scene has one spare beat. The player records two roles in six of the seven scenes after the introduction.

| id | Title | Roles (on tape) | Beats (slack) | Par | Player | Size | Endings | The idea | No-flub search |
|---|---|---|---|---|---|---|---|---|---|
| a3s1 | Stepping on a Line | 2 (1) | 7 (1) | 10 | 4 | 9x3 | 1 | Introduction. The tape overshoots and your mark is across its corridor: step in ahead of it and keep moving (it loses one step) or follow it (nothing changes). The text no longer says which. | unsolvable, 36 nodes |
| a3s2 | New Blocking | 3 (1) | 8 (1) | 13 | 6 | 8x6 | 1 | Flub plus holding a door (a1s2): one role cuts in at the corner so the tape turns down the other aisle, the other holds the plate so the tape can pass the door there. | unsolvable, 1,028 |
| a3s3 | Double Duty | 3 (1) | 15 (1) | 20 | 13 | 11x6 | 1 | Flub plus crate work and mutual help: get the crate round the corner and up the chute ahead of the tape, which carries it onto the plate and is turned onto its mark; that opens The Fool's door, and The Fool's plate then opens The Rival's. The tape now enters a beat later, so the chute is less tight. | unsolvable, 1,273 |
| a3s4 | A Comedy of Errors | 4 (2) | 10 (1) | 25 | 14 | 9x8 | 1 | Now two roles to record. One of you crosses in front of the lower tape: it reaches the plate late, the door shuts on the upper tape for a beat, and both tapes are fixed. Then both of you go through that door in a line on the upper tape's coat-tails (a2s4), the second waiting for the lower tape to pass first. | unsolvable, 993 |
| a3s5 | Blink | 3 (1) | 9 (1) | 18 | 12 | 10x7 | 1 | Flub plus mutual holding (a1s6): the tape needs its door shut for one beat, your partner needs the same plate held before that, and you need theirs afterwards. | unsolvable, 408 |
| a3s6 | In the Way | 3 (1) | 9 (1) | 15 | 9 | 11x8 | 1 | New. The plate lies in the tape's path. Standing on it stops the tape for a beat and opens the first of two doors for your partner; the delayed tape then treads on it and opens the second. Your partner's plate lets you out. | unsolvable, 596 |
| a3s7 | Standing In | 3 (1) | 10 (1) | 18 | 14 | 10x5 | 2 | New. Two doors in a row defeat tailgating and nobody can stay on the plate, but the tape walks over it: block its next step and the rest of its script runs into walls, leaving it parked there. First one through takes the far mark (a1s3). | unsolvable, 276 |
| a3s8 | Curtain Call | 4 (2) | 13 (1) | 23 | 13 | 10x8 | 6 | Finale, two tapes and two roles to record, four in a bow line. The Fool cuts in front of the first tape (which also shuts the door on the second), holds a plate while The Queen steps into her doorway and waits there (a1s5), and leaves the crate in her lane; she pushes it into the pit, which opens The Fool's door (recorded shut, a1s4). Other endings swap who bows where, or have one of you dip onto the pit plate while the other waits in the doorway. All need both tapes to flub. | unsolvable, 3,138 |

## Ribbons and par

`par` is the exhaustive fewest non-wait actions (tapes included in Act III; the stock solver for Acts I and II, `dsolve` with tapes locked for Act III). The builder sets `par: null` when the player's part of the par solution has no wait in it, since then no solve can cost more. That is true of no scene at present: every par line has at least one spare beat, and a spare beat can always be spent on a bump or a detour, so a slower solve exists everywhere.

## Rule consequences that shaped the maps

- **A blocked move is a wait** (PRD 4.5), so only roles on tape can be made to matter by flubbing. The test "without the lock" shows it on every Act III scene.
- **Tailgating.** A doorway stays passable for the beat its occupant leaves and roles move in order, so a higher-numbered role can step in as a lower-numbered one steps out. Taught in a1s5 (doorway) and a2s4 (order); used in a3s4; defeated on purpose in a1s6 (beats), a2s3 (the one left outside is the lower-numbered role), a2s6 (the crate has to reach the plate before The Fool can get out) and a3s7 (two doors).
- **Crates cannot start on plates** in the legend, so no door starts open. a3s4 gets a working door from a second tape; a3s5's tape is the one tape that bumps when left alone, and its direction says it was recorded with the doors propped open.
- **The live role's bumps are free**, so a player can lean on a key against an echo instead of timing a step. a2s4 is built so that leaning fails.

## QA findings addressed here

| Finding | What changed |
|---|---|
| Hook too late (recommendation 1) | A two-role scene is the second screen; movement and the beat budget are one scene. |
| F03 play time | 157 to 217 player key presses, through four new scenes and three extended ones. Still short of an hour; the PRD claim should be lowered. |
| F04 single-line timing | Every Act III scene has a spare beat. Endings are still 1 in six of eight: the tapes fix the timing, so slack does not add solutions there. |
| F13 ribbons | `par: null` supported where no slower solve exists (none at present). |
| F23, F24 wording | "mark", "crate" and "on tape" only; role names instead of pronouns; a3s1 no longer states its answer. A test guards the wording. |
| Filler and duplicates | a2s1 Props, a2s3 Leapfrog and the old a3s1 are gone; On Her Heels and the three-tape Curtain Call were dropped earlier or folded into other scenes. |
| Act II jumps | Doorway rule introduced in a1s5 before a2s4; a2s5 has a spare beat; a2s6's idea is split with a2s2. |

## Design tools (`tools/design/`)

| File | Use |
|---|---|
| `draft.mjs`, `build.mjs` | Scene drafts and the builder that writes `src/levels.js` |
| `dsolve.mjs` | The stock layered search with `fixed` scripts for the roles on tape; lists every distinct ending |
| `check.mjs` | Per-scene report: `node tools/design/check.mjs src/levels.js [id] [--endings] [--trace] [--given-only]` |
| `try.mjs` | Search or replay one scene as an ASCII film strip: `node tools/design/try.mjs a2s6 [beats=N] [script,script]` |
| `variant.mjs` | Search an ad-hoc map: `node tools/design/variant.mjs 12 "###/#1x#/###" [tape,tape]` |
| `minbeats.mjs` | Fewest beats at which each scene is solvable |
