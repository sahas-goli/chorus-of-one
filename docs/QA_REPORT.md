# Chorus of One: independent QA report

**Date:** 2026-12-22
**Reviewer:** an independent AI review agent that wrote none of the game's code, scenes or tests. Nothing in the game was changed during this review. The only files added are this report and scratch scripts in `tools/qa/`.

## 1. Scope and method

| What | How | Result |
|---|---|---|
| Documents | Read `docs/PRD.md`, `PLAN.md`, `CORE_API.md`, `SCENES.md`, `README.md` | See PRD table, section 5 |
| Source | Read `src/core/*`, `src/ui/*` (render.js in outline plus `draw`), `src/levels.js`, `index.html`, `styles.css`, `tests/*`, `tools/*` | See findings |
| `npm test` | Node 22 | 182 tests, 27 suites, 182 pass, 0 fail, 0.5 s |
| `npm run coverage` | Node built-in coverage, `src/core/*.js` only | 100% lines, branches and functions for `level.js`, `session.js`, `sim.js`. No UI file is measured |
| `npm run e2e` | Playwright, headless Chromium | Passed in 47 s: "18 scenes solved". It rewrites 15 of the 17 PNGs in `docs/screenshots/` on every run (I restored the originals afterwards) |
| New-player playthrough | Real key presses, no `?test=1` hook: title, Play, all of Act I (a1s1 to a1s6), then a2s1, a2s4, a2s5, a3s1, a3s4, a3s6 through Settings and Scenes by keyboard. About 150 screenshots taken, about 25 inspected by eye | No console errors or warnings. Only 16 same-origin requests |
| Break-it tests | `tools/qa/break1.mjs`, `break2.mjs`: key mashing (2,000 random keys over 20 scene loads), undo at beat 0, undo across takes, retake / previous role / undo in every phase, hold at beat 0 and the last beat, Esc mid-animation, resize mid-animation, reload mid-scene, eight broken-storage cases, reset, unlock all, mute and reduced-motion persistence | Session never corrupted, no exceptions. Bugs found are listed below |
| Touch and viewports | `tools/qa/touch.mjs`, `perf.mjs`: 360x640, 740x360 landscape, 320x568, 390x844 at DPR 2 or 3 with touch emulation (swipe, tap, buttons); 1280x800, 1920x1080, 2560x1440 at DPR 1; 1280x800 at DPR 2, 2.5 and 3 | See findings |
| Accessibility | `tools/qa/a11y.mjs`: computed contrast for every visible text node on six screens, ARIA inventory, Tab order, `prefers-reduced-motion` | See section 4 |
| Scene quality | `node tools/search.mjs src/levels.js <id> --min-steps --count 200` for all 18; `tools/design/check.mjs --given-only --endings` for Act III; `tools/design/minbeats.mjs` | See section 3 |

**Browsers:** Chromium 159 (Playwright, headless) only. `firefox.launch()` and `webkit.launch()` both failed with "Executable doesn't exist", so **Firefox and Safari were not tested**. The PRD claim "works in current Chrome, Firefox and Safari" is unverified for two of the three.

**Not tested:** real devices, real screen readers, real audio output, a hosted build.

## 2. Findings

Severity: blocker (cannot submit or cannot play), major (a judge is likely to notice, or the rules are at risk), minor, cosmetic. Nothing here stops the game from being played to the end.

