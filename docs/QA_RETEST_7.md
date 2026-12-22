# Chorus of One: seventh independent review (re-record one role)

Reviewer: an independent review agent that wrote none of the game. I changed no game file. This report is the only file I added to the repository. My scripts and screenshots are in the scratch folder `review7/` outside the repository.

## 1. Method

- Served the game with `node tools/serve.mjs 8377` and played it in headless Chromium through Playwright with real key presses, mouse clicks, touch taps and touch swipes. I read the screen through screenshots and the visible page text. I called no test hook and no game function.
- Blind rule kept: before and during play I read only `README.md`, `index.html` and `tools/serve.mjs`. After play I read section 6 of `docs/QA_RETEST_6.md` for the score scale and nothing else.
- Desktop play at 1366x650. Layout checks at 1366x650, 1280x800 and 1440x900. Phone play with a touch profile at 390x844 and 360x640.
- Honest limit on "trial and error": I worked out most layouts in my head from the first screenshot before pressing keys, so I failed fewer curtains than a human would. Where I failed, the failure was a real timing mistake that I then repaired in the game, mostly with the new re-record feature.
- I did not hear the sound and I did not run the test suite.

## 2. What I played

| Scene | Result | Failed curtains | How the failure was repaired |
|---|---|---|---|
| I-1 | Solved, Clean and Brisk | 1 | Retake (R) |
| I-2 | Solved, Clean and Brisk | 0 | |
| I-3 | Solved, Clean | 1 | "Re-record Role A" on the failed card |
| I-4 | Solved, 1 flub | 0 | |
| I-5 | Solved, Clean and Brisk | 1 | Retake Role B |
| I-6 | Solved, Clean and Brisk | 0 | |
| II-4 | Solved, par | 2 (one was my own repeat while testing undo) | Key 1, re-record Role A |
| II-7 | Solved, par 23 | 1 | Key 1, re-record Role A |
| II-8 | Solved, par 24 | 1 | Key 1, re-record Role A |
| III-9 (desktop) | Solved, Improv | 3 | Keys 2, 3 and 4, one role at a time |
| III-9 (phone, taps and swipes) | Solved, Improv | 6 (4 forced on purpose to reach the six-button card) | "Redo B", "Redo C", "Redo D" |

No console error, no page error and no stuck state in the whole session (desktop and phone).

## 3. Answers to the seven questions

**1. Would a player find re-record without the help? Is it explained at the right moment?**
Yes, at the first failed curtain in a scene with two or more roles. The failed card says "Or re-record one other role: the rest are kept" and has one "Re-record Role X" button per earlier role. I met it in I-3 and it did what it said. On entry a toast says "Re-recording Role A, the other takes are kept, Z now puts the old take back", and the status line reads "Re-recording Role A, the other takes replay". That is clear and well timed.
Before a curtain fails it is much less findable. The role badges in the role list get a thin dashed outline and a tooltip, and nothing else points at them. No scene hint mentions keys 1 to 4. The I-3 hint teaches P instead, which clears a take (X01). On a phone the card drops the explaining sentence and the buttons read "Redo B" (X03).

**2. Does it shorten the fail and adjust loop in II-7 and II-8?**
Yes, by about two thirds in the cases I hit. In both scenes I got Role A's timing wrong by one beat and only saw it at the curtain of the third take.

| Scene | Inputs with re-record | Inputs with the old way (P, P, then all three takes again) | Saved |
|---|---|---|---|
| II-7 | 15 (key 1, then 14 beats) | 46 (2 + 14 + Enter + 14 + Enter + 14) | 31 |
| II-8 | 15 (key 1, 13 beats, H) | 46 | 31 |
| II-4 | 9 | 19 | 10 |
| I-3 | 7 | 15 | 8 |

The re-record numbers are counted key presses. The old-way numbers are sums of the takes I had typed. I confirmed in II-4 that P does clear the take and that the later role must then be typed again, but I did not replay the long way in II-7 or II-8.
The larger gain is not the key count. While re-recording Role A, the later roles replay around you, so the doors really open and you see the plan work beat by beat. That removes the "type Role A blind against shut doors" problem from the sixth review for every attempt after the first.
In III-9 all three of my takes were one beat off, so re-record saved no key presses (39 against 40), but it let me fix the roles in any order and see after each one how far the scene now got.

