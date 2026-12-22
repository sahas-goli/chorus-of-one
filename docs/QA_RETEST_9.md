# Chorus of One: ninth independent review (re-test of the fixes for Y01 to Y08)

Date: 2026-12-22

Reviewer: an independent review agent that wrote none of the game. I changed no game file. This report is the only file I added to the repository. My scripts and screenshots are in a scratch folder `review9/` outside the repository.

## 1. Scope and method

- Scope: only the fixes made after the eighth review (`docs/QA_RETEST_8.md`, findings Y01 to Y08, answered in section 13 of `docs/QA_REPORT.md`), plus whatever broke on the way.
- Served the game with `node tools/serve.mjs` on a free port and played it in headless Chromium through Playwright with real key presses, mouse clicks, touch taps and touch swipes. I read the screen through screenshots, the visible text and the `aria-live` region. I called no test hook and no game function. Two timing measurements read the `hidden` state of the toast element from the page.
- Blind rule kept: I read `README.md`, `index.html`, `tools/serve.mjs` (first lines), `docs/KNOWN_LIMITATIONS.md`, `docs/QA_RETEST_8.md` and section 13 of `docs/QA_REPORT.md`. I did not open `src/levels.js`, `tools/design`, `docs/SCENES.md`, `tests/` or any stored solution. The key lines for I-6 and for takes 1 and 2 of II-8 are the ones printed in finding Y01 and Y02 of the eighth review. I-4, take 3 of II-8 and all of III-10 I worked out from the screen.
- Sizes: 1366x650 and 1440x900 with a mouse and keys, 1280x800 for one layout measurement, 390x844 and 360x640 with a touch profile (taps and swipes for III-1, taps and keys for the rest).
- Nine browser contexts, each a fresh save. I-4, I-6, II-8, III-2 and III-10 were opened with "Unlock all scenes"; III-1 and III-2 were also reached by the jump link on a fresh save.
- Not run: the test suite, the hosted build. Not heard: the sound.

## 2. What I played