| ID | Severity | Area | What happens | How to reproduce | Suggested fix | Status |
|---|---|---|---|---|---|---|
| F01 | major | Submission | `README.md` lists `docs/KNOWN_LIMITATIONS.md` as the required "known limitations" document. The file does not exist. The rules require known limitations | `ls docs` | Write the file. Sections 2 and 5 of this report give most of its content | Fixed: `docs/KNOWN_LIMITATIONS.md` written |
| F02 | major | Submission | The README says "Hosted build: see the repository's About link". There is no URL anywhere in the repository. A judge who cannot find the build cannot score it | Read `README.md` | Put the real URL in the README and on the title or credits screen | Open until the entrant publishes: the README and entry text carry the URL once the hosted build exists |
| F03 | major | Content | The whole game is 157 key presses if played perfectly. Act III asks for 2, 6, 9, 6, 12 and 9 player actions. The PRD promises "about an hour to finish"; a competent puzzle player will finish in 20 to 35 minutes and a judge using Unlock All will see everything in ten | Count non-wait actions in the player's part of each stored solution | See recommendations 1 and 3. At least correct the PRD claim | Partly fixed: 20 scenes, 217 key presses for a perfect run; PRD claim lowered to 30 to 45 minutes |
| F04 | major | Scene design | Every Act III scene has exactly one solved ending with the tapes locked, and four of six have zero spare beats. They are single-line timing puzzles: one beat early or late fails. There is no way to scrub or preview the tapes on the stage, so the player has to simulate up to three arrow rows in their head | `node tools/design/check.mjs src/levels.js a3s1 a3s2 a3s3 a3s4 a3s5 a3s6 --given-only --endings`; `node tools/design/minbeats.mjs` | Add a tape preview (hold a key to watch the tapes run alone, or draw their paths on the floor). Add one spare beat where it does not open a bypass | Partly fixed (interface): "Watch tapes" button and T key play the tapes alone and return to your beat; each tape's solo path is drawn on the floor with arrival beats (G toggles). Scene slack left to the scenes agent |
| F05 | major | Teaching, phones | On a 360x640 phone the Act III take card is taller than the stage and its last paragraph, the "On tape ... you can't re-record it, but you can get in its way" note, is cut off. The direction under the title is clamped to three lines and ends in "…" on a3s1 and a3s6. In phone landscape the direction is hidden altogether, so the nine scenes with no `hint` show no puzzle text at all once the card has gone | 360x640 touch context, open a3s6 or a3s1; 740x360, open a3s6 | Let the card scroll or shrink its type; do not clamp the direction (make it tappable to expand); show the direction in the hint slot in landscape | Fixed: the first card takes the whole screen and shrinks to fit; the direction is no longer cut for good (two lines, tap to expand) and is shown in landscape |
| F06 | major | Teaching | The take card closes itself after 1.25 s (1.15 s between takes). The first Act III card carries about 45 words. Nobody reads that in 1.25 s. The first movement key pressed while a card is up is swallowed as "skip", so a player who starts moving at once is one step short without knowing why | Open a3s1 and try to read the card. Or: load any scene and press Right three times at once; the actor moves twice | Keep the first card of a scene up until a key or tap. Do not eat the key that dismisses it, or show "press any key" | Fixed: a scene's first card waits for a key or tap ("press any key to begin"); a movement key that lifts any card is then played, not swallowed |
| F07 | major | Tests | All the bugs below live in `src/ui/play.js` (783 lines of phase and flow logic). It has no unit tests, and the coverage report measures `src/core` only (`--test-coverage-include=src/core/*.js`). "100% coverage" describes 676 of about 3,700 source lines. A sceptical judge will read that as selective | `package.json` scripts; `docs/coverage/core-coverage.txt` | Report coverage for all of `src/` honestly, and add phase-transition tests for `PlayScreen` with a fake DOM or by extracting the phase machine | Fixed: phase logic moved to DOM-free `src/ui/flow.js` with 53 unit tests; coverage now measures all of `src/` and lists the two DOM-bound files it cannot load (`docs/coverage/`) |
| F08 | minor | Play flow | Dead stage. At the "scene isn't working yet" card, pressing P when there is no earlier role to go back to (role A, or any Act III scene) removes the card and leaves the take finished with nothing on screen: phase `play`, status `curtain`. Arrows, Space, Enter and H do nothing. Only Z or R recover | a1s1: press H, wait for the card, press P. Also a3s1. Same result if P is pressed in the half second after the last beat of role A's take in a two-role scene | In `rehearse`, return early when `op === 'prev'` changed nothing, whatever the phase | Fixed: P with no earlier role (or only tapes) changes nothing in any phase; regression tests in `tests/ui-flow.test.js` and the e2e |
| F09 | minor | Input | A mouse click anywhere on the stage outside a card counts as "continue". On the result card that loads the next scene. On the "not working yet" card it retakes, which wipes the whole take and cannot be undone | Solve a1s1, click the curtain beside the Bravo card. Or press H at beat 0, then click the stage | Only treat a stage click as "continue" while a card is auto-playing (intro, interlude, opening night) | Fixed: a stage click or tap only skips cards that play by themselves; it does nothing at the stuck and result cards |
| F10 | minor | Input | R (retake) and P (previous role) destroy a take, or a whole recorded role, at one key press with no confirmation and no redo. R sits beside the WASD keys | Record role A in a1s6, play four beats of role B, press P | Make undo able to restore the last retake or previous-role, or ask for a second press | Fixed: Z straight after a retake or previous-role restores what was discarded (one level), with a toast saying so |
| F11 | minor | Saving | Reloading the page, or leaving through the menu, in the middle of a scene loses the takes already recorded. Only solved scenes are saved. PRD section 6 says "progress is saved" | Record role A and B in a2s6, reload | Save `recorded` and `live` for the current scene; `createSession` already accepts them | Fixed: the scene in progress (recorded takes and the live take) is saved on every beat and restored on reload or re-entry, with a toast |
| F12 | minor | HUD | In Act III the counter reads "Steps 6 · Par 8" (15 of 24 in a3s6) before the player has moved, because the tapes' steps are counted. It also says "Take 1 of 1" in a four-role scene | Open a3s1 | Show the player's own steps against a par for the player's part | Fixed: HUD shows "Your steps" and a par for the player's part (tape steps subtracted from both); "Take k of n + m on tape" counts the player's roles |
| F13 | minor | Rewards | Ribbons carry almost no information. In Act III, Improv is given for solving and Brisk par equals the only solution, so both are automatic unless the player bumps a wall. In Acts I and II a solve is Clean unless the player blunders into a flub. There is little reason to replay a scene | Solve any Act III scene | Give Act III a real second goal (fewest flubs, or a spare beat left) or drop the second ribbon there | Partly fixed (interface): Brisk is shown only when the scene def has a par (`par: null` gives a single ribbon); what Act III's second goal should be is left to the scenes agent |
| F14 | minor | Visual language | A closed door and a plate of the same colour are both a solid coloured square with the same white symbol in the middle; the door adds a frame and a small knob. At 360 px, and in the scene-select thumbnails, they are hard to tell apart at a glance. The open door (dashed outline) is clear | a1s4 first screen; a3s6 at 360x640 | Make the door read as an upright thing (tall panel with a lintel or bars) and the plate as a flat ring on the floor | Fixed: closed doors are upright set doors (timber posts, lintel, panelled leaf, hinges, shadow) that slide into the frame; plates are flat rings on the floor; thumbnails differ the same way |
| F15 | minor | Layout, phone landscape | At 740x360 the taped rows of the beat track overlap: the role letter is squeezed and the tape badge sits under the first beat cell. With 14 beats the arrows are about 8 px. Button labels are 10.6 px | 740x360 touch, a3s6 | Widen the row header to about 64 px for taped rows, or drop the avatar there | Fixed: landscape side column widened, tape badge overlays the avatar, tape tools become icon buttons; e2e checks header and cells do not overlap at 740x360. 14-beat arrows are still small |
| F16 | minor | Performance | The play screen redraws the whole canvas on every animation frame even when nothing is moving (measured 60 callbacks a second while idle). At 1280x800 with device pixel ratio 3 the canvas is 3444x1539 and each frame's draw takes 49 to 70 ms, about 15 frames a second in headless Chromium. Ratios 2 and 2.5 take about 1 ms | `node tools/qa/perf2.mjs` | Cap the backing store by pixel count (about 2.5 million), and skip frames when nothing is animating | Fixed: backing store capped at 2.5 MP; the play screen redraws every frame only while something moves, otherwise 10 fps for the echo shimmer, and not at all with reduced motion |
| F17 | minor | Accessibility | Toasts ("Role A is on tape", "Back to Role A") have no live region. Loading a non-tape scene announces nothing: the live region still holds the previous "Bravo!" text. The "not working yet" card has `role="dialog"` but takes no focus and does not trap it | `node tools/qa/a11y.mjs`; play a1s1 then a1s2 and read `#live` | Announce "Act, scene, title, direction" on load; route toasts through `announce`; focus the Retake button on the card | Fixed: scene loads announce act, scene, title and direction; toasts go through the live region; the stuck card focuses Retake |
| F18 | minor | Accessibility | The stage is a canvas described only as "8 by 4 tiles, 2 of 2 roles on stage, 0 of 2 marks covered". Positions of walls, doors, plates and actors are not available as text, so the game cannot be played with a screen reader. The PRD does not promise this, but ARIA on the beat track suggests more than is delivered | Inspect `#stage` `aria-label` | State it in the known limitations | Accepted: stated in the known limitations |
| F19 | minor | Tests | `npm run e2e` imports `playwright`, which is not in `package.json`. On a clean clone it fails unless Playwright happens to be installed globally. It also rewrites 15 screenshots in `docs/` on each run with pixel differences | Read `package.json`; run e2e and diff `docs/screenshots` | Add `playwright` to `devDependencies`; write screenshots only with a flag | Fixed: `playwright` declared in devDependencies; screenshots are written only by `npm run screenshots` |
| F20 | minor | Unverified claim | Firefox and Safari were not run by this review, and the e2e test runs Chromium only | Section 1 | Test by hand, or say "tested in Chromium" | Accepted: README and known limitations now say Chromium only |
| F21 | minor | Pacing | From the last key press of a solved scene to the result card is 5.4 s if nothing is skipped (4.4 s with reduced motion). Each take change costs about 2 s. Reduced motion does not shorten the 1.25 s intro card at all | Timings in `tools/qa/a11y.mjs` output | Shorten the pre-replay pause; make reduced motion cut card holds as well | Fixed: pre-replay pause cut from 420 to 150 ms, opening card from 1300 to 1000 ms; between-take cards scale with their word count; reduced motion shortens every hold |
| F22 | minor | Code | `given` (PRD 4.5 and 9) is not part of `parseLevel`. It is validated in three other places with different rules: `givenScripts` in `play.js` silently drops a malformed tape, the tests check it, and `dsolve.mjs` takes it as `fixed`. A bad tape would turn an Act III scene into a free scene with no error | `src/core/level.js`, `src/ui/play.js` line 17 | Parse and validate `given` in `parseLevel`; let `createSession` own the lock | Fixed: `given` is validated in `parseLevel` and exposed as `level.given`; `createSession` starts from it and owns the lock; duplicate check removed from play.js; core still at 100% |
| F23 | cosmetic | Text | "Tape" means two things: the "tape mark" on the floor (a1s1 direction, credits) and a recorded role "on tape" (Act III). Crates are "crate" in hints and "trunk" in the act subtitle and credits. Role A is "he" in a1s4 and "she" in a2s5 | Read the scene text | Pick "mark" and "crate" and use them throughout | Fixed in interface text (credits, act subtitles): "mark" and "crate" throughout. Scene text left to the scenes agent |
| F24 | cosmetic | Text | a1s4's hint ("Stand there in the first take; walk through in the second") and a3s1's direction ("cross to your mark in front of it, not behind") give the whole answer. Acceptable for the first scene of an idea, but a3s1 is then two key presses with nothing to work out | Play a3s1 | Soften a3s1's direction to "this tape walks one step too far" | Fixed: first tape scene now leaves a decision and its direction no longer states the answer |
| F25 | cosmetic | HUD | Wait and Hold look enabled during the intro card of every scene after the first, because `runIntro` sets the phase without calling `sync()` | Solve a1s1, press Enter, look at the buttons while the card is up | Call `sync()` after setting `phase = 'intro'` | Fixed: every phase change goes through one setter that syncs the HUD |
| F26 | cosmetic | Menu | Opening the menu does not pause anything. Curtains, the take card and opening night carry on behind the dialog, with sound | Press Esc during opening night, wait 4 s, close | Pause the flow while a dialog is open | Fixed: the flow's timers and the stage clock pause while the menu or settings dialog is open |
| F27 | cosmetic | Settings | Reset progress while a scene is open leaves the player in that scene, with a result card for a scene that is no longer saved. Reset also keeps the mute and motion settings (reasonable) but says nothing about it | Solve a1s1, Esc, Settings, Reset twice, close | Return to the title after a reset | Fixed: reset closes the dialog and returns to the title; the confirmation says sound and motion settings stay |
| F28 | cosmetic | Layout | 740x360: the title page scrolls by 17 px and the Settings dialog needs scrolling to reach Done. 320x568 (below the stated 360 minimum): the premise text and the Credits button overflow by 3 px. 2560x1440: the play area is capped at about 1150 px and HUD text stays at 11 to 14 px | `tools/qa/touch.mjs`, `perf.mjs` screenshots | Tighten the landscape title; scale type on very large screens | Fixed: landscape title and settings fit 740x360 without scrolling; type and stage scale up on very large screens; 320 px overflow tightened (not re-measured at 320) |
| F29 | cosmetic | Storage | The saved `version` is written but never read, so there is no migration path. Unknown scene ids and a `constructor` key in `solved` are kept. None of the eight broken-storage cases caused an error | `tools/qa/break2.mjs` | Check the version on load and drop unknown ids | Fixed: a save from a newer version is not trusted; unknown scene ids and `__proto__` are dropped on load |
| F30 | cosmetic | Code | Duplicates and leftovers: `escapeHtml` in `main.js` and `play.js`; direction deltas in `sim.js`, `anim.js`, `dsolve.mjs`; `void role;` in `render.js` line 974; `store.clear()` and array-valued hints in `hintFor` are never used | grep | Tidy | Mostly fixed: shared `escapeHtml`, `void role`, `store.clear()` and array hints removed. Direction deltas are still repeated in `anim.js` (sim.js does not export them) |
| F31 | cosmetic | Keyboard | Keys are matched on `event.key`, so on an AZERTY keyboard the physical W key is Z, which is undo. Arrow keys work everywhere | Read `model.js` `KEY_COMMANDS` | Match WASD on `event.code` | Fixed: letter keys are matched on `event.code` |

