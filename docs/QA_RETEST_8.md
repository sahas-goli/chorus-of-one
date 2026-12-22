# Chorus of One: eighth independent review (judge's first five minutes, flub rule, re-record)

Date: 2026-12-22

Reviewer: an independent review agent that wrote none of the game. I changed no game file. This report is the only file I added to the repository. My scripts and screenshots are in the scratch folder `qa8/` outside the repository.

## 1. Method

- Served the game with `node tools/serve.mjs 8098` and played it in headless Chromium through Playwright with real key presses, mouse clicks, touch taps and touch swipes. I read the screen through screenshots, the visible page text and the `aria-live` region. I called no test hook and no game function.
- Blind rule kept: before and during play I read only `README.md`, `SUBMISSION.md`, `index.html`, `tools/serve.mjs` and `docs/QA_RETEST_7.md` (for the format). I did not open `src/levels.js`, `tools/design`, `docs/SCENES.md`, `tests/` or any stored solution. After play I read part of `docs/KNOWN_LIMITATIONS.md` to compare its statements with what I saw.
- Fresh save each time (a new browser context). Desktop play at 1366x650. Layout checks at 1366x650 and 1440x900 with a mouse, and at 390x844 and 360x640 with a touch profile.
- Act I and Act III scenes 1 to 3 were reached the way a new judge would reach them (Play, and the jump link). II-8, III-8 and III-10 were opened with "Unlock all scenes" in Settings, so I came to II-8 without having played II-1 to II-7.
- Honest limit: I work out a layout from the first screenshot before pressing keys, so I fail far fewer curtains than a person would. The counts in section 2 say how hard the scenes are for a careful planner, not for a first-time human player.
- I did not hear the sound, did not run the test suite, and did not open the hosted build.

## 2. What I played

| Scene | Result | Failed curtains | Notes |
|---|---|---|---|
| III-1 (by the jump link, fresh save) | Solved, Improv | 1 | A real mistake: I expected the tape to follow me into the tile I had just left. The failed card and the changed floor numbers showed why at once |
| I-1 | Solved, Clean and Brisk | 0 | Bumped a wall on purpose first to see the flub toast, then undid it |
| I-2 | Solved, Clean and Brisk | 0 | |
| I-3 | Solved, Clean and Brisk | 0 | Recorded Role A wrong on purpose, then fixed it with key 1 in the middle of Role B's take, with a page reload in between |
| I-4 | Solved, Clean and Brisk | 1 (on purpose) | Sent Role B late to the plate to see the toast and the failed card |
| I-5 | Solved, Clean and Brisk | 0 | Logged every door announcement |
| I-6 | Solved, Clean and Brisk | 0 | The hint was enough, see section 3 |
| III-2 | Solved, Improv | 0 | |
| III-3 | Solved, Improv | 1 | Not a planning mistake: a move key pressed while Watch tapes was running was swallowed and my take ran one beat early (Y04) |
| II-8 Top Billing | Solved, Clean and Brisk, par 24 | 0 | |
| III-8 The Unwitting Stagehand | Solved, Improv and Brisk, par 16 | 0 | |
| III-10 Curtain Call | Solved, Improv and Brisk, par 13 | 0 | Then the curtain call and the credits |

No console error, no page error, no failed or outside network request, and no stuck state in the whole session (five browser contexts).

## 3. Answers to the six questions

**1. First five minutes with a fresh save**

- The title screen is clear and good-looking at all four sizes. The line "Short of time? Jump to Act III: locked tapes" sits under the menu, reads as a link, and is 44 px high on phones. At 1440x900 it has the extra words "The unusual part is the tapes."
- The jump opens the Act III title card ("Locked takes you can only get in the way of"), then the first card of III-1. That card has the stage direction, the ON TAPE line, the Watch tapes line and the note "New here? Arrow keys move, Space waits; a take lasts a fixed number of beats. The scene works when every mark (a cross on the floor) has an actor on it as the curtain falls." On a touch device the note says "Swipe to move, tap to wait". This is enough: I understood III-1 cold, failed once for an honest reason and solved it on the second curtain. The numbered floor path of the tape, which redraws when you stand in its way, does most of the teaching.
- Scenes page on a fresh save: I-1, II-1 and III-1 are open, everything else is locked. After III-1 was solved, III-2 opened and III-3 stayed locked until III-2 was solved. In-act order is kept.
- Play and Continue afterwards: after the jump with nothing solved, the title still says "Play", keeps the jump link, and Play opens I-1. After III-1 is solved the button says "Continue", the jump link is gone, and Continue opens I-1. After Act I was solved it opened II-1. After a reload in the middle of a take it reopened that take (I-3, and III-2 in another save). All of this is defensible, but one case is awkward for a hurried judge (Y03).

