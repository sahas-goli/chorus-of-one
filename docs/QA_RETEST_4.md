# Chorus of One: fourth review (re-test of T01 to T13, blind play of Acts II and III)

**Date:** 2026-12-22

**Reviewer:** an independent AI review agent (Claude Code subagent), briefed as a strict contest judge. It wrote none of the game, changed no file in the repository, and kept its scripts and screenshots outside it. This file is the only thing it added.

**Build reviewed:** the working tree at commit `6514a60` (game code last changed in `608a08a`, "nudges and scene skip, docked stuck card, curtain call, typed-ahead key guard, live tape routes, touch wording, single ribbon where par has no choice"). Commit `a063636` (trailer, vote plan, README lines) landed while the review was running; it changes no game code and was not reviewed.

## 1. Method

- `npm run serve` on port 8080, driven by Playwright (Chromium, headless, deviceScaleFactor 1) with real key presses, real mouse clicks and, for the phone, touch events sent through the browser's touch input. The `?test=1` hook was never used.
- Three viewports: 1280x800 (main play-through), 1366x650 (laptop) and 390x844 with touch and mobile emulation (phone).
- About 100 screenshots were taken; the ones that carry a verdict below were read, the rest were checked through element positions and text read from the page. Console messages, page errors, failed requests and HTTP errors were logged in every browser context for the whole session.
- Blind play: I did not read `src/levels.js`, `tools/design/`, `docs/SCENES.md` or any test that holds solutions, and did not run the solver, `npm test` or `npm run e2e` until all 20 scenes were solved. I read `README.md`, `index.html`, `src/ui/*.js` (selectors and timings) and `src/core/sim.js` (the order in which roles act and doors are evaluated; the game's own hints say the same).
- I played all 20 scenes in order from a fresh save, so nothing had to be unlocked. localStorage was used for two things only: copying my own earned save into the laptop and phone contexts, and clearing the per-scene nudge counters in a separate context so that both nudges of a scene could be read in order.
- After blind play: `npm test` (321 of 321 pass) and `npm run e2e` ("e2e smoke passed: 20 scenes solved"). `git status` was clean afterwards.
- The static server was stopped by the tool's 30-minute limit near the end of the session; all browser checks below were finished before that.

**Not checked:** sound (nobody has listened to it, me included), Firefox, Safari, real phones, the hosted build, screen readers, reduced-motion mode, `npm run coverage`, the trailer.

## 2. Re-test of T01 to T13

| ID | Verdict | Evidence |
|---|---|---|
| T01 typed-ahead keys | partly | The original case holds: a1s2, Right, Space, Space, Left, Left, Left, Left at 40 ms apart leaves Role B at beat 1 with an empty row. With the between-takes card up: Enter at 50 ms and at 1.5 s, Space at 50 ms and 500 ms, a mouse click on the stage at 600 ms and a touch tap at 100 ms all lift the card and record nothing. Right at 100 ms lifts the card and is not played; Right at 600 ms lifts it and is played, as documented. Two holes remain. (a) The standard card holds the game for only 700 ms and then stays on screen for about another second while play has already resumed; Space at 820 ms, 1220 ms and 1707 ms after the card appeared, and a phone tap at about 800 ms, were each recorded as a Wait at beat 1 of Role B with the card still drawn over the stage (finding R01). (b) Twelve Lefts at 60 ms straight after the take: the presses after about 660 ms are played, two bumps for Role B, counted as moves. That is the documented rule, but it is still a leak for anyone mashing a key |
| T02 stuck card off the stage | holds | 1280x800: stage 84 to 578 px, card 586 to 648 px, beat track and buttons below it. 390x844: stage 85 to 624, card 630 to 735; with a nudge showing the stage shrinks to 558 and the card sits at 564 to 735. 1366x650: the card is in the side column, the whole stage stays in view. In every case the actor's final tile was visible. At 1366x650 with a nudge in a four-role scene the beat track scrolls and rows C and D are out of view (R08; the limitation is documented, though as "the last row") |
| T03 Enter on the stuck card | holds | Focus is on "Undo a beat" at all three sizes. Enter took a1s1 from "Beat 7/7, Moves 7" back one beat ("Moves 6") and closed the card; the take was kept |
| T04 bumps count | holds (as labelled) | a1s3, Down into the wall: "Moves 1". Result card after one bump: "12 moves (par 11) ... Brisk ribbon not earned. Use 11 moves or fewer. Waits are free; a bump counts." |
| T05 touch wording | holds | Phone, first scene: card says "TAP TO BEGIN"; hint says "Swipe on the stage to move one step per beat. Tap the stage to wait a beat, Hold keeps your pose to the curtain, Undo takes a beat back."; toasts say "Take cleared · Undo brings it back" and "Role A's take cleared · Undo brings it back"; the tape card says "Watch tapes plays it alone" with no key name. Swipes moved, a tap waited, a tap on the first card did not wait |
| T06 tape paths after a flub | holds | a3s1 after blocking the tape once: the bright route is redrawn with a flub marker and the original route stays faint. a3s3 after pushing the crate into the top corridor: the route now shows the tape's flub at beat 11 and ends on the mark with "12", old route faint. This made a3s3 checkable before recording the second role. The route assumes the live role stands still from now on (documented) |
| T07 audio warning | holds | Esc as the first key on the title, then M twice: no console output. No console warning, error, page error or failed request in any of the four browser contexts over the whole session |
| T08 nudges and skip | holds | a1s1: no offer after the first failed curtain; "Need a nudge?" after the second; "Another nudge" straight after the first one is shown; "Skip scene" after the fourth; skipping opened scene 2 and the Scenes page showed "0 of 20 scenes solved · 1 skipped" with a "Skipped" tag. The second-curtain offer was confirmed in 14 scenes (a1s1, a1s6, a2s2 to a2s6, a3s2 to a3s8). I read all 28 nudges of those scenes after solving them blind: every one agrees with the solution I had found, and the first nudge of each gives the idea without the route. Notes: only the last take's curtain counts as a failure, and the second nudge for a1s1 is the full route (documented) |
| T09 Prev role | partly, as claimed | Behaviour kept. The clearing is stated in the tooltip, the aria-label, the a1s3 hint and the toast ("Role A's take cleared · Z brings it back"); Z restored both Role A's take and Role B's two beats. The visible button label is still just "Prev role", and a phone has no tooltip (R07) |
| T10 curtain call | holds | Solving a3s8 gives a "Curtain call" button; a finale screen with all four roles walking on, confetti, "Curtain Call" and "Every part played, and 32 of 33 ribbons won. The rest are still on offer."; "Skip" turns into "Credits" after about 5 s; credits open under the heading "Curtain call" with the closing line. One wording nit (R05) |
| T11 ribbons | partly | Tape scenes a3s1 to a3s7 show a single Improv ribbon on the result card and on the Scenes page (confirmed for all seven). In the other 13 scenes every first solve of mine earned both ribbons, except a1s3 where I bumped a wall on purpose to test T04. Clean and Brisk are still automatic for anyone who plans before moving |
| T12 report evidence | partly | This file is the reviewer re-test that section 9 said was missing. Still open: sections 3, 5 and 6 of `QA_REPORT.md` describe the 18-scene build, the "Developer response" column of 9.1 is the developers' own, and the README's table of required documents does not point to this file yet |
| T13 stale text | holds | Credits now say testing was by automated tests and AI review agents and that nobody has listened to the sound; no Firefox or Safari claim in `README.md` or `docs/PRD.md`; the smoke test header no longer says 18 scenes. I did not re-read every document line by line |

**Count:** 9 hold (T02, T03, T04, T05, T06, T07, T08, T10, T13), 4 partly (T01, T09, T11, T12), none fails.

## 3. New findings

| ID | Severity | What happens | Reproduction | Suggested fix |
|---|---|---|---|---|
| R01 | minor | The between-takes card is still on screen, over the actors, for about a second after the game has started taking moves again. A Space or a tap meant to dismiss it is recorded as a Wait in the new role; a player who moves at once plays behind the card | 1280x800, a1s2. Play Role A: Right, Space, Space, Left, Left. When the "Take 2 of 2" card appears, wait about one second (long enough to read "Your earlier take replays beside you.") and press Space. Result: card still fully visible, HUD reads "Beat 2/5", Role B's first cell is a wait. Measured: Space at 522 ms lifts the card and records nothing; Space at 820 ms (card opacity 1), 1220 ms (0.8) and 1707 ms (0.1) each record a wait. Same on the phone with a tap on the stage at about 800 ms. Cause: `cardHoldMs` is 700 ms for a one-line card, then `fadeCard` leaves the card up for 0.15 s plus a 0.9 s fade while the phase is already `play` | Treat Space, Enter and a tap as "dismiss only" for as long as any part of the card is visible; or remove the card the moment play resumes; or keep the game in the interlude until the card has gone |
| R02 | minor | The first opening-night replay is too fast to follow. The pace is 1500 ms divided by the number of beats (floor 100 ms): a3s8, 13 beats and four actors, runs at about 115 ms a beat. The result card came up 4.1 s after my last key, title card included, and then covers the final tableau. The reward for the hardest scenes is the one you cannot see; the readable version is behind "Replay" (320 ms a beat, 6.5 s) | Solve any scene of 10 or more beats and watch without touching anything | Floor the first showing at about 220 ms a beat, or use the "Replay" pace whenever the player has not pressed a key; park the result card beside or below the stage as the stuck card now is |
| R03 | minor | At 1280x800 the stacked layout draws four-row scenes small. a3s4: stage canvas 1148 x 406 px, tiles 39 px, the map about 350 px wide in the middle of the curtains, beat numbers on the tape paths about 8 px. a3s8: tiles 41 px. The same a3s4 at 1366x650 (side layout) has tiles of about 59 px. On the 390x844 phone a3s4 has tiles of about 33 px and path numbers that are barely legible | Open Act III scene 4 or 8 at 1280x800, or scene 4 at 390x844 | Give the map more of the stage: trim the curtain valance, wings and footlights when the map is height-bound, or switch to the side layout at a wider range of window shapes |
| R04 | nit | The "ON TAPE" tag in the beat-track row head is clipped at 1280x800: it reads "ON TAPI" (element 196 px wide, content 207 px). Every Act III scene | Open a3s1 at 1280x800 and look at Role A's row label | Let the role head grow by 12 px or drop the letter-spacing on the tag |
| R05 | nit | Finale line with one ribbon missing: "32 of 33 ribbons won. The rest are still on offer." | Finish the game with exactly one ribbon missing | "The last one is still on offer." when one is left |
| R06 | nit | Once all 20 scenes are solved, the title button reads "Play again" and always starts Act I Scene 1, even with a rehearsal in progress saved for another scene; the Scenes page does not mark that scene either. The saved take is restored only if the player opens that scene from the Scenes page | Finish the game. Scenes, Act I Scene 3, press Right three times, reload the page. Title shows "Play again"; pressing it opens Scene 1 at beat 1. Scenes, Scene 3 opens at "Beat 4/7, Moves 3" | When a rehearsal is saved, label the button "Continue" and open that scene; mark it on the Scenes page |
| R07 | nit | "Prev role" still does not say on its face that it clears a take; on touch there is no tooltip, so the first warning is the toast after the fact. After Z the toast says "Role B restored" although it was Role A's cleared take (and Role B's beats) that came back | a1s3 on the phone: record Role A, make two moves as Role B, tap "Prev role" | Label it "Redo A" or "Re-record A" as the stuck card already does; toast "Role A's take is back" |
| R08 | nit | 1366x650, four-role scene, stuck card with a nudge: the beat track keeps only rows A and B in view; rows C and D (the two the player recorded) need scrolling inside the panel. The known-limitations file says "the last row" | 1366x650, a3s4: Hold through both takes, Retake, Hold, then N | Shorten the nudge card (drop the "Z steps back..." sentence when a nudge is showing) or hide the tape rows while the card is up |