**Counts:** blocker 0, major 7, minor 15, cosmetic 9.

### What held up under attack

- No console error, warning, failed request or uncaught exception in any run.
- No third-party asset, font or network request: 16 requests, all same-origin; `index.html`, `styles.css` and `src/` contain no external URL, `fetch`, `@font-face` or `@import`.
- The session is derived from scripts by replay, so mashing never desynchronised it. Undo across takes works and rebuilds the HUD.
- Storage disabled, throwing on write, corrupt JSON, wrong types, old schema, `null`, future version: the game started and played in every case.
- Mute (M and button), reduced motion and unlock-all persist across reload. `prefers-reduced-motion` is honoured.
- No horizontal scroll at 360x640, 390x844 or 740x360. All buttons are at least 44x44 px. Swipe, tap-to-wait and a 12 px drag (ignored) behave as documented.
- Memory: 2.3 MB heap at start, 3.1 MB after 540 scene loads and solves; listener count constant at 56.
- Contrast: every enabled text and background pair measured is above 7:1. Disabled controls are 3.7:1 to 4.7:1 (exempt under WCAG).
- Colour is not used alone: roles have a shape, a hat and a letter; door colours have a symbol; flubs have a "!" badge and a hatched cell.

## 3. Scene ratings

"Player actions" counts the non-wait key presses the player has to make. "Slack" is spare beats. "Endings" is distinct solved final layouts (Act III with the tapes locked). The stock `search.mjs` ignores tapes, so its Act III output ("clean exists", 2 to 10 endings) says nothing about the shipped puzzles; the locked figures below come from `tools/design/check.mjs`.