**2. Act I with the flub rule**

- Fair, not annoying. A bump into a wall with the whole cast on stage (I-1) gives "Role A flubbed: a wall was in the way · Z takes it back", a red cell on the beat track and "1 flub" in the status line. One Z clears all three.
- I-4 reads well. The hint says what to do and why ("A take records what you try, not what happens. Walk into the shut door anyway..."). In take 1 the two bumps into the shut door are drawn as dashed cells with no flub and no toast. In take 2, with Role B late, the toast "Role A flubbed: the blue circle door was shut" named the role and the obstacle on the right beat. The failed card offered "Undo a beat", "Retake Role B" and "Re-record Role A".
- I-6: the hint ("A door that is open when a beat starts stays open for that beat. So one role can step off the plate on the very beat the other steps into the doorway.") is enough. I needed the same-beat idea twice (Role A leaves the outer plate as Role B enters the doorway; Role B leaves the inner plate as Role A enters it) and found both from that sentence without a failed curtain.
- One real problem sits on top of this rule: a false warning toast on a correct blind take (Y01), first seen on the last beat of I-6 take 1.

**3. Re-record one role**

- Key 1 in the middle of Role B's take (I-3, three beats played): toast "Re-recording Role A · the other takes are kept, and Role B's unfinished take comes back afterwards · Z now puts the old take back". I played two beats, reloaded the page, pressed Continue: the re-recording was restored at beat 3 with "Rehearsal restored". When Role A's new take was finished, the card said "Role A's new take is in. It replays beside you. Role B's take is back where you left it, at beat 4", and the three beats were there. The seventh review's X02 is fixed, and it holds across a reload.
- "Re-record Role A" on the failed card (I-4) and a mouse click on the role row (III-2) both started a re-record. Z pressed at once put the old take and the failed card back ("Role A keeps its earlier take").
- Picking a second role while a re-record is unfinished drops the unfinished re-record and says so ("Role B keeps its earlier take, like the others"); Z brings it back.
- Key 1 in Act III: "Role A is on tape and cannot be re-recorded".
- On phones the failed card now has the sentence "Re-record one role: the rest are kept." and the button "Re-record B" (X03 fixed). A tap on the role chip in the role list works too.

**4. Bug re-tests**

| Check | Result |
|---|---|
| Click the stage direction, then Space or Enter | Pass. The direction expands, focus does not stay on it, Space waits one beat, Enter does nothing harmful |
| N, X, 1 to 4 on opening night | Pass. During the replay they skip it (as the known-limitations file says); on the Bravo card they do nothing. No error, the result stands |
| H or T straight after lifting a take card | Pass. H pressed on the card lifts it and does not hold. T pressed on the card lifts it and does not start the tapes. H pressed 60 ms after Enter is ignored; from 250 ms it holds as asked |
| Door announcements in I-5 | Pass. Per beat in take 2: "The blue circle door opens", "The blue circle plate is let go, and the door is held open from the doorway", "The green triangle door opens", "The blue circle door closes" (as Role B steps from one doorway into the next), "The green triangle door closes". Each matched the picture on that beat |
| Finale confetti | Pass. Screenshots at 1.5, 4, 7, 11, 17 and 25 seconds: the confetti falls, thins out and is gone by 17 seconds. Nothing hangs in the air |
| Prev role during Watch tapes | Pass. Disabled while the tapes run, enabled again afterwards |

**5. Layout**