No crash, no console error, no broken save and no wrong rule was found.

## 4. Blind play

Every scene was worked out from one screenshot of the opening position plus the beat track, then entered in one go. I plan before I press anything, so "first attempt" here is the best case, not what a human hand will do.

| Scene | Live takes recorded | Failed curtains | Result |
|---|---|---|---|
| a1s1 Enter, Stage Left | 1 | 0 unforced (4 forced on purpose for T08, 1 skip then return) | 6 moves, par 6 |
| a1s2 The Butler Holds the Door | 2 | 0 (several partial takes for T01) | par 7 |
| a1s3 Upstage First | 2 | 0 | 12 moves, par 11 (one bump on purpose for T04) |
| a1s4 As If It Were Open | 2 | 0 | par 6 |
| a1s5 Stage Door | 2 | 0 | par 10 |
| a1s6 After You | 2 | 0 | par 11 |
| a2s1 Pass the Prop | 2 | 0 | par 7 |
| a2s2 The Doorstop | 2 | 0 | par 15 |
| a2s3 Standing Room | 2 | 0 | par 17 |
| a2s4 Coat-tails | 2 | 0 | par 12 |
| a2s5 Foot in the Door | 2 | 0 | par 9 |
| a2s6 The Prop Room | 3 | 0 | par 21 |
| a3s1 Stepping on a Line | 1 | 0 | 4 moves, 1 flub |
| a3s2 New Blocking | 2 | 0 | 6 moves, 1 flub |
| a3s3 Double Duty | 2 | 0 | 13 moves, 1 flub |
| a3s4 A Comedy of Errors | 2 | 0 | 14 moves, 2 flubs |
| a3s5 Blink | 2 | 0 | 12 moves, 1 flub |
| a3s6 In the Way | 2 | 0 | 9 moves, 1 flub |
| a3s7 Standing In | 2 | 0 | 14 moves, 3 flubs |
| a3s8 Curtain Call | 2 | 0 | 13 moves, par 13, 2 flubs |