| Scene | Player actions | Slack | Endings | Does the idea survive? | Rating | Why |
|---|---|---|---|---|---|---|
| a1s1 Enter, Stage Left | 4 | 0 | 1 | Yes | 3 | Correct first screen: four presses, nothing to get wrong |
| a1s2 Hold for Applause | 6 | 1 | 1 | Yes | 3 | Teaches the beat budget and Hold. The long way is 8 steps, so the text is accurate |
| a1s3 Upstage First | 11 | 1 | 1 | Yes | 4 | First real thought: take 1 has to plan for take 2. Clean and fair |
| a1s4 The Butler Holds the Door | 7 | 1 | 2 | Yes | 3 | The hint gives the answer away, but the "leave the plate for your own mark" half is still the player's |
| a1s5 As If It Were Open | 6 | 1 | 1 | Yes | 4 | The best teaching scene: record walking into a shut door and trust the next take. It makes later "blind" first takes fair |
| a1s6 After You | 11 | 0 | 2 | Yes (unsolvable without the inner plate) | 4 | Good act finale. Zero slack and no hint make it a noticeable step up |
| a2s1 Props | 10 | 2 | 1 | Yes | 2 | Filler. A one-role crate push with no takes in it; any block-pushing game has this |
| a2s2 Pass the Prop | 7 | 2 | 4 | Yes | 4 | Two selves handing a crate over at a junction. Forgiving and satisfying |
| a2s3 Leapfrog | 9 | 2 | 1 | Yes | 3 | Sound, but the same thought as a1s6 with a second colour |
| a2s4 Coat-tails | 12 | 1 | 2 | Yes, but only because the hint states a hidden rule | 3 | Clever, and it depends on "roles move in order" and "a door cannot close on its occupant", which nothing on screen shows. It also only works for the lower-numbered leader. Fair only with the hint |
| a2s5 Foot in the Door | 9 | 0 | 1 | Yes | 4 | The most surprising solution in the game. No hint, zero slack and a blind first take: expect several restarts |
| a2s6 The Prop Room | 21 | 1 | 1 | Yes (crate strictly needed) | 3 | A proper finale, but a jump from 9 to 21 actions and from two to three roles. Long waits inside takes, and one wrong beat in take 1 shows up only in take 3 |
| a3s1 Stepping on a Line | 2 | 0 | 1 | Yes | 2 | Two key presses, and the direction says which two. It introduces the tape and nothing else |
| a3s2 New Blocking | 6 | 0 | 1 | Yes | 4 | The best of Act III: one self bends the tape, the other holds its door |
| a3s3 Double Duty | 9 | 1 | 1 | Yes | 3 | Nice idea (the tape carries your crate). Getting the crate up the chute by an exact beat is fiddly |
| a3s4 A Comedy of Errors | 6 | 0 | 1 | Yes | 3 | One flub fixes two tapes, which is funny on the replay. As a puzzle it is one take of six presses with exact timing |
| a3s5 Blink | 12 | 0 | 1 | Yes | 3 | The hardest timing in the game: on, off for one beat, on again. More counting than insight |
| a3s6 Curtain Call | 9 | 1 | 1 | Yes | 3 | Good spectacle on opening night with four roles. For the player it is one role and nine presses; the finale is easier than a2s6 |

