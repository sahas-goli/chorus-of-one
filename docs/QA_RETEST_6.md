# Chorus of One: sixth review (blind play of the four new scenes)

Date: 2026-12-22

Reviewer: an independent AI review agent. I wrote none of the game, its scenes, tools, tests or documents. I changed no game file. My scripts and screenshots are in `review6/`.

## 1. Method

- Served the game with `node tools/serve.mjs 8106` and played it in headless Chromium through Playwright, deviceScaleFactor 1, real key presses about 170 ms apart, reading each scene from screenshots and the page text.
- Blind rule kept: before and during play I read only `README.md`, `index.html` and `tools/serve.mjs`. I did not open `src/levels.js`, `tests/`, other tools, `docs/SCENES.md` or any QA document, and called no test hook or game function. After play I read only section 7 of `docs/QA_RETEST_5.md` for the score scale.
- Order: Act I scenes 1 to 3 (each solved first try at par), then "Unlock all scenes" in Settings, then II-7, II-8, III-8, III-9 in that order.
- I skipped Act I 4 to 6, Act II 1 to 6 and Act III 1 to 7, so I met crates, the "record against a closed door" rule, door-following and tapes for the first time inside the target scenes. A human reaching these scenes in order would know those rules already.
- After solving each scene I went back and failed four curtains on purpose (every role holds) to read nudge 1, nudge 2 and the skip offer.
- Layout: each of the four scenes opened at 1366x650, 1280x800, 1440x900 and a 390x844 touch profile; DOM rectangles measured, screenshots inspected. Tile sizes are measured from the screenshots, accurate to about 2 px.
- Console errors, page errors, failed requests and HTTP 4xx/5xx were logged for the whole session.

## 2. The four new scenes

| Scene | Failed curtains before solving | Nudge 1 / nudge 2 / skip needed | Par | Stage direction | Nudge 1 | Nudge 2 | How it felt |
|---|---|---|---|---|---|---|---|
| II-7 Hold, Please (3 roles, 14 beats) | 0 | no / no / no | Met (23 of 23), Clean and Brisk | About right. It names the layout, not the timing | Correct and fair, but it assumes one particular solution (see W03) | Correct, close to a full solution. It describes a different order from the one I used; both work | Medium for me, hard for a human. The whole scene turns on counting that The Fool's round trip is 13 moves in 14 beats. I got that from the par (6 + 4 + 13 = 23), see W02 |
| II-8 Top Billing (3 roles, 14 beats) | 1 | no / no / no | Met (24 of 24), Clean and Brisk | About right, slightly cryptic: "nothing in there will hold it open for whoever comes last" only makes sense afterwards | Correct and fair. It states the rule I had to find by failing: a role can follow a lower one through a closing door, never the other way | Correct; it is the full solution in two sentences | The hardest of the four and the best. My first plan (the obvious one: Lead goes last) failed at beat 10 when The Rival could not follow The Fool through the door. The fix (crate as doorstop, go through in A, B, C order) was a real "aha" |
| III-8 The Unwitting Stagehand (3 roles + 1 tape, 13 beats) | 0 | no / no / no | Met (16 of 16), Improv and Brisk | Slightly too revealing. The title plus "walks over the plate" plus the crate drawn directly under the plate give the trick away before a move is made | Correct and fair | Correct; full solution | Easy to medium. A chain of four consequences, pleasing to watch, but readable from the opening picture. Zero slack: the last role arrives on beat 13 |
| III-9 In Order of Appearance (3 roles + 1 tape, 12 beats) | 0 | no / no / no | No par shown for this scene (Improv ribbon only) | About right. The title is the strongest hint | Correct. Says "higher-numbered role", but roles are lettered (W06) | Correct; full solution | Medium, only because II-8 had just taught me the ordering rule. Played cold it would be hard |

Totals: 1 failed curtain over four scenes, no nudge and no skip needed, par met wherever a par exists. I gave up on nothing.

How this compares with a human: I plan every beat on paper before touching a key, and I used the par as arithmetic. A human who plays by trying things will fail several curtains on II-7 and II-8 (my guess is 4 to 10 each) and 1 to 4 on the Act III pair. That is a real improvement on the difficulty complaint in the fifth review: these are the first scenes where the opening picture did not hand me the answer (II-8) or where the answer needed exact counting (II-7). All four have zero or one beat of slack, which makes them exact but also unforgiving: one wasted beat anywhere fails the curtain.