- 1366x650 and 1440x900: title with the jump line, first card, failed card (two and three buttons, and the five-button card with a nudge open), Bravo card: nothing outside the window, nothing clipped. In a four-role scene at 1366x650 the Bravo card stands over the lower left of the stage and the footlights (III-8) or over the top rows (III-10); it did not cover an actor in either.
- 390x844 and 360x640: title, act card, first card with the "New here?" note, play screen, failed card, Bravo card: all inside the window. The Bravo card now stands below the beat track (X04 fixed). The only "clipped" element is the stage direction, which is cut with an ellipsis on purpose and opens on a tap.
- Scenes page: fine at every size. At 1366x650 Act III starts below the fold; the note at the top ("The locked tapes are in Act III") covers that.

**6. Errors, stuck states, statements in the texts**

- No error and no stuck state.
- `README.md`, `SUBMISSION.md` and the credits matched the game in everything I could check: 24 scenes in acts of 6, 8 and 10; 40 ribbons; first scene of each act open; the jump link; keys and touch controls; nudge after two failed curtains, a second nudge and "Skip scene" after four; par shown only after a solve; no network requests; the act title cards.
- Small mismatches are in Y08.

## 4. What holds

- The core idea still works and Act III is the best part of it. III-3 and III-8 each have one clean surprise (the tape pushes the crate for you; a tape that is made to stumble shoves the crate into the doorway and props the door). II-8 has an exact, satisfying answer. These are good puzzles.
- The jump link does its job. A judge can be inside the original mechanic in under a minute and understand it.
- Re-record is now safe to use at any moment: nothing is lost, and it survives a reload.
- The flub toasts name the role and the obstacle, and they were right every time a move was really a flub.
- Presentation is consistent and careful on desktop and phone. Cards, toasts and status lines agree with each other.
- Technically clean: no errors in five contexts, saved rehearsals restore exactly.

## 5. Findings

| ID | Severity | What I saw | Steps to reproduce | Suggested fix |
|---|---|---|---|---|
| Y01 | major (narrow, but in the main line of play) | A false warning on a correct blind take. After the live role has bumped a door that a later role will open, it stands one tile short of where it will be on opening night. Its next moves are then tested against the wrong tile, and each one that meets a wall shows "Blocked by a wall: on opening night that will be a flub · Z takes it back". On opening night none of them is a flub. The toast states as fact something that is false, it invites the player to undo a correct move, and it contradicts the lesson of I-4 two scenes earlier. In II-8 it fires on seven beats in a row and is still on screen over the take 2 card | I-6, take 1, Role A: Left, Left, Right, Down, Right, Right, Right, Down. The toast appears on the last Down. Then Role B: Space, Space, Right, Right, Space, Right, H: "11 moves (par 11) · no flubs". II-8, take 1, Role A: Up, Space x3, Down x3, Left x7: the toast appears on every Left; the finished scene has no flubs | Once the live role has had a free bump on a door or an actor in this take, do not show the wall warning for the rest of the take (its position is no longer the one that counts). Or say what is true: "You are behind where this take expects to be: the door was shut" |
| Y02 | minor | In the middle take of a three-role or four-role scene, the replayed role's bumps on a door that the last role will open are counted and announced as flubs: the status line climbs to "9 flubs" in red and a toast "Role A flubbed: ..." shows on every beat, while everything is on plan. The credits say a blocked move is free "while part of the cast is still to come"; that is applied to the live role only | II-8 with the takes from Y01, take 2, Role B: Down, Down, Space x7, Down, Left x4. Status reaches "9 flubs" with nine toasts. III-8 take 2 shows "4 flubs" the same way | Until the last role has a take, show these as "blocked so far" in a neutral colour, without the word flub, or show one toast per take instead of one per beat |
| Y03 | minor | After the jump, a judge who solves III-1 and goes back to the title finds "Continue" and no jump link. Continue opens I-1, not III-2. The way back to Act III is the Scenes page, where Act III is below the fold at 1366x650. The judge the link was made for is the one most likely to be caught by this | Fresh save. Jump link, solve III-1 (Up, Right, Right, Up, H), Esc, Quit to title, Continue | Let Continue go to the next open scene of the act played last. Or keep the link on the title as "Back to Act III" while Act III has an open unsolved scene |
| Y04 | nit | While Watch tapes is running, the first move or wait key stops the tapes and is not played, with no message. A player who types a planned line straight away records it one beat early. This cost me a failed curtain in III-3 | III-2, any take: press T, then Space twice quickly. The beat counter moves once | Play the key after stopping the tapes, or show "Back to your take" so the loss is seen |
| Y05 | nit | A flub or warning toast raised on the last beats of a take stays on screen over the card for the next take | III-2 take 1 (Up, Up, Space, Right, H): "Role A flubbed: the blue circle door was shut" is still up on the take 2 card | Clear the toast when the curtain comes down |
| Y06 | nit | Carried over from the seventh review and listed in the known limitations: on a phone the role chips are 58 by 28 px (52 by 28 at 360x640), and Prev role cannot be reached while the failed card is up | 360x640, III-2, hold through both takes | Make the chip 44 px high |
| Y07 | nit | On a phone the Watch tapes and Paths buttons are icons with no label, and the first card of III-1 refers to "Watch tapes" by name | 390x844, jump link, read the card, then look for the button | Add a short label under the icons, or draw the icon next to the words on the card |
| Y08 | nit | Texts. (a) `README.md` and `SUBMISSION.md` say seven reviews; with this file there are eight. (b) `docs/KNOWN_LIMITATIONS.md` says Play and Continue "always go to the earliest open scene that is not solved"; a saved rehearsal comes first (reload in the middle of III-2 with Act I unsolved, Continue reopens III-2). (c) The credits line after the curtain call says "You played every part" although the same screen has just said "12 scenes are still waiting to be solved" (the last scene was reached with "Unlock all scenes"). (d) Y01 is not in the known limitations | (b) Fresh save, jump, solve III-1, Next scene, play two beats of III-2, reload, Continue. (c) Unlock all scenes, solve III-10, Curtain call, Credits | Update the counts and the sentence; vary the credits line when scenes are unsolved |

