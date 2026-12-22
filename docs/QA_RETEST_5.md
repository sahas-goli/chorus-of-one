# Chorus of One: fifth review, blind play

**Date:** 2026-12-22

**Reviewer:** an independent AI review agent (Claude Code subagent), briefed as a strict contest judge and blind playtester. It wrote none of the game. It worked on a copy of the repository, added only this file and a `review5/` folder of its own scripts and screenshots, and changed no game file.

## 1. Method

- `node tools/serve.mjs 8105`, played in headless Chromium through Playwright at deviceScaleFactor 1, with real key presses. On the phone profile, touch swipes and taps were sent through the browser's touch input (CDP `Input.dispatchTouchEvent`) and Playwright taps.
- The stage is a canvas, so every scene was read from a screenshot of the opening position plus the text on the page (title, direction, hint line, status line, cards).
- Blind play: before all 20 scenes were solved I read only `README.md`, `index.html` and `tools/serve.mjs`. I did not open `src/levels.js`, `tests/`, `tools/qa*`, the solver, the search tool, the trailer script, `docs/SCENES.md` or any QA document, and called no test hook or internal function. After play I read `docs/QA_RETEST_4.md`, `docs/KNOWN_LIMITATIONS.md`, part of `src/ui/flow.js` (the key guard) and the media queries in `styles.css`.
- One fresh save, 20 scenes in order, nothing unlocked or skipped. Nudges were read afterwards by replaying each Act II and III scene and holding every role to a failed curtain four times.
- Viewports: 1280x800 (main play), 1440x900, 1366x650, 390x844 with touch and mobile emulation. 136 screenshots; the ones that carry a verdict were looked at.
- Console warnings, console errors and page errors were collected in every browser context: none appeared.

**Not tested:** sound (headless, nobody listened), reduced motion, "unlock all scenes", reset progress, mute, Firefox, Safari, real devices, the hosted build, `npm test`, `npm run e2e`, coverage, the trailer. R05 was checked by reading one line of code, not by play (I finished with 33 of 33 ribbons).

## 2. Blind play, Acts II and III

Act I, played quickly: 6 scenes solved, 2 failed curtains. Scene 3: the first step after lifting the take card with Enter was dropped (V04), which left Role B one tile short. Scene 6: I let Role A follow Role B into a tile on the same beat, which the turn order does not allow; that rule is first stated in Act II scene 4.