## 3. Layout of the four scenes

Captured with nudge 2 showing, which is the tallest state of the side panel.

| Viewport | Layout | Tile size II-7 / II-8 / III-8 / III-9 (px) | Clipping or overlap | Status line |
|---|---|---|---|---|
| 1366x650 | Stage left, panel right | 71 / 71 / 71 / 71 | None. No page scroll. Controls end 14 px above the bottom edge | One line each at the start. In Act III the status column is only 227 px wide next to the Watch tapes and Paths buttons, so "· 1 flub" wraps onto its own line once a tape flubs (W04) |
| 1280x800 | Stage left, panel right | 65 / 65 / 66 / 66 | None | Act II: no wrap. Act III: wraps from the first frame. III-8 shows four lines: "Take 1 of 3 + 1 on tape ·" / "Role B" / "Beat 1/13 · Your moves 0 ·" / "Par 16", with a separator dot left hanging at the end of two lines (W04) |
| 1440x900 | Stage on top, panel below | 60 / 63 / 58 / 84 | None. The map is letterboxed: in III-8 it fills about 640 of 1148 px of stage width | No wrap |
| 390x844 touch | Stacked | 31 / 31 / 31 / 31 | None. Direction text is cut to two lines with an ellipsis (it expands on tap by design) | No wrap at the start. Not checked with a flub count showing |

Notes: the larger 1440x900 screen gets smaller tiles than 1366x650 in three of the four scenes (58 to 63 px against 71 px) because it switches to the stacked layout. At 31 px tiles on the phone the numbered beat badges on the tape path are about 7 px across and cannot be read (W05).

## 4. Findings

| ID | Severity | What I saw | Exact reproduction |
|---|---|---|---|
| W01 | minor (design) | In II-7 and II-8 the first roles are recorded almost entirely blind. The doors they need are opened by roles not yet recorded, so every step says "Blocked" and the actor does not move: II-7 Role A, 5 of 6 steps; II-8 Role A, 10 of 11 steps; II-8 Role B, 4 of 7. You find out whether the plan works only in take 3, and a mistake in Role A costs all three takes again (42 key presses in II-8). The rehearse, see, adjust loop is long exactly where the puzzles are hardest | II-8: as Role A press Up, Space x3, Down x3, Left x7. The live text says "Blocked" from the second Down onward and the Lead never leaves the dressing room |
| W02 | minor (design) | The par in the status line gives away the structure of the zero-slack scenes. In II-7, par 23 with 14 beats can only be 6 + 4 + 13, which tells you The Fool makes the full round trip to the cellar plate with one spare beat. In II-8, par 24 confirmed my plan before I played it | Open II-7 and read "Beat 1/14 · Moves 0 · Par 23" before moving |
| W03 | nit | II-7 nudge 1 says to "work out how long the crate has to stay where it is" and nudge 2 has the crate wait on the green plate while The Rival "goes in late". My par solution did the opposite: The Rival went in early (beats 7 and 8), the Lead pushed the crate into the orange doorway on beat 9 and waited on the green plate himself. The nudges are true for one solution but read as if it were the only one | II-7: A = L, wait x3, L, L, wait x2, L, wait x3, L, L. B = wait x6, R, R, wait x3, R, R, wait. C = L, L, D, D, wait, U, U, R x7. Result: Bravo, 23 moves, Clean and Brisk |
| W04 | minor | Status line wraps in Act III scenes at 1280x800 from the first frame (two to four lines, hanging "·" at line ends) and at 1366 wide once a flub is counted ("Beat 12/12 · Your moves 20 · 1" / "flub") | 1280x800, open III-8, lift the card. Or 1366x768, solve III-9 and read the status on the Bravo screen |
| W05 | nit | Phone: the tape's numbered beat badges are unreadable at 31 px tiles | 390x844, open III-9, lift the card |
| W06 | nit | Nudges in II-8 and III-9 speak of "lower-numbered" and "higher-numbered" roles. Roles are lettered A to D everywhere else | III-9: fail two curtains, press N |
| W07 | nit | A nudge, once asked for, stays on the scene for good: after solving, after "Rehearse this scene again", after leaving and returning, and across a new browser context with the same storage. Nudge 2 is a full solution, so a replay for ribbons always has the answer on screen. I found no way to dismiss it short of Reset progress | III-8: fail three curtains, press N twice, quit to title, reopen III-8. Nudge 2 is still shown above the beat track |
| W08 | nit | In III-9 the Bravo card is drawn over the stage and hides two of the three actors standing on their marks, the picture the player just worked for. In the three-role scenes it sits in the side panel | 1366x768, solve III-9, wait for Bravo |
| W09 | nit | The rule that decides II-8 and III-9 (who may follow whom through a closing door) is not shown anywhere on the stage. In II-8 I learned it from a flub at beat 10 with no explanation other than "Role B flubbed"; the explanation exists only inside nudge 1. An earlier scene may teach it (I did not play II-4) | II-8: A = U, wait x5, D x3, L x5. B = D, D, wait, wait, D, L, D, wait, U, L, wait, wait, L, L. C = wait, wait, L x3, wait x4, L. Role B flubs on beat 10 |
| W10 | nit | Screen-reader text is not updated for a wait or an undo: the live region kept "Beat 5 of 14" while the visible status went to beat 6 and back to 5 | II-7: Space x3, Left, Space, Z, reading `#live` after each |
| W11 | nit | Phone, Scenes page: the floating mute button sits on top of a scene card title, the "Act III" heading breaks into "Act" / "III", and "Scene 7 ✓ In rehearsal" wraps to two lines | 390x844 touch, title, Scenes, scroll position as opened |
| W12 | nit | 1440x900 uses the stacked layout, so three of the four new maps are drawn smaller than at 1366x650 with wide empty stage on both sides (also reported as V01 in the fifth review) | 1440x900, open III-8 |