One major finding (Y01), two minor, five nits.

An observation that is not a defect: II-8, III-8 and III-10 each fell on the first curtain to a plan made from the opening screenshot (about as much thought as a good newspaper logic puzzle). The answers are exact and fair, and the wrong first idea the README promises is really there, but it can be rejected in the head. A person will fail more curtains than I did; a judge who plans will see little of the fail-and-adjust loop in these scenes.

## 6. Not tested

- Sound (headless, not heard).
- Browsers other than Chromium; a real phone; the hosted build.
- II-1 to II-7, III-4 to III-7 and III-9.
- The test suite, coverage and the solver.
- Reduced motion, mute, reset progress, landscape phones.
- The "stronger" second nudge was opened once (III-2) and read; nudges in other scenes were not.

## 7. Scores

Same scale as the sixth and seventh reviews.

| Criterion | Score | Seventh review | Reason |
|---|---|---|---|
| Gameplay and fun (40%) | 8.1 | 8.2 | The jump gets a judge into the best material fast, and III-1 teaches itself. Re-record is now lossless. The flub rule is fair and I-4 and I-6 read well. Act III has real surprises. Held down by a false warning on correct blind takes that repeats through the hardest Act II scene (Y01), by flub counts that alarm in middle takes (Y02), and by hard scenes that a planner solves on the first curtain |
| Creativity and originality (30%) | 7.5 | 7.5 | Recording yourself in layers is a known idea. Tapes you cannot re-record and can only obstruct are this game's own, and the stumbling-tape puzzles use it well. No new mechanic since the last review |
| Polish and presentation (20%) | 8.5 | 8.5 | Phone cards are fixed, the title and jump line are clean, nothing clips at four sizes, confetti and announcements behave. A toast that says something untrue (Y01) and toasts that linger over cards (Y05) keep it level. Sound not judged |
| Technical execution (10%) | 8.8 | 8.7 | No error in five contexts. A set-aside take inside a re-record survives a reload. No network requests. Chromium only; tests not run by me |
| Overall | 8.1 | 8.1 | 0.4 x 8.1 + 0.3 x 7.5 + 0.2 x 8.5 + 0.1 x 8.8 = 8.07 |

**The one change that would most raise the score:** fix Y01. The first take of nearly every door scene is played blind, and the game should not tell the player that a correct line "will be a flub". With Y02 softened in the same pass, the feedback during a multi-take scene would be true from the first beat to the last.