| Scene | Result | Failed curtains | Notes |
|---|---|---|---|
| III-1 (jump link, fresh save; desktop and both phones) | Solved, Improv | 0 | Used the eighth review's line. On the phones by swipes and the Hold button |
| I-4 | Solved, Clean and Brisk, par 6 | 1 (on purpose) | Recorded Role A wrong on purpose, saw the real flubs in take 2, re-recorded Role A from the card with a reload in the middle |
| I-6 | Solved, Clean and Brisk, par 11 | 0 | The eighth review's line that used to raise the false warning |
| II-8 Top Billing | Solved, Clean and Brisk, par 24 | 4 (all on purpose or my own script's slip) | Takes 1 and 2 from the eighth review, take 3 worked out. Also played with a re-record of Role A in the middle of take 2, a reload, undo and Prev role |
| III-2 | Not solved (used for layout and toast checks only) | 1 at each of five sizes (on purpose) | |
| III-10 Curtain Call | Solved, Improv and Brisk, par 13 | 0 | Planned from the first screenshot. Then the curtain call and the credits |

No console error, no page error, no failed request and no request outside the local server in any context. No stuck state.

## 3. The fixes, one by one

**Y01 (false "that will be a flub" in a blind take): fixed.**

- I-4, take 1: Up into the wall on beat 1 shows "Blocked by a wall: on opening night that will be a flub · Z takes it back" (correct: the role stands where it will stand). After Right, Right, Right (the third bumps the shut door, free, no toast), Up into the wall shows nothing. Undo back to before the door bump, Up: the warning is shown again. Retake, Up: shown again. So the switch follows the take's real history through undo and retake.
- I-6, take 1, the eighth review's line (Left, Left, Right, Down, Right, Right, Right, Down): no toast on the last Down. Take 2 as in that review: "11 moves (par 11) · no flubs".
- II-8, take 1 (Up, Space x3, Down x3, Left x7): no toast on any of the nine blocked beats. Nothing is left over the take 2 card.
- II-8, re-recording Role A in the middle of take 2 (Role C still without a take): the same line again raises no warning, also after a page reload and two undos.
- III-10, take 1: Role C ends the blind take against a crate and a shut door; no warning.
- Real flubs are still flagged once the whole cast is on stage. I-4 with a deliberately wrong Role A (Right, Right, Right, Up, Down): in take 2 "Role A flubbed: a wall was in the way", a red cell on the beat track, "1 flub" then "2 flubs" in red, and the failed card. II-8 take 3 with Role C standing still: "Role A flubbed: the green triangle door was shut" and then "a wall was in the way" on each beat, count in red up to 14.
- The cost named in the known limitations is real and small: in the I-4 case above, the Up and Down after the door bump are true flubs and nothing says so until take 2. Take 2 says it at once and the card offers "Re-record Role A".

**Y02 ("N blocked so far" in middle takes): fixed, with two small faults (Z01, Z02).**

- II-8, take 2: from beat 7 the status line reads "1 blocked so far" up to "8 blocked so far" in the same muted colour as the rest of the line. One toast in the take: "Role A is blocked so far: the green triangle door was shut. A role still to come may clear the way". The beat-track cells are dashed, not red. Take 3 with the cast complete goes back to red flub wording.
- III-2 take 1 and III-10 take 1 show the same for a tape that is held up by a door a later role will open.
- Is it clear? Yes. The count is calm and the sentence is true. Is it annoying? No: one toast per take is the right amount. What is wrong is the other direction: the one sentence is long, it is up for about two seconds, and it does not come back (Z01).

**Y03 (the way back to Act III): fixed.**

- Fresh save: the title shows "Short of time? Jump to Act III: locked tapes" (at 1440x900 with "The unusual part is the tapes." in between). After III-1 is solved and "Quit to title": the button says "Continue" and the line under the menu reads "Where you left off: Back to Act III". It opened III-2. It is 44 px high on both phones.
- With a rehearsal of III-2 saved in the middle of a take, the link is hidden and Continue reopens III-2 at the right beat. Consistent with the known limitations.
- III-1 cold: understandable. The first card has four short paragraphs (the stage direction, ON TAPE, Watch tapes, "New here?" with the controls and the goal; on touch it says "Swipe to move, tap to wait"). The numbered floor path of the tape shows that it walks one tile past its mark, and the hint under the stage says what standing in its way does. On both phones the whole card fits without scrolling.
- I could not test the two cases where the link should be hidden for other reasons (Act III fully solved; Acts I and II fully solved so that Continue already leads to Act III).

**Y04 ("Back to your take"): fixed.** III-1: T, then Space twice quickly: the first Space stops the tapes and shows "Back to your take", the second is played (beat 2). The same after a swipe on a phone, and for R. The line is gone by the next beat.

**Y05 (toast left over a card): fixed.** III-2 take 1 (Up, Up, Space, Right, H): the "blocked so far" line is up during the hold and is gone when the take 2 card appears. In I-4 and II-8 no flub toast was over the failed card or the next take's card.

**Y08 (texts): fixed.** (a) `README.md` says eight reviews and links this series. (b) and (d) `docs/KNOWN_LIMITATIONS.md` describes Play and Continue, the link, and the limit left of Y01 as I saw them. (c) After III-10 was solved through "Unlock all scenes" the curtain call said "You took your bow with 2 of 40 ribbons. 23 scenes are still waiting to be solved." and the credits said "You took your bow, and the house is on its feet. 23 scenes are still waiting for you."

**Y06 and Y07 (not changed): how bad are they?** Not bad.

- Y06: the role chips measure 58 by 28 px at 390x844 and 52 by 28 px at 360x640. They have a dashed outline when they can be tapped. The same action is on the failed card as "Re-record A" and "Re-record B", 98 by 44 px, with the sentence "Re-record one role: the rest are kept." A phone player who wants to re-record before any curtain has failed has only the chip. Small, but it is a second way in, not the only one.
- Y07: the two round buttons are 44 px, and the tape one carries the same reel symbol as the ON TAPE badge on the first card, two lines above the words "Watch tapes". A player can match them. A label would still be better.

## 4. Phone sizes (390x844 and 360x640)

- Title, act card, first card of III-1, play screen, "Back to your take", Bravo card, the Interval menu, Settings, Scenes page, II-8 first card, take cards, failed card with four buttons, III-2 failed card: all inside the window, no horizontal scroll, nothing clipped except the stage direction (cut with an ellipsis on purpose).
- Bravo card: stands below the beat track at both sizes, covers no actor and not the status line.
- Failed card: four buttons in one row at both sizes (Undo, Retake, Re-record A, Re-record B), each 44 px high.
- Scenes page: two columns, readable, about 2800 px long. Act III starts far below the fold; the note at the top says where the tapes are.
- Toasts: a flub toast is two lines (50 px high), the "blocked so far" toast is three lines (68 px high) and at 360x640 it lies over the top row of the II-8 map for the two seconds it is up (Z01).

## 5. Findings

| ID | Severity | What I saw | Steps to reproduce | Suggested fix |
|---|---|---|---|---|
| Z01 | minor | The one "blocked so far" line of a take is 21 words long and is on screen for about 2.2 seconds (measured twice). It is not shown again in that take: not after undo, and not after Retake. If Retake's own toast ("Take cleared · Z brings it back") is still up when the first blocked beat comes, the line is never shown at all in that take. On a desktop the count has a tooltip with the rule; on a phone there is nothing else. At 360x640 the line takes three lines in a pill-shaped box and covers the top row of the map (in II-8: the blue plate and the tile above the crate) | II-8, take 1: Up, Space x3, Down x3, Left x7. Take 2: Down, Down, Space x4: the line shows at beat 7 and is gone about 2.2 s later. Press R, wait three seconds, Space x6: "1 blocked so far" is in the status line, no line is shown. For the cover: the same at 360x640 | Keep the line up for 4 to 5 seconds, or until two more beats have been played. Shorten it ("Role A blocked so far: green triangle door shut. A later role may open it"). Show it again after Retake. On a phone, let a tap on the count show the rule that the tooltip gives |
| Z02 | minor | In Act III the status line is narrower (the Watch tapes and Paths buttons sit beside it) and "· N blocked so far" does not fit: the line breaks after a dangling "·" and becomes two lines the moment the first move is blocked. On desktop the beat track jumps down 21 px in the middle of a take; on a phone the track stays and the stage is redrawn 13 px smaller (498 to 485 px at 390x844, 294 to 281 px at 360x640). When the cast is complete and the count becomes "N flubs" the layout jumps back (not at 1280x800, where "4 flubs" wraps too). Acts I and II are not affected | Unlock all scenes, III-2, take 1: Up, Up, Space, Right. Watch the beat track when "1 blocked so far" appears. Seen at 1440x900, 1366x650, 1280x800, 390x844 and 360x640 | Always give the status two lines of height in Act III, or use a shorter text there ("1 blocked"), and keep the separator with the words that follow it |
| Z03 | nit | A tape that the live role itself stands in front of is counted as "blocked so far" while another role is still to come, and the count's tooltip says "A role still to come may clear the way". Nobody will clear it: it is the player's own doing and it will be a flub on opening night. No toast says the wrong thing (none is shown for this case), so only the count and its tooltip are loose | III-10, take 1: Right, Right. Status: "1 blocked so far" for Role A, which the live role has just blocked | Count a role blocked by the live role as a flub at once, or word the tooltip for both cases ("Counted as flubs only on opening night") |
| Z04 | nit | For a screen reader the middle take is as chatty as before: "Role A is blocked so far." is announced on every beat (eight times in II-8 take 2), although the visible line was reduced to one per take | II-8 take 2 as in Z01, read the `aria-live` region after each beat | Announce it once per take with the reason, like the visible line |
| Z05 | nit | Carried over, unchanged, as section 13 says: role chips of 58 by 28 px (52 by 28 at 360x640) and unlabelled Watch tapes and Paths icons on phones. See section 3 for why I rate both as nits | 360x640, III-2 | A chip 44 px high; a label under the icons, or the icon drawn beside the words "Watch tapes" on the first card |

No major finding. Two minor, three nits.

Observations that are not defects:

- A free bump on a shut door in a blind take shows nothing but a dashed cell on the beat track. With the wall warning now silent after it, the last part of such a take runs without any feedback. I-4's hint explains the rule and the dashed cells are readable, so I do not list it; a one-time line such as "Free bump: a later role can open this" would make the silence clearer.
- A press of Enter in the second after the last beat of a take, while the curtain comes down, is dropped; the card then needs another press. The known limitations say so.
- As in the eighth review, II-8 and III-10 fell on the first real curtain to a plan made from the opening screenshot. The answers are exact (both at par). A person will fail more curtains than I did.

## 6. Regressions looked for and not found

- Re-record one role from the failed card (I-4) and by key 1 in the middle of a take (II-8): the other takes are kept, the set-aside take comes back at its beat ("Role B's take is back where you left it, at beat 4"), Z straight after puts the old take back.
- Reload in the middle of a re-recording, then Continue: restored at the right beat with "Rehearsal restored" (I-4 and II-8).
- Undo across a free door bump, undo at the failed card, Retake, Prev role followed by Z ("Role A's take is back").
- Six waits typed 60 ms apart in the middle of a take: all six played.
- The six-button failed card at 1366x650 (II-8 after four failed curtains: Undo, Retake, two re-records, nudge, Skip scene): two rows, nothing clipped.
- Door announcements in II-8 and III-10 matched the picture, including "the door is held open from the doorway" for the crate in the doorway.

## 7. Not tested

- Sound (headless, not heard).
- Browsers other than Chromium; a real phone; the hosted build.
- Every scene not named in section 2 (18 of 24).
- The test suite, coverage and the solver.
- Reduced motion, mute, reset progress, landscape phones.
- The nudges (none was opened), and Skip scene.
- The link's two other hidden states (see Y03 above), and a blind take in which the live role bumps another actor instead of a door or a crate.

## 8. Scores

Same scale as the sixth to eighth reviews.

| Criterion | Score | Eighth review | Reason |
|---|---|---|---|
| Gameplay and fun (40%) | 8.3 | 8.1 | The false warning is gone and the middle takes read truthfully, so the feedback in a multi-take scene is now right from the first beat to the last. The way back to Act III closes the trap for a hurried judge. Still held down by hard scenes that a planner solves on the first curtain, by a blind-take ending with no feedback at all, and by a "blocked so far" sentence that is easy to miss (Z01) |
| Creativity and originality (30%) | 7.5 | 7.5 | Unchanged. Layered self-recording is a known idea; locked tapes that can only be obstructed are this game's own and III-10 uses them well (one deliberate block puts two tapes right) |
| Polish and presentation (20%) | 8.6 | 8.5 | No untrue toast, no toast left over a card, correct credits line, clean phone cards. A layout jump in Act III when the new count appears (Z02) and a three-line toast over the map at 360 px (Z01) are new and small |
| Technical execution (10%) | 8.9 | 8.8 | No error in nine contexts; the new "off plan" state holds through undo, retake, re-record and reload. Chromium only; tests not run by me |
| Overall | 8.2 | 8.1 | 0.4 x 8.3 + 0.3 x 7.5 + 0.2 x 8.6 + 0.1 x 8.9 = 8.18 |

**The one change that would most raise the score now:** Z01 and Z02 together are an hour's work and remove the last rough edge of the new wording. Beyond that the score is limited by the design (how much of the fail-and-adjust loop a planning player sees), not by defects.
