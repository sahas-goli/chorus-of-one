# Scenes

The 20 scenes in `src/levels.js`, in play order (acts of 6, 6 and 8). `src/levels.js` is generated: edit `tools/design/draft.mjs` and run `node tools/design/build.mjs`, which assigns ids from position, searches each scene exhaustively and stores the fewest-step solution as `solution` and its count as `par` (or `par: null`; see "Ribbons and par"). Everything below is re-checked by `tests/levels.test.js`.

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

`par` is the exhaustive fewest non-wait actions (tapes included in Act III; the stock solver for Acts I and II, `dsolve` with tapes locked for Act III). A non-wait action is counted whether or not it gets anywhere: scripts record what was tried, so a step into a wall costs the same as a step onto a free tile. The play screen counts the same thing and calls it "Moves" (it used to say "Steps", which a bump is not); the stored solutions contain no wasted bumps, so they are at par either way.

A scene keeps its par, and with it the Brisk ribbon, only where par can be missed without throwing a move away; elsewhere the builder writes `par: null` and the scene offers one ribbon (QA finding F13).

- **Acts I and II** keep par when the par line has a spare beat, which all twelve have: the player sets the timing, so the spare beat can go on a detour or a bump.
- **Act III** keeps par only when some other solved ending costs more moves than the best one. The tapes fix the timing there, so within one ending the only way to spend more is to waste a move on purpose. Seven scenes have a single cost (a3s7 has two endings, both 18) and so have `par: null`: they show no par and offer Improv alone. The finale, a3s8, has six endings costing 23, 23, 25, 27, 29 and 29, so Brisk is a real choice there and it keeps both ribbons.

The Par column of the Act III table above is the fewest moves found, tapes included, whether or not it is stored as `par`. Ribbons on offer: 13 scenes x 2 + 7 scenes x 1 = 33.

## Nudges and skipping

Stage directions in Act I may say who does what, because that act teaches the rules. From Act II on a direction sets the scene and states the goal and stops there (fourth review, 2026-12-22): the idea is left for the player to find, and the nudges carry the hints.

Every scene has `nudge` and `nudge2` in `tools/design/draft.mjs` (the builder copies them to `src/levels.js`). The first points at the idea without naming who does what (in Acts II and III); the second says who does what, and stops short of listing key presses (the first scene excepted, where the route is the whole puzzle). They never name a key, so they read the same on touch screens, and they keep to the house wording (no "tape" before Act III, role names instead of pronouns).

Nudges are claims about the scene, so `tests/levels.test.js` ("nudges (PRD 4.7)") checks each one against the stored solution: who is first through a door, which beat a tape flubs on, where the crate ends, how many steps a role needs, and so on. Change a map and the nudge that no longer holds fails a test.

The interface offers the first nudge after two failed curtains in a scene and "Skip scene" after four (PRD 4.7). Two scenes also have `hintTouch`, a twin of a hint that names keys (a1s1, a1s3), shown when the player is on a touch screen.