**3. Surprises**
- Picking an earlier role in the middle of a take drops the unfinished take with no warning, while the toast says "the other takes are kept" (X02). Z pressed at once brings the unfinished take back. After one move in the re-record, Z twice brings back the old take of the picked role but not the unfinished one.
- Undo across a re-record is better than the brief suggested. Z steps the new take back beat by beat, and one more Z at beat 1 restores the old take and the failed card. This also works after a page reload.
- The flub count in the status line resets when a re-record starts and matched the result card every time (II-8: 8 flubs at the failed curtain, none after the fix, card says no flubs).
- Reload in the middle of a re-record: title screen, Continue, and the re-record is restored at the same beat with a "Rehearsal restored" toast. The card shown on the way in says "Take 1 of 2, Role A" rather than re-recording (X09).
- Pressing 1 in Act III, where Role A is a tape, gives "Role A is on tape and cannot be re-recorded". Good.
- Each re-record that ends without a solve counts as a failed curtain toward the nudge and skip offers. That felt fair.

**4. Phone**
- Failed card with six buttons (Undo, Retake, Redo B, Redo C, Nudge?, Skip): two rows, nothing clipped, at both 390x844 and 360x640.
- While the failed card is up, the whole control row is replaced by it, so Prev role cannot be reached from the card. After Undo or Retake the row comes back and Prev role is there with "clears B's take" under it (X06).
- The Bravo card in a four-role scene sits over the status line and the top two (390x844) or three (360x640) rows of the beat track, with the track text showing faintly through it, while the upper third of the stage is empty (X04).
- The role badges that start a re-record are 58 by 28 CSS pixels on a phone (X07).
- Swipe to move, tap to wait, and every button worked by touch.

**5. The shut-door flub toast**
It does not fire when the live role walks into a shut door, so it is silent in I-4 take 1 and in I-6 where that is the intended move. It fires only when a replayed role hits a shut door during a later take ("Role A flubbed: the blue circle door was shut"). In I-4 that happens only if Role B is late to the plate, which is exactly when the player needs to be told. Not confusing. In II-8 it told me that Role A was one beat early, which was the fact I needed. One small thing: the toast names only the first flub of a beat and stays up for about two seconds, so at a fast pace it sits over beats where the flub was a wall, not a door (X10).

**6. Par, nudges**
- Par is absent from the status line on a first play and present on a replay of a solved scene (I-4 "Par 6", II-4 "Par 12"). It first appears when opening night starts, a few seconds before the Bravo card, which is fine.
- N before a nudge is on offer says "A nudge is offered after 2 curtains that don't work". Good.
- X hides the nudge and the button becomes "Show the nudge". N shows it again. A shown nudge stays visible through a re-record and is gone on the Bravo card. All read well.
- On a scene that is already solved, a replay still offers "Need a nudge?" after failed curtains (X08). If "not shown after a solve" was meant to cover replays, it does not.

**7. Errors and layout**
No console or page error. No stuck state. At 1366x650, 1280x800 and 1440x900 I measured every visible element of the play screen with the tallest card I could make (four roles, second nudge open, five buttons) and nothing was outside the window or scrolling inside its box.

## 4. Findings