**Difficulty curve.** Act I is smooth. Act II jumps at s4 (hidden ordering rule), again at s5 (no hint, zero slack) and again at s6 (21 actions). Act III then drops: its first scene is trivial and its finale is shorter than Act II's. The player records fewer roles in each Act III scene than in Act II, so the game's central pleasure, cooperating with yourself, fades just as the game should peak.

**Bypasses.** None found. Pars for Acts I and II are exhaustive minimums; Act III is exhaustively unsolvable without a flub when the tapes are locked. The solver evidence in `docs/SCENES.md` matched what I ran.

**Fairness.** Nothing needs hidden information: tape scripts are visible on the beat track from beat 1. Four scenes (a1s5, a1s6, a2s3, a2s5) need a first take recorded "blind" into a shut door; a1s5 teaches that explicitly and undo across takes keeps the cost low. The unfair part is rule knowledge in a2s4, and the mental simulation in Act III (F04).

**Is 18 enough?** As a count, yes for a jam. As play time, no (F03). Three scenes are filler or near-duplicates (a2s1, a2s3, a3s1).

## 4. Accessibility summary

| Check | Result |
|---|---|
| Buttons have accessible names | Yes, all of them |
| Status changes announced | Partly. `#live` (polite, atomic) gets beat events, flubs, doors, take changes, results. Scene loads and toasts are not announced (F17) |
| Text contrast | All enabled text above 7:1 |
| Meaning by colour alone | No instance found |
| Keyboard only | Every screen is reachable and operable. Title order is Play, Scenes, Settings, Credits, then Mute. Focus ring is a 3 px pale outline and is visible. Esc backs out of Scenes, Credits and dialogs |
| Focus traps | Settings and menu are native modal `<dialog>`s and trap focus correctly; focus returns to the opener. The result card focuses "Next scene" but does not trap; the "not working" card takes no focus (F17) |
| Reduced motion | Honoured from the OS setting and the in-game switch; tweens become instant and CSS animation is cut. Card hold times are not shortened (F21) |
| Screen reader play | Not possible (F18) |