Console errors: 0. Page errors: 0. Failed requests: 0. HTTP errors: 0. No crash, no stuck state, and "Rehearsal restored" brought back an interrupted scene correctly after a context change.

## 5. Not tested

- Act I scenes 4 to 6, Act II scenes 1 to 6, Act III scenes 1 to 7 and 10, the curtain call and the credits screen.
- Sound (headless, nobody listened). Reduced motion. Reset progress.
- Touch input itself: no swipe or tap was sent. The phone profile was used for layout only, with keyboard input.
- Skip scene was seen on offer after four failed curtains but not pressed.
- Watch tapes (T) and Paths (G) were never needed and were not exercised.
- The test suite, coverage, the solver and the trailer script. Any browser other than Chromium. The hosted build.
- Whether the pars are truly minimal and whether III-9 really has a single solution.
- Status-line wrapping on the phone with a flub count showing.

## 6. Scores

Same scale as the fifth review.

| Criterion | Score | Reason |
|---|---|---|
| Gameplay (40%) | 7.8 | The four new scenes are the first that need exact counting and, in II-8, a plan that fails before the right one appears. Rules stayed exact and consistent. Held down by the blind recording of early roles (W01), the par leaking the answer (W02), a deciding rule that is only explained inside a nudge (W09), and by three of the four still falling to a first attempt when planned on paper |
| Creativity | 7.5 | Unchanged. III-8, where a blocked tape pushes a crate it never meant to touch, is the most original use of the tape idea I saw. The core is still a known genre |
| Polish | 8.5 | No clipping at four sizes, well written directions and nudges, good cards and ribbons. Loses marks for the status-line wraps (W04), the smaller stage at 1440x900 (W12), the Bravo card over the tableau (W08) and unheard sound |
| Technical (10%) | 8.5 | No console or page error in a long session, save and resume work, no dependencies or network. Test suite not run by me; Chromium only |
| Overall | 7.9 | Weighted: 0.4 x 7.8 + 0.3 x 7.5 + 0.2 x 8.5 + 0.1 x 8.5 |

**Chance of winning a single $1,000 prize in a small game jam:** about 8 percent, range 4 to 13. The entry is clean, complete and now has a real difficulty peak at the end of Acts II and III. It is still quiet, short and familiar at its core, and a panel that plays only the first ten minutes will not reach the scenes that are its best argument.

**The one change that would most raise the score:** shorten the feedback loop in the hard scenes. Let the player record roles in any order (or preview a take with the not-yet-recorded doors shown as they will be), so that a plan can be tested without typing Role A blind against closed doors and re-recording all three takes after every mistake. That turns the four best puzzles from "plan on paper or suffer" into the rehearse, fail, adjust loop the game is named for, and it is the difference a human judge will feel most.