| ID | Severity | What I saw | Exact reproduction |
|---|---|---|---|
| X01 | minor | The first lesson about fixing an earlier role teaches the destructive key. The I-3 hint says "P goes back to the previous role and clears its take". No hint in Act I mentions picking a role or keys 1 to 4. A player who notices a mistake before the curtain will use P and lose takes; only a failed curtain shows the better tool. | New save, play to I-3, read the hint line. Play I-4, I-5, I-6: no hint mentions re-record. |
| X02 | minor | Picking an earlier role in the middle of a take silently drops the unfinished take, and the toast says "the other takes are kept". After one move, undo cannot bring the unfinished take back. | II-8: record A and B, begin C and play 4 beats (status "Beat 5/14, Moves 21"). Press 2, press Down, press Z, press Z. Status is "Take 3 of 3, Role C, Beat 1/14, Moves 18": the 4 beats are gone. (Press 2 then Z at once and they come back.) |
| X03 | minor | On a phone the failed card has no sentence about what "Redo B" does. The desktop card says "Or re-record one other role: the rest are kept"; the phone card shows only "4 marks are still empty at the curtain" and buttons "Undo, Retake, Redo B, Redo C". "Redo" next to "Undo" reads like redo of an undo. | 390x844 touch profile, III-9, hold through all three takes. |
| X04 | minor | On a phone the Bravo card covers the status line and beat track rows in four-role scenes, with track text showing through the card, while the top of the stage is empty. The flub marker on Role A's row cannot be seen while the card is up. | Solve III-9 at 360x640 (card spans y 280 to 521, track y 438 to 562) or 390x844 (card y 392 to 710, track y 642 to 766). |
| X05 | minor | Flub counting looks inconsistent to a player. In I-4 a fifth Right press that ends in a wall after Role A has reached its mark costs the Clean ribbon ("1 flub"), with no toast. In I-3 Role B walking into Role A on the last beat is shown as blocked but the card says "no flubs". A new player in I-4, told to "walk into the shut door anyway", will often press Right once too many. | I-4: Role A Right x5, Role B Left, Space, Space, Left, H. Card: "7 moves (par 6), 1 flub". I-3: A Right x3, Down, H; B Right x5, Down, Down; fail; Re-record Role A: Right x3, Down, Down, H. Card: "no flubs", B's last cell dashed. |
| X06 | nit | On a phone Prev role is not reachable while the failed card is up, because the card replaces the control row. | 390x844, any failed curtain. |
| X07 | nit | Role badges, the tap target for re-record in the role list, are 58 by 28 CSS pixels on a phone and only a thin dashed outline marks them as tappable. | 390x844, III-9, take 2: measure the Role B badge. |
| X08 | nit | A solved scene still offers a nudge on replay after failed curtains. | Solve II-4, open it again from Scenes, fail the curtain twice: card shows "Need a nudge?". |
| X09 | nit | After a reload in the middle of a re-record, the entry card says "Take 1 of 2, Role A" although the state restored is a re-record. | II-4: fail, press 1, Right, Right, reload, Continue. |
| X10 | nit | The re-record toast "Z now puts the old take back" stays up for about two seconds; if you have already moved, Z undoes a beat instead. The shut-door toast likewise lingers over later beats whose flubs are walls. On 360x640 either toast covers the top lane of the stage. | II-4: press 1, then Right x3 quickly while the toast is still showing. II-8 with Role A one beat early, watch beats 5 to 11 of take 3. |

No major finding.

## 5. Not tested

- Sound (headless, not heard).
- Browsers other than Chromium; a real phone.
- Scenes other than the eleven listed; the curtain call; ribbons beyond those earned.
- The test suite, coverage and the solver.
- Re-record through a mouse click on a role badge was used only through the card button and keys on desktop; badge taps were measured but the taps I made on phone were on the card buttons.
- The old-way key counts for II-7 and II-8 are sums, not replays.
- Reduced motion, mute, reset progress.

## 6. Scores

Same scale as the sixth review.

| Criterion | Score | Sixth review | Reason |
|---|---|---|---|
| Gameplay (40%) | 8.2 | 7.8 | Re-record removes the worst cost in the hard scenes: a one-beat error in Role A now costs 15 inputs, not 46, and the fix is watched against live later roles. Undo across it is sound. Par no longer leaks. Held down by the weak teaching of the feature before a failure (X01), the silent loss of an unfinished take (X02), the flub rule that surprises in I-4 (X05), and by the hard scenes still falling quickly to a planned attempt |
| Creativity (30%) | 7.5 | 7.5 | Unchanged. Re-recording an early role while later ones replay is a neat extension of the idea, not a new one |
| Polish (20%) | 8.5 | 8.5 | Cards, toasts and nudge wording are careful and nothing clips on desktop. Phone card wording (X03) and the Bravo card over the track (X04) keep it level |
| Technical (10%) | 8.7 | 8.5 | No error in a long session on two profiles. A re-record survives reload, and undo still reaches the old take afterwards. Chromium only; tests not run by me |
| Overall | 8.1 | 7.9 | 0.4 x 8.2 + 0.3 x 7.5 + 0.2 x 8.5 + 0.1 x 8.7 = 8.10 |

**Chance of winning a single $1,000 prize in a small game jam:** about 9 percent, range 5 to 14. The feature fixes the main complaint of the last review and makes the best scenes pleasant to fail in. It does not change what a judge sees in the first ten minutes: a tidy, quiet, familiar kind of puzzle. The gain is real but small against a field.

**The one change that would most raise the score:** teach re-record inside play, early, as the normal way to fix a role. Change the I-3 lesson (or add one scene hint in I-5) so the player is told to tap the role or press its number, and keep P as the fallback. On a phone, put the "the rest are kept" sentence back on the failed card and label the buttons "Re-record B". At the same time warn, or keep the take, when a role is picked in the middle of an unfinished take (X02). A judge who learns this in scene three will use it through the hard scenes and will feel the rehearse, fail, adjust loop the game is named for.