## 5. PRD compliance

| PRD item | Status | Note |
|---|---|---|
| 4.1 Stage, tiles, objects, 1 to 4 roles, 4 to 16 beats | Met | Enforced in `parseLevel` and tested |
| 4.2 Takes and beats, role order | Met | |
| 4.3 Movement, crates, doors, doorway rule, flubs | Met | 100% covered unit tests |
| 4.4 Curtain, hold, retake, step back, previous role | Met | Dead-stage bug F08 |
| 4.5 Tapes | Partly | Works in play. `given` is not in the core level type (F22) |
| 4.6 Opening-night replay and applause | Met | |
| 4.6 Clean / Brisk / Improv ribbons | Met | Low value (F13) |
| 5 Three acts, 18 scenes, act themes | Met | |
| 5 One-line direction as title and hint | Met | Truncated or hidden on phones (F05) |
| 5 Stored solution replayed by tests | Met | |
| 2 "About an hour to finish" | Not met | F03 |
| 6 Title, select with ribbons, play, replay, credits | Met | |
| 6 Beat track, role list, five buttons, menu | Met | |
| 6 Keyboard map | Met | All keys behave as listed |
| 6 Touch: swipe, tap, buttons | Met | |
| 6 Colour never alone | Met | Door and plate too alike in shape (F14) |
| 6 Synthesized sound, mute always visible, reduced motion | Met | Sound not heard by this review, only its code read |
| 6 Progress saved in local storage | Partly | Solved scenes only (F11) |
| 7 No framework, build step, network or third-party assets | Met | Verified by request log |
| 7 `src/core` pure, `src/ui` for browser code | Met | |
| 7 `node --test`, coverage saved in `docs/coverage/` | Partly | Core only (F07) |
| 7 Playwright smoke test | Met | Dependency not declared (F19) |
| 7 Chrome, Firefox and Safari | Not verified | Chromium only (F20) |
| 7 From 360 px phones to desktop | Partly | Playable; text clipped (F05), landscape overlap (F15) |
| Rules: PRD, plan, tests, coverage, QA findings, playable build, run instructions | Met | |
| Rules: known limitations | Not met | F01 |
| Rules: hosted build reachable | Not verified | F02 |