All 14 scenes of Acts II and III were solved on the first curtain, without a nudge, with no scene unlocked or skipped. 32 of 33 ribbons.

What that says about the design:
- The rules are small, exact and fair. Nothing behaved differently from what the screen led me to expect, and "a take records what you try" plus "a door cannot close on someone in it" carry a lot of puzzles.
- The best scenes are a2s5 (the crate as a doorstop that the other role then shoves past its own mark), a3s3 (making the tape push the crate onto the plate and stumble on it), a3s7 (blocking one step so that the tape's remaining script pins it to the plate) and a3s8 (one stumble that repairs both tapes). Those four have a real "aha".
- The stage directions give the idea away in most scenes ("There is a crate, there is a chute, and each of you has a door"; "it should have met a shut one for exactly one beat"). With the idea handed over, what is left is counting beats, and a careful player never needs the nudges, the tape preview or a second try. The nudges now make the directions' hints redundant; the directions could afford to say less.
- There is no scene where I had to experiment. For a game about rehearsal, the loop of try, watch it go wrong, adjust never had to happen. Human players will meet it through miscounting; the scenes themselves do not force it.
- Length: 20 scenes, about 215 key presses. A judge will see everything in 30 minutes, which is right for a jam, but there is nothing to come back for. Ribbons do not provide it (T11).

## 5. Judge scores

| Criterion | Score | Reason |
|---|---|---|
| Gameplay | 7.5 | Clean rules, instant undo across takes, live tape routes, nudges and skip that work, four memorable scenes. Held down by a flat difficulty curve (nothing in Acts II and III resisted a first attempt), directions that hand over the idea, automatic ribbons, short length, and one input trap right after every take (R01) |
| Creativity | 7.0 | Co-operating with your own recordings is an established puzzle genre. The theatre dressing is carried through everything, and locked tapes that you can only sabotage are a real twist with good consequences (a tape that pushes a crate, a tape pinned to a plate). It is a good variation, not a new idea |
| Polish | 8.5 | Coherent look, code-drawn art, readable HUD, sensible layouts at three sizes, a proper ending, correct and well written nudges, no visual breakage. Loses marks for the card that hides the stage while you can already move, a reward replay too fast to read, small maps in the biggest scenes at a common window size, a clipped label, and sound that still nobody has heard |
| Technical | 8.5 | 321 unit tests and a browser test pass, pure rules core, robust saving, zero console noise in a long session, no dependencies, no network. The DOM layer is covered only by the browser test; Chromium only |
| Overall | 7.7 | Weighted 40/30/20/10: 7.65 |

**Chance of winning a single $1,000 prize in an open game jam:** about 6 percent, with an honest range of 3 to 12 percent depending on field size and what the judges reward. It would place in the top tenth on polish and engineering in most open jams. It is unlikely to be the one entry a panel remembers: the idea is familiar, the game is quiet and cerebral with no music and unverified sound, and it is over in half an hour. If the challenge weights process documents and test evidence heavily, the chance is at the upper end of that range.

## 6. What I would do next, in order

1. Fix R01. It is the last trap a first-time player can hit in the first two minutes.
2. Slow the first opening-night replay and stop covering the final pose (R02). It is the game's reward and it currently flashes by.
3. Have a person listen to the sound, once, on speakers.
4. Enlarge the map in four-row scenes at 1280x800 and on phones (R03).
5. Trim the stage directions in Acts II and III so that the nudges, not the scene card, carry the hint; or add two or three scenes at the end that need a failed rehearsal to read.
6. Point the README's document table at this file and mark sections 3, 5 and 6 of `QA_REPORT.md` as historical in their headings (T12).

## 7. Developer response (2026-12-22)

Written by the development agent that made the fixes. Unit tests are in `tests/`, the browser test is `tests/e2e/smoke.mjs`. After this pass `npm test` runs 329 tests and `npm run e2e` solves all 20 scenes; screenshots, the coverage report and the trailer were made again from this code.

| ID | Status | What changed | Covered by |
|---|---|---|---|
| R01 | fixed | The between-takes card no longer goes away by itself and is never faded out over a running take. It waits for the player (Enter, Space, a tap, or a movement key once the card has been up for 350 ms), it is removed whole before play resumes, and the press that lifts it is never played. The card now says "Press Enter or Space to begin" ("Tap to begin" on touch). The typed-ahead guard stays, and a burst of one key (presses less than 180 ms apart) neither lifts the card nor reaches the new take, however long it runs: the second hole of T01. `src/ui/flow.js`, `src/ui/play.js`, `styles.css` | `tests/ui-flow.test.js`, "between takes": the three R01 tests (Space, Enter and taps at 0 to 5000 ms after the card; no beat shown while a card is up), "a deliberate step ... is not played", "T01: a long burst of one key". Browser test: Space at 800, 1700 and 3200 ms after the card (card opacity 1, nothing recorded), a step that only lifts, 30 Lefts at 55 ms, and a phone tap at 800 ms |
| R02 | fixed | The first replay runs at 300 ms a beat (eased only above 20 beats so that the replay stays under about six seconds; the longest shipped scene, 15 beats, takes 4.5 s) and the final pose is held for one second before the result card. With reduced motion the pace is the same and the actors do not glide. Any key still skips to the card. In the side layout the result card is placed in the side column when there is room (at 1280x800 with up to about three roles), so it does not cover the stage; in shorter windows and on phones it still comes up over the stage after the one-second pose. `src/ui/flow.js` (`openingPace`, `POSE_MS`), `src/ui/play.js` (`fitCard`) | `tests/ui-flow.test.js`, the three R02 tests under "opening night and the result"; the browser test checks the time from the last key to the card, and that the card is clear of the stage at 1280x800 |
| R03 | fixed | Two changes. Landscape windows up to 859 px high (was 719) put the stage beside the HUD, so the stage has the full height at 1280x800. And where a whole edge of a map is bare wall, part of that edge is drawn behind the curtains, valance or footlights; the tile cap went from 96 to 120 px. Measured tiles: a3s4 at 1280x800 81 px (was 39), a3s8 73 px (was 41); a3s4 at 390x844 39 px (was 33). `styles.css`, `src/ui/render.js` (`fitTiles`) | `tests/ui-render.test.js` "R03: all-wall edges tuck out of the box" (every tile that is not wall stays in view, for every scene); browser test: tile size of the tallest map at 1280x800 and 1366x650 and of the widest and tallest maps at 390x844 |
| R04 | fixed | The role head of the beat track is 224 px wide (was 196) and the tag has less letter-spacing. At 1280x800 the side layout now applies, which shows the tape badge instead of the words | Browser test, "R04", at 1280x900 where the stacked layout shows the words |
| R05 | fixed | "The last one is still on offer." when exactly one ribbon is missing. `src/ui/model.js` | `tests/ui-model.test.js` "finaleLine" |
| R06 | fixed | With a rehearsal saved for a scene that is open, the title button reads "Continue" and opens that scene, whatever else is solved; the Scenes page tags the scene "In rehearsal" and focuses it. `src/ui/main.js`, `src/ui/model.js` (`resumeIndex`) | `tests/ui-model.test.js` "R06"; browser test "R06" (the reviewer's steps: solve everything, start a scene, reload) |
| R07 | fixed | While there is an earlier role to go back to, the button shows a second line, "clears A's take", on every screen size. After undo the toast says "Role A's take is back". `index.html`, `src/ui/play.js`, `src/ui/flow.js`, `styles.css` | `tests/ui-flow.test.js` (toast); browser test "R07" on desktop and on the 360 px phone |
| R08 | fixed | In the side layout, while the stuck card shows a nudge, the card's advice line and the stage direction are hidden, so all four rows of the beat track stay in view at 1366x650. `docs/KNOWN_LIMITATIONS.md` now describes what is left | Browser test "R08" at 1366x650 and 1280x800; screenshot `not-working-1366x650.png` |
| Stage directions give the idea away | changed | Every stage direction in Acts II and III was rewritten except the finale's, which already kept to this: they set the scene and the goal and no longer say who does what or name the trick. Two Act II hints were cut back to the rule they teach. The first nudge of each of those scenes now points at the idea without naming roles, and the second is the explicit one (it took over what the first used to say). Maps, beat counts, pars and solutions are unchanged. Act I is unchanged because it teaches. `tools/design/draft.mjs`, built into `src/levels.js`; `docs/SCENES.md` | `tests/levels.test.js`, "nudges (PRD 4.7)": the claims of every nudge are still checked against the stored solutions, with the length and wording rules |
| T12 | partly | The README's document table now points to this file. The headings of `QA_REPORT.md` were not touched |

Not done, and why:
- No scenes were added, so the game is still short, and a player who plans every beat before moving can still solve a scene on the first attempt. The directions no longer hand over the idea, but whether a failed rehearsal is now needed was not measured: that needs another blind play-through.
- Sound has still not been listened to by anybody.
- Each take change now costs one deliberate key press or tap. That is the price of the rule "nothing is recorded behind a card".
- Windows a little over 859 px high (1440x900, for one) keep the stacked layout, where the tallest maps have tiles of about 51 px.