| id | Nudge | Stronger nudge |
|---|---|---|
| a1s1 | Count the steps before you set off. One way round to the mark is six steps and the other is eight, and the take is seven beats long. | Go round by the right-hand side: two steps right, two down, two left. Then hold. |
| a1s2 | The Lead cannot stay on the plate to the end: the mark on the left is two steps away. Hold the plate just long enough, and have The Rival ready to go through at once. | The Lead steps onto the plate, waits there one beat, then walks left to the mark. The Rival steps into the doorway while The Lead is waiting on the plate. |
| a1s3 | The Lead starts nearer the wing, so The Lead goes in first, all the way down to the lower mark. The Rival follows and stops on the upper one. | The Rival needs six steps and the take is seven beats, so there is one beat to spare and no more. The Lead needs only five, so keep The Lead moving and out of the corridor. |
| a1s4 | As The Lead, walk up to the shut door and keep walking as if it were open. Then, as The Rival, be standing on the plate when The Lead tries the door. | The plate is one step from where The Rival starts, and the mark one step beyond it. Count the beat on which The Rival stands on the plate: The Lead steps into the doorway on the next one. |
| a1s5 | The Lead works both plates, one after the other. The Rival steps into the first doorway while The Lead is on the first plate, and then waits in it: the door cannot close. | It is three steps from the first plate to the second. The Rival stays in the first doorway until The Lead is standing on the second plate, then steps straight into the second doorway. |
| a1s6 | The Lead holds the outside plate first, so The Rival is the first one in. Once inside, The Rival stands on the inside plate to let The Lead through. | The Lead has no beat to spare: two steps to the outside plate, then straight back and in. The Rival leaves the inside plate for the lower mark only as The Lead steps into the doorway. |
| a2s1 | A crate goes only the way it is pushed, and one pusher cannot take it round a corner. Look for a tile beyond the marks where it would be in nobody's way. | The Lead pushes the crate along to the junction before The Rival gets there. The Rival, coming down from above, pushes it down twice, beyond the lower mark, and stops on that mark. The Lead walks on to the other. |
| a2s2 | Whoever stands on a plate has to leave it to reach a mark, and then the door shuts. One thing in this scene could sit on a plate and never need to leave. | The Lead holds the upper plate. The Rival gets behind the crate, round by the right, and pushes it left three times: through the door and onto the lower plate. The Lead goes inside last, once the crate is there. |
| a2s3 | Ask which door both roles have to pass and which door only one of them does. The crate belongs on the plate for the door that is needed twice. | Both roles use the left-hand door, so the crate goes on the blue circle plate. The Lead holds the green triangle plate until The Rival steps into the second doorway, then walks round and in. |
| a2s4 | A door cannot close on someone standing in it, however long they stand. So the one on the plate need not be the one who keeps the door open. | The Rival opens the door from the plate and The Lead waits in the doorway. The Rival walks up behind. The Lead steps out only when The Rival is on the tile beside the door, and The Rival steps in on that same beat. |
| a2s5 | The door opens for a moment, far too early for anyone to walk through. But a door cannot close on something standing in it, and that something need not be an actor. | The Lead walks straight over the plate. The Rival waits two beats, then pushes the crate down into the doorway while it is open, goes back up and steps across to the upper mark. The Lead pushes the crate on through. |
| a2s6 | A chain of three: each role opens something for the next. Ask who can reach a plate at the start, and what could take that role's place on it later. | The Lead's plate lets The Rival down, and The Rival's plate unlocks the prop room. The Lead steps off on the very beat The Fool pushes the crate onto that plate. The Rival moves along the marks to make room. |
| a3s1 | The tape ends one tile past its mark, so it only has to lose a single step. It loses one whenever somebody is standing on the tile it wants. | Go up into the corridor on your very first beat: the tape is then right behind you and loses its next step. Keep ahead of it to your mark, and it stops one tile short of where it used to. |
| a3s2 | A tape that loses a step does everything after it one tile short. Look at where this one turns down, and at the aisle it ought to be turning into. | The Rival goes up and stands at the corner where the tape would have turned, and steps on to the mark beyond at the end. The Fool is on the plate when the tape reaches the door. |
| a3s3 | The tape has to lose exactly one step. A tape will push a crate that is in its way, and a crate that comes up against a wall stops whoever is pushing it. | The Rival walks round the crate and pushes it up the chute into the top corridor before the tape gets there. The crate ends on the plate: that opens The Fool's door, and The Fool's plate opens The Rival's. |
| a3s4 | One stumble is enough. Watch what the lower tape does for the upper one, and ask what becomes of them both if the lower tape runs a beat late. | The Fool steps into the lower corridor right in front of the tape, then carries on up. The door is passed on coat-tails: The Fool behind the upper tape, The Queen behind The Fool. |
| a3s5 | The tape takes six steps and its mark is five away, so it has to find its door shut exactly once. A plate can be stepped off and stepped back onto. | The Rival steps onto the plate, off it and back on: on for The Fool's door, off for the tape's one stumble, on again to let the tape through. The Fool then holds the far plate so that The Rival can leave. |
| a3s6 | The tape will tread on the plate once. That is one door, and there are two. Somebody standing on a plate is also somebody standing in the way. | The Rival stands on the plate until the tape walks into The Rival: one door, and the tape's lost step. The Fool waits between the doors, goes on the beat after the tape treads on the plate, then lets The Rival out. |
| a3s7 | Neither of you can stay on the plate and still reach a mark, but the tape needs no mark. Ask where its script would leave it if one of its steps went missing. | The Rival goes up and stands on the tile just past the plate until the tape has walked into The Rival, then comes back down. The Fool is first through the doors, so The Fool takes the far mark. |
| a3s8 | Both tapes walk one step too far, and one stumble can fix them both. Look at whose plate opens the second tape's door. | The Fool cuts in front of the first tape, holds the orange square plate while The Queen steps into the doorway above, then pushes the crate into The Queen's lane. The Queen pushes it down onto the plate in the pit. |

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
| F13 ribbons | `par: null` where no slower solve exists: seven of the eight Act III scenes, which now offer Improv alone. See "Ribbons and par". |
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