## 6. Judge scores

Scored as a sceptical judge with ten minutes and a pile of other entries.

| Criterion | Weight | Score | Reasons |
|---|---|---|---|
| Gameplay and fun | 40% | 6.0 | The core loop works and the opening-night replay is a real reward. Undo, retake and undo-across-takes are instant. Against that: it is short (157 key presses), the last act is exact-beat timing with one solution each, there is no way to preview a tape, ribbons give no reason to replay, and the third act is smaller than the second. The first three minutes are quiet; nothing dramatic happens until a1s4 |
| Creativity and originality | 30% | 7.5 | Playing beside your own recordings is an established idea (Braid's shadow world, Cursor*10, The Company of Myself). The theatre frame fits it unusually well, and the flub rule (a blocked recording loses a step and carries on) plus locked tapes is a fresh turn that produces puzzles I have not seen. Not a new genre, but a real idea carried through |
| Polish and presentation | 20% | 8.0 | Consistent look, drawn in code: proscenium, curtains, clapper cards, footlights, confetti, readable characters with shapes and hats. Layout holds from 360 px to 2560 px. Marks down for cards that vanish before they can be read, clipped text on phones, door and plate looking alike, and the dead-stage bug |
| Technical execution | 10% | 8.5 | Pure deterministic core at 100% coverage, a solver that proves pars and proves Act III needs a flub, zero dependencies, zero console noise, robust storage. Marks down for an untested 783-line play controller where every bug I found lives, coverage reported for the core only, and an undeclared test dependency |
| **Weighted total** | | **7.1** | 0.4 x 6.0 + 0.3 x 7.5 + 0.2 x 8.0 + 0.1 x 8.5 = 7.10 |

**Against other AI-built jam entries.** Typical entries are platformers, roguelikes and arcade games with particle effects. This one will rank above most of them on craft, coherence and the documentation the rules ask for, and it is one of the few likely to have a design idea of its own. It will lose to them on first impression: a turn-based grid puzzle with a slow tutorial does not show well in a ten-second clip, and a public vote (30%) rewards exactly that. My estimate is upper quarter of the field on judged score, and middle of the field on public vote unless the first minute is made more striking. It is a contender for the prize, not the favourite.

**Single change that would most raise the score.** Make the first minute show the trick. Today the player meets a second self only in the third scene and the flub only in the thirteenth. Put a ten-second attract replay of a four-role scene (a3s6's opening night) behind the title, and move a two-role scene to position two. That lifts first impressions for both judges and voters at almost no risk.

## 7. Recommendations in priority order

| # | Change | Expected effect |
|---|---|---|
| 1 | Attract replay on the title and a two-role scene by the second screen | Gameplay and public vote: the hook is visible in ten seconds instead of three minutes |
| 2 | Write `docs/KNOWN_LIMITATIONS.md` and put the hosted URL in the README (F01, F02) | Removes the only rule-compliance risks. Ten minutes of work |
| 3 | Tape preview: a key or button that plays the tapes alone, or drawn tape paths on the floor (F04) | Act III becomes reasoning instead of counting; the biggest gameplay gain per line of code |
| 4 | Keep the first card of each scene until a key or tap, stop eating that key, and fix card and direction clipping on phones (F05, F06) | Players actually read the rules of tapes; fewer confused first attempts |
| 5 | Fix the dead stage after P (F08) and the stray stage click (F09) | Removes the two bugs a judge could hit by accident |
| 6 | Give Act III more of the player: two or three more scenes where the player records two roles around a tape, and one spare beat where safe (F03) | More play time where the game is most original; smoother curve after a2s6 |
| 7 | Make ribbons mean something in Act III and show the player's own step count (F12, F13) | A reason to replay; clearer HUD |
| 8 | Redraw doors so they cannot be mistaken for plates (F14) | Faster reading of every door scene, most of all on phones |
| 9 | Test `play.js` phase logic and report coverage for all of `src/` (F07); declare Playwright (F19) | Technical score holds up under a close look |
| 10 | Save the scene in progress (F11), cap canvas pixels and stop redrawing when idle (F16), announce scene loads and toasts (F17) | Fewer lost takes, cooler phones, better screen-reader story |