| Scene | Failed curtains | Nudge 1 / 2 / skip used | Stage direction | Nudge 1 | Nudge 2 |
|---|---|---|---|---|---|
| II-1 Pass the Prop | 0 | no / no / no | about right | helpful, correct | correct, full route |
| II-2 The Doorstop | 0 | no / no / no | about right; the title and the hint line ("A crate holds a plate down just as an actor does") give the idea | helpful, correct | correct, full route |
| II-3 Standing Room | 0 | no / no / no | about right | helpful, correct | correct |
| II-4 Coat-tails | 0 | no / no / no | about right; the hint line states the exact mechanic | helpful, correct | correct |
| II-5 Foot in the Door | 0 | no / no / no | about right; the title is the hint | helpful, correct | correct, full route |
| II-6 The Prop Room | 0 | no / no / no | about right | helpful, correct | correct |
| III-1 Stepping on a Line | 0 | no / no / no | about right (teaching scene) | correct, close to the answer | correct, full route |
| III-2 New Blocking | 0 | no / no / no | about right | helpful, correct | correct |
| III-3 Double Duty | 0 | no / no / no | about right; says nothing about the crate | helpful, correct | correct |
| III-4 A Comedy of Errors | 0 | no / no / no | slightly revealing ("one tape can do without", "that door is your only way in") | helpful, correct | correct |
| III-5 Blink | 0 (one retake of Role B before any curtain) | no / no / no | about right | helpful, correct | correct |
| III-6 In the Way | 0 | no / no / no | slightly revealing (says the plate is in the tape's path and that the tape overshoots) | helpful, correct | correct |
| III-7 Standing In | 0 | no / no / no | slightly revealing ("the tape needs none") | helpful, correct | plausible; it sends The Fool through first, I sent The Rival first and did not replay the nudge's order |
| III-8 Curtain Call | 0 | no / no / no | about right | helpful, correct | correct |

- All 14 scenes were solved at the first curtain, at par where a par is shown, with no nudge and no skip. 33 of 33 ribbons.
- No direction was too vague. None names the trick any more. Three still lean towards it, and two Act II hint lines and several titles do the pointing instead.
- "Correct" for a nudge means it agrees with the solution I had already played. All 28 nudges were read; each first nudge points at the idea without the route, each second nudge is explicit.
- III-5 was the only scene where I had to rehearse to learn something: the tape's drawn path stops at its first flub, so only recording Role B showed that the tape overshoots its mark. That was the best moment of the play-through.
- I plan every beat from a screenshot before pressing anything. A human will miscount and fail more curtains than this table shows.

## 3. Layout

| Viewport | Layout | Largest maps | Verdict |
|---|---|---|---|
| 1280x800 | stage left, side column right | III-8 tiles about 73 px, III-6 about 66 px, III-4 about 81 px | Good. Nothing clipped or overlapping. Status line wraps badly (V02) |
| 1440x900 | stacked: stage above, beat track and buttons below | III-8 tiles about 49 px, III-6 about 59 px | Nothing clipped. The map is smaller than at 1280x800 and sits in a wide empty proscenium (V01). Status line fits on one line here |
| 1366x650 | side column | III-8 tiles about 65 px | Nothing clipped; all four beat-track rows stay in view with a nudge showing. Status line wraps worst here (V02). The result card of a four-role scene covers the centre of the stage |
| 390x844 touch | stacked | III-8 tiles about 31 px, III-6 about 30 px | Playable; nothing off screen (page height equals the viewport). Path numbers are tiny. Status line breaks "2 / flubs" (V02). Scenes page can open scrolled (V07) |

Title, Scenes page, take cards, stuck card, result card and curtain call all looked right at 1280x800. Swipes moved, a tap waited, a tap on a card lifted it and recorded nothing.

## 4. Cards, undo, finale

- **Between-takes card.** Stayed for 30 s untouched. Enter, Space, an arrow key and a mouse click on the stage each lifted it and recorded nothing (status stayed "Beat 1"). Z on the card goes back to the previous role's last beat; P goes back a role; H and letter keys do nothing.
- **First card of a scene.** An arrow or WASD key lifts it and is played as a move (V03). Space, Enter, H and Z lift it and record nothing.
- **Stuck card.** Sits in the side column (or under the stage in the stacked layout) and never covered the actors. Offers Undo a beat, Retake and Re-record Role X; "Need a nudge?" after the second failed curtain, "Another nudge" straight after the first nudge, "Skip scene" after the fourth. Seen in all 14 Act II and III scenes.
- **Skip.** On a fresh phone profile, Act I scene 2 after four failed curtains: Skip opened scene 3; the Scenes page read "1 of 20 scenes solved · 1 skipped", scene 2 tagged "Skipped", scene 4 still locked. Skipping the already solved last scene went to the Scenes page and left it solved.
- **Undo.** Z took back one beat at a time, also after a failed curtain (three presses from "Beat 7/7, Moves 10" to "Beat 5/7, Moves 9"). After P, Z restored Role A's take and Role B's two beats; toast "Role A's take is back".
- **Curtain call.** Solving III-8 gave a "Curtain call" button, then the finale: four roles on stage, confetti, "Every part played and all 33 ribbons won. A full house, on its feet.", "Skip" turning into "Credits". The replay of III-8 before the result card took about 7.5 s from my last key at 1366x650.

## 5. Fixes R01 to R08 from the fourth review

| ID | Verdict | What I saw |
|---|---|---|
| R01 card between takes | holds | Card stays until lifted (30 s); the lifting press is never recorded. Side effect: V04 |
| R02 replay pace and result card | holds | Replay is readable (about 7.5 s for 13 beats including the pose). At 1280x800 the result card of III-8 sat in the side column clear of the stage; at 1366x650 and on the phone it covers the stage, as documented |
| R03 small maps at 1280x800 | holds at 1280x800 | III-4 about 81 px, III-8 about 73 px. The same problem now shows at 1440x900 (V01) |
| R04 clipped "ON TAPE" | holds | 1280x800 shows the tape badge; at 1440x900 "The Lead ON TAPE" is complete |
| R05 "the last one" wording | not tested by play | The line exists in `src/ui/model.js`; I never had exactly one ribbon missing |
| R06 Continue | holds | All solved, three steps into I-3, reload: title button "Continue", Scenes card tagged "In rehearsal" and focused, Continue reopened the scene at "Beat 4/7, Moves 3" |
| R07 Prev role label and toast | holds | Button shows "clears A's take" (also seen on the phone); toasts "Role A's take cleared · Z brings it back" and "Role A's take is back" |
| R08 beat track at 1366x650 | holds | III-4 with a nudge showing: four rows at y 384 to 516, buttons at 553, no scrolling inside the track; the stage direction is hidden while the nudge shows |

## 6. Findings

| ID | Severity | What I saw | Reproduction |
|---|---|---|---|
| V01 | minor | A larger window draws a smaller map. Landscape windows 860 px high or more use the stacked layout: at 1440x900 III-8 has tiles of about 49 px (73 px at 1280x800) and III-6 about 59 px (66 px), with wide empty stage on both sides. 1440x900 is a very common laptop size. Listed in the known limitations | Open Act III scene 8 at 1440x900, then at 1280x800, and compare |
| V02 | minor | The status line wraps at arbitrary points in tape scenes, while about 400 px of the side column below it are empty. 1280x800, III-6: "Take 1 of 2 + 1 on tape ·" / "Role B". 1366x650, III-8 after a failed curtain: "... 2 on tape · Role" / "D" and a last line "· 2 flubs". 390x844, same state: "Par 13 · 2" / "flubs" | Open Act III scene 8 at 1366x650, hold both roles to the curtain, read the two status lines beside "Watch tapes" |
| V03 | minor | The first card of a scene says "Press any key to begin", and an arrow or WASD key that lifts it is also played as the first move. The between-takes card never plays its lifting key, so the two cards behave differently. By the comment in `flow.js` this is intended | Scenes, Act I scene 3. With the card up press Up: card gone, status "Beat 2/7 · Moves 1" (a bump into the wall, counted) |
| V04 | minor | After Enter or Space lifts the between-takes card, movement keys are dropped without any sign for 400 ms. Measured: a step 0, 60, 120, 200 and 300 ms after Enter is not played; at 450 ms it is. In Act I scene 3 I played Enter then six steps 230 ms apart; the first was dropped and the curtain failed | Act I scene 3, record Role A. On the "Take 2 of 2" card press Enter and Right within a third of a second: status stays "Beat 1/7" |
| V05 | minor (design) | For the second review running, no scene in Acts II and III resisted a first attempt, and no nudge was needed. The directions no longer name the trick, but titles ("The Doorstop", "Foot in the Door", "Coat-tails", "Blink"), two hint lines and three directions still point at it. The game is over in about 30 minutes | Section 2 |
| V06 | nit | "Press any key" is not any key: X and Tab leave the first card up. On the between-takes card H does nothing, though it lifts the first card | Any scene, first card, press X |
| V07 | nit | Phone, Scenes page opened from the in-game menu: the page is scrolled 31 px, so the "Scenes" heading is cut off at the top | 390x844 touch: skip Act I scene 2, lift the card in scene 3, Menu, Scenes |
| V08 | nit | No card or pause marks the start of Act II or Act III; the next scene's take card simply says "Act II · Scene 1" | Solve Act I scene 6 and press Enter |

No crash, no console message, no broken save, no rule that behaved differently from what the screen said.

## 7. Scores

| Criterion | Score | Reason |
|---|---|---|
| Gameplay | 7.5 | Exact, fair rules; undo across takes; tape paths; nudges and skip that work. III-3, III-5, III-7 and III-8 have a real idea each. Held down by the flat difficulty (V05), the short length and two small input traps (V03, V04) |
| Creativity | 7.5 | Playing beside your own recordings is a known genre. Tapes you cannot re-record and can only obstruct are a real twist, and the theatre theme runs through every screen and every line of text |
| Polish | 8.5 | Consistent code-drawn look, good cards, a proper ending, well written nudges, no visual breakage at four sizes. Loses marks for the smaller map at 1440x900, the status-line wraps, and sound that nobody has heard |
| Technical | 8.5 | No errors in a long session, save and resume work, touch works, no dependencies or network. I did not run the test suite; Chromium only |
| Overall | 7.8 | |

**Chance of winning a single $1,000 prize in a small contest:** about 7 percent, range 4 to 12. It is clean and complete and would sit near the top on polish and engineering. It is unlikely to be the entry a panel remembers: quiet, short, familiar at its core, and easy for anyone who plans.

**The single change that would most raise the score:** add three or four late scenes that cannot be read off the opening picture (for example tapes whose path is hidden past their first flub, as in III-5), so that the rehearse, fail, adjust loop the game is named for actually has to happen. That lifts gameplay and length together. The cheapest polish win is to use the side layout at 1440x900 as well (V01).

## 8. Developer response (2026-12-22)

Written by the development agent that made the fixes. Nothing above this heading was edited. The review played the 20-scene build; the fixes were made on the current 24-scene build, where the old III-8 (Curtain Call) is III-10. No scene, solution, par or rule changed (`src/levels.js` and `src/core/` are untouched). After this pass `npm test` runs 346 tests, `npm run coverage` reports 99.92 percent of lines, and `npm run e2e` solves all 24 scenes; screenshots and the trailer were made again from this code.

| ID | Status | What changed | Covered by |
|---|---|---|---|
| V01 | fixed | The side layout (stage left, side column right) is now also used by landscape windows taller than 859 px that are at least 1.4 times as wide as they are high, which takes in 1280x900, 1440x900, 1680x1050, 1920x1080 and 2560x1440. The side column is capped at 34 rem so the stage gets the rest. Measured tiles at 1280x800, 1366x650, 1440x900, 1920x1080: III-8 (11x7) 66, 71, 75, 102 px; III-9 (11x5) 66, 71, 75, 102; III-10 (10x8, the review's III-8) 73, 65, 83, 114; II-7 and II-8 (11x7) 66, 71, 75, 102. At 390x844 they are 31, 31, 34, 31 and 31 px, as before. Squarer windows (1280x1024, 1600x1200) keep the stacked layout, because it draws the 11-tile maps larger there (III-8 at 1280x1024: 79 px stacked, 66 px side). Still open in those windows: the two maps that are eight rows high are drawn smaller than at 1280x800 (III-10: 68 px at 1280x1024, 53 px at 1100x900, 73 px at 1280x800); it is listed in the known limitations. `styles.css` | Browser test "V01": the nine largest maps at 1280x800, 1366x650, 1280x900, 1440x900 and 1920x1080: stage beside the track, nothing overlapping or outside the window, every beat-track row in view, no page scroll, and tiles at 1280x900, 1440x900 and 1920x1080 no smaller than at 1280x800. 1680x1050 and 2560x1440 were measured by hand (93 and 120 px for III-8). Screenshot `play-1440x900.png` |
| V02 | fixed | Each status line is built from parts, and each part is a span that cannot wrap; the " ·" stays at the end of the part before a break. So "Take 1 of 2 + 2 on tape ·" / "Role D" can still take two lines in the narrowest side column, but "Role" / "D", "2" / "flubs" and a line that starts with a dot cannot happen. Par is its own part. `src/ui/model.js` (`statusLine`), `src/ui/play.js`, `styles.css` | `tests/ui-model.test.js` "V02"; browser test "V02" with the longest lines (a four-role tape scene one beat before its curtain, par and flubs showing) at 1280x800, 1366x650, 1280x900, 1440x900, 1920x1080 and 390x844 |
| V03 | fixed | No key that lifts a scene's first card is played. An arrow or WASD key lifts the card like any other game key, and play starts with the next press, which is taken at once. The comment in `flow.js` says so | `tests/ui-flow.test.js` "V03"; browser test "V03" (arrows, W and D on the first card: "Beat 1 · Moves 0") and "F06" (the three steps after the lifting key are all played) |
| V04 | fixed | The 400 ms dead time is gone. After the between-takes card is lifted, only a press less than 100 ms after the lifting press (or after another dropped press) is dropped; a press 120 ms after it is played. That holds for every way of lifting the card, a step included (it was 180 ms there). A held key never lifts a card: the keyboard layer already drops auto-repeat for every key but Z, and a held Z is now ignored while a card is up. Cost: mashing Space slower than ten times a second at the end of a take can now put a wait into the next take; the typed-ahead guard before the card comes up, and the burst rule for steps while it is up, are unchanged. `src/ui/flow.js` (`LIFT_GUARD_MS`), `src/ui/input.js` | `tests/ui-flow.test.js` "V04" (steps 0 to 450 ms after each way of lifting; the review's Enter plus steps 230 ms apart; held keys); `tests/ui-render.test.js` (the held flag); browser test "V04" (Enter, then a whole take typed 150 ms apart, is solved) |
| V05 | not changed here | A design finding about difficulty. It is the subject of the level design pass that added II-7, II-8, III-8 and III-9 (see `docs/SCENES.md`); those four scenes have not been played blind yet | |
| V06 | fixed | Both cards now read "Press Enter or Space to begin" ("Tap to begin" on touch), so the card no longer promises "any key". Any game key still lifts the first card, and H and T now lift the between-takes card too (G as well), as they do the first card. Keys the game does not use (X, Tab) still do nothing. Z and P on the between-takes card keep their meaning (back a beat, back a role). `src/ui/play.js`, `src/ui/flow.js` | `tests/ui-flow.test.js` "V06"; browser test "V06" |
| V07 | fixed | The Scenes page now opens scrolled to the top and scrolls only as far as it takes to show the scene that has the focus. In the review's case the page stays at 0 (it was 31 px). When the focused scene is far down the list the page still scrolls to it. `src/ui/main.js` | Browser test "V07" at 390x844 with the third scene next, from the in-game menu |
| V08 | fixed | Acts II and III open with a title card before the first card of their first scene: "Act II", "Props", "Crates, plates and tight timing." and "Act III", "Tapes", "Locked takes you can only get in the way of." The names are the ones the Scenes page already used. The card waits like the others, no key on it is played, and it is announced to screen readers. It is shown when the act is reached by playing on (Next scene or Skip scene) or from the Scenes page or the title button, once per act for each time the page is opened, and never on a restart or over a restored rehearsal. With reduced motion it does not animate. `src/ui/model.js` (`ACTS`, `actCardFor`), `src/ui/flow.js`, `src/ui/play.js`, `styles.css` | `tests/ui-model.test.js` and `tests/ui-flow.test.js` "V08"; browser test "V08" (both acts, reached from the scene before; shown once; reduced motion). Screenshot `act-card.png` |

Also in this pass: `tools/trailer.mjs` pauses about two seconds less in all, and two runs came out at 32.6 s and 32.4 s (the check is 28 to 35 s); sections 3, 5 and 6 of `docs/QA_REPORT.md` carry a dated note that they describe the 18-scene build.

Not done: nothing here was checked in Firefox or Safari or on a real phone, and nobody has listened to the sound. The window sizes above were checked in headless Chromium only.
