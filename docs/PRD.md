# Chorus of One: product requirements

Entry for the PWR Global Build Challenge, Season 1 (game jam). Rules: https://pwr.build/challenge/rules

## 1. Pitch
You are the only actor in a theatre company, and tonight's play has four roles. Rehearse each role in its own take. Every earlier take replays beside you, beat for beat, so you share the stage with yourself. Hold a door for the person you were a minute ago. Have an actor standing on every mark by the time the curtain falls.

## 2. Who it is for
Puzzle players who like short, clean logic puzzles (5 to 15 minutes for a first session, 30 to 45 minutes for the first 20 scenes; the four harder scenes of section 13 are not timed). It must be playable by a judge in a browser with no install, on keyboard or touch.

## 3. Judging targets (from the rules)
| Criterion | Weight | What we do about it |
|---|---|---|
| Gameplay and fun | 40% | One rule set that keeps producing new problems; instant undo and retake; a replay of the finished scene as the reward. |
| Creativity and originality | 30% | Turn-based self-cooperation with a theatre frame, plus the "flub": blocking an earlier self on purpose changes where it ends up. |
| Polish and presentation | 20% | Curtain transitions, spotlights, synthesized sound, readable shapes and letters for each role, a tutorial taught through play. |
| Technical execution | 10% | Deterministic pure-logic core with tests and coverage; every shipped level has a checked solution. |

## 4. Rules of play
### 4.1 Stage
- A scene is a grid of at most 11 columns by 8 rows.
- Tiles: floor, wall, door (colour a, b or c), plate (colour a, b or c), mark.
- Objects: crates (pushable) and actors.
- A scene declares its roles in order (1 to 4). Each role has an entrance tile. A scene also declares the number of beats per take (4 to 16).

### 4.2 Takes and beats
- The player rehearses roles in order. During take k, roles 1 to k-1 replay their recorded scripts and the player controls role k. Roles after k are not on stage yet.
- A role that already has a take can be recorded again on its own (section 4.4, "Amending one take"). In that take every other recorded role replays, the later ones included, and the role being recorded is the live one.
- A script is a list of exactly `beats` actions. An action is one of `U`, `D`, `L`, `R` or `W` (wait).
- Each take starts from the scene's initial layout.
- On each beat, every on-stage actor acts once, in role order (role 1 first). This order is the tie-break for everything.

### 4.3 Movement
- An actor moving into a free floor, plate, mark or open door tile moves there.
- An actor moving into a wall, a closed door, the edge of the stage or another actor stays put.
- An actor moving into a crate pushes it one tile if the tile behind the crate is free for a crate (floor, plate, mark or open door; no wall, closed door, crate or actor). Otherwise the actor stays put.
- A door of colour c is open during a beat if, at the start of that beat, any plate of colour c has an actor or crate on it. Doors are evaluated once per beat, before anyone moves.
- If a door would close while an actor or crate is in its doorway, it stays open until the tile is empty.
- So a later role can step onto a tile, or into a doorway whose door is closing, on the beat an earlier role steps off it, and an earlier role can never follow a later one in that way. The scene that first needs this (a2s4) says so in its hint.
- A role that tries to move and stays put has **flubbed**, with one exception. It does not stop or desync: it carries on with the next action in its script from wherever it is. The exception is the live role while part of the cast is still in the wings: its blocked move is a free **bump**, because a later role may yet clear the way (a1s4 is built on this). Once every role of the scene is on stage (the last role's take, or an amended take when every role has a script), the take is the run that opening night will play, and the live role's blocked moves are flubs like everybody else's. On opening night itself nobody is live. So "a flub" means one thing to the player: a move that is blocked in the final run (seventh review, X05). The interface says so when it happens: a line names the role and what was in the way, and for the live role it adds that undo takes the move back. A live bump into a wall, which no later role can move, gets a line that warns it will be a flub. A tape stopped by an actor or a crate gets no line: that is the point of Act III.

### 4.4 Curtain
- The take ends after the last beat. The player may also press "hold" to fill the rest of the take with waits.
- The scene is **solved** if, at curtain, every mark has an actor on it and every role declared by the scene has been recorded (the last role may be the live one).
- If roles remain, the next take begins. The player may retake the current role, step back one beat, or go back to the previous role. Going back clears that role's take (and the take in progress) so that it can be recorded again; the interface says so, and undo straight afterwards brings both back.
- **Amending one take.** Once a later role exists (recorded, or being played), the player may pick any earlier role that is not on tape and record just that role again. All the other recorded roles keep their scripts and replay around it, including the roles that come after it. The simulation is deterministic, so this is one script being replaced and the scene run again from the start. Details:
  - The roles on stage are the ones that have a script. A role that has no take yet stays in the wings. A take of it that was under way is set aside and kept: it is live again, with its beats, when the amended take is recorded or called off (seventh review, X02). It is saved with the rehearsal.
  - When the amended take ends and a role is still without a take, play returns to that role, at its first beat or where its set-aside take had got to, behind the usual card. When every role has a script, the curtain falls as it does after the last role: the scene is solved, or it is a failed curtain (section 4.7) and it counts as one.
  - The role's earlier take is kept until the new one is finished. Undo at the first beat of the amended take calls it off and the earlier take stays. Picking another role in the middle of an amended take does the same for the first one, and the line on screen says so. Undo at the first beat of the role that follows leads back into the amended take, one beat from its end.
  - The "scene isn't working yet" card offers "Re-record Role X" for every other role that has a take. Picking one there keeps the take that has just ended.
  - Tapes cannot be amended. "Previous role" is refused while a role is being amended.
  - A rehearsal that is interrupted in the middle of an amended take is saved and restored as such.
  - Moves, flubs and ribbons are counted from the final scripts, played as opening night plays them (the whole cast on stage, every blocked move a flub: section 4.3), so they do not depend on which role was recorded last. A take with the whole cast on stage counts the same way while it is played, so the flub count on the play screen and the one on the result card agree.

### 4.5 Tapes (Act III)
- A scene may declare `given`: scripts for its first roles that are already "on tape". They replay like any earlier take, but the player cannot re-record them. The player starts at the first role without a tape.
- A blocked move and a wait leave a role in the same place, so a role the player records can always wait instead of flubbing. Tapes are what make flubs matter: the only way to change where a taped role ends up is to get in its way.

### 4.6 Rewards
- Solved: the full scene replays as "opening night" with all roles at once, then applause.
- Scenes the player records alone offer two optional ribbons: **Clean** (no flubs in the final run: nobody is blocked on opening night; when it is missed the result card names the first blocked move by role and beat) and **Brisk** (total moves across all roles at or under the scene's par).
- A **move** is any action other than a wait, whether or not it gets anywhere: walking into a wall is a move. That is what the solver minimises to find par, so it is what the play screen counts, under the label "Moves". Waits are free.
- The play screen names a scene's par only after the scene has been solved once. In a scene with no beat to spare the number gives the plan away (sixth review, W02). The result card names the par in its summary and in the Brisk ribbon's note.
- Scenes with tapes can only be solved by making a tape flub. They replace Clean with **Improv**, awarded for solving, and say so.
- A scene has a par, and so a Brisk ribbon, only where par can be missed without throwing a move away. In a tape scene the tapes fix the timing, so that means some other solved ending must cost more moves than the best one. Eight of the ten tape scenes have no such ending: they have `par: null`, show no par and offer Improv alone. Two keep both ribbons: a3s8 (endings of 20 and 24 moves) and the finale (23 to 29).

### 4.7 Stuck players
A player who cannot solve a scene must still be able to see the rest of the game.
- Every scene has a **nudge**: one true sentence or two that point at the key idea (which role goes first, what the plate is for) without giving the key presses. Every scene also has a second, stronger nudge. Both are checked against the stored solution by the test suite.
- A **failed curtain** is a curtain that falls on a finished take with the scene not solved and no role left to record (the "scene isn't working yet" card). Curtains between takes do not count, and neither does returning to an old position with undo.
- After the **2nd** failed curtain in a scene the card offers "Need a nudge?". From then on a small button and the N key show the nudge at any time; asking again shows the stronger one. A nudge that has been asked for stays on screen in place of the hint until the player hides it (a "Hide" button on the nudge, or X) or solves the scene. A hidden nudge comes back when it is asked for again, without using up the stronger one. A scene that is already solved, or is being rehearsed again, opens without its nudges; they can still be asked for once two curtains have failed.
- After the **4th** failed curtain the card also offers "Skip scene". Skipping opens the next scene and goes to it. The skipped scene is **not** marked solved: the scene list shows it as skipped, it earns no ribbons, and "Continue" returns to it once nothing newer is left. Solving it later clears the mark. Skipping the last scene returns to the scene list; the finale is only for a solved last scene.
- The count of failed curtains, the nudges already shown and the skipped scenes are saved with the rest of the progress.

## 5. Content
- 3 acts, 24 scenes in total.
  - Act I (6 scenes): moving, marks, takes, plates and doors.
  - Act II (8 scenes): crates, two and three door colours, timing. The last two record three roles and are built so that the first plan fails.
  - Act III (10 scenes): tapes and flubs on purpose, three and four roles. The two before the finale record three roles beside one tape.
- Each scene has a short stage direction and two nudges for players who are stuck (4.7). In Act I the direction may say who does what, because that act teaches. From Act II on it sets the scene and the goal and no more; the first nudge points at the idea and the second says who does what.
- Every scene ships with a stored solution that the test suite replays.

## 6. Interface
- Title screen, scene select (with ribbons and skipped scenes), play screen, opening-night replay, curtain-call finale, credits.
- Play screen: the stage, a beat track showing the current beat and each recorded role's script, the role list, and buttons for undo, hold, retake, previous role and menu. In the role list, a role that can be amended (section 4.4) is a button.
- Keyboard: arrows or WASD move, Space waits, Z or Backspace undoes one beat, R retakes, 1 to 4 record Role A to D again and keep the other takes, P goes back a role, H holds to curtain, Enter continues, N asks for a nudge once one is on offer and X hides it, Esc opens the menu, M mutes.
- Touch: swipe on the stage to move, tap the stage to wait, on-screen buttons for the rest. Hints, cards and toasts name gestures and buttons instead of keys when the player is using touch.
- The "scene isn't working yet" card is docked below the stage (beside it on a landscape phone), never over it, so the player can see where everybody stopped. Its default button is Undo: Enter steps back one beat and never clears a take. Its other buttons are Retake and one "Re-record Role X" for each other role that has a take. On a phone, six buttons (three roles to record, a nudge and Skip scene) take two rows.
- Keys typed past the last beat of a take cannot become the first beats of the next role. The between-takes card stays on screen until the player lifts it, and nothing is played while it is in view. Nothing touches the card before it is on screen. Once it is up, Enter, Space or a tap lift it at once; a step (arrows, WASD) lifts it once it has been up for about a third of a second, unless the step is part of a burst of presses that began earlier. The press that lifts the card is never played, and a press less than 0.1 s after it is dropped with it; a press 0.12 s after it is played. A held key (auto-repeat) never lifts a card. A scene's first card behaves the same way: any game key or a tap lifts it and is not played. Both cards read "Press Enter or Space to begin" ("Tap to begin" on touch). Acts II and III open with a title card (the act's number, name and one line) before the first card of their first scene; it waits in the same way and is shown once per visit to the page. Any key skips the opening-night replay.
- The first opening-night replay runs at about 380 ms a beat (a little faster for scenes of more than 13 beats, so that the replay stays at about five seconds), and the final pose is held for a second before the result card appears. Where the stage stands beside the HUD and the side column has room, the result card is placed in that column and not over the stage. Anywhere else it is placed where it covers none of the actors in their final pose; on a phone that can mean lying partly over the beat track. With reduced motion the actors move from tile to tile without a glide, at the same pace. "Replay" on the card shows it again.
- In landscape windows up to 859 px high (most laptops), and in taller windows at least 1.4 times as wide as they are high (1280x900, 1440x900, 1920x1080), the stage stands beside the HUD and takes the full height; other windows put the stage above the HUD. The two status lines above the beat track wrap only at their " · " separators. Where a whole edge of a map is bare wall, part of that edge may be hidden behind the curtains so that the tiles in use are drawn larger.
- The drawn tape paths follow the takes as they stand: once a tape has been blocked its path is redrawn from what it now does (the live role is assumed to stay where it is), with a "!" where it is blocked and its undisturbed route kept as a faint line.
- Finishing the last scene leads to a short curtain call: the four roles walk on from the wings and bow twice to synthesized applause, with a line giving the ribbons won out of those on offer (and any scenes still unsolved), then the credits. It can be skipped at any moment, and with reduced motion it is a single still picture. It is drawn in code like everything else.
- Each role has its own colour, shape and letter, so colour alone never carries meaning. Door and plate colours also carry a symbol.
- Sound is synthesized in the browser (no audio files). A mute toggle is always visible, and Settings has a switch each for music and effects. A reduced-motion setting shortens the transitions.
- Each role is an instrument and each move plays its next note, so that a chorus of one is heard to grow take by take. The notes follow a chord progression counted back from the curtain. The last chord resolves only when the scene works. Nothing plays while the player thinks (section 17).
- "Play in tempo" is an option, on for a first visit (a saved setting is kept). It changes no rule, no solution and no ribbon (section 17).
- Progress is saved in the browser's local storage.

## 7. Technical requirements
- Plain HTML, CSS and JavaScript modules. No framework, no build step, no network requests, no third-party assets. It runs from any static host or a local static server.
- `src/core/` holds pure logic with no browser APIs. `src/ui/` holds rendering, input, audio and storage.
- Tests run with `node --test`. Coverage comes from Node's built-in coverage and is saved in `docs/coverage/`.
- A browser smoke test (Playwright) loads the game, plays the first scene from its stored solution and checks that it is solved.
- Designed for current browsers, from 360 px wide phones to desktop. Tested in Chromium only.
- Audio is created and resumed only on a gesture the browser counts as a user activation, so no autoplay warning is logged (Escape, for one, is a key press but not an activation).

## 8. Out of scope
Level editor, online leaderboards, accounts, recorded music, localisation. (Music was on this list until 2026-12-23. The game now makes its own as it is played, see section 17; there are still no audio files.)

## 9. Core API contract (`src/core/`)
```js
// level.js
parseLevel(def) -> Level
// def: { id, act, title, direction, hint?, hintTouch?, nudge, nudge2?, beats, par, improv?: boolean,
//        (hintTouch, nudge and nudge2 are read by the interface only; see 4.7)
//        given?: string[],         // taped scripts for the first roles (section 4.5)
//        map: string[],            // rows; see legend
//        solution: string[] }      // one script per role, e.g. ["RRWWU...", ...]
// Legend: '#' wall, '.' floor, 'x' mark, 'a' 'b' 'c' plates, 'A' 'B' 'C' doors,
//         'o' crate, '1'..'4' role entrances (on floor), ' ' outside (treated as wall)
// Level: { id, act, title, direction, beats, par, improv, width, height,
//          tiles: string[][], marks: [x,y][], crates: [x,y][], entrances: [x,y][], roles: number }

// sim.js
initialState(level, liveRole /* 0-based */) -> State
// State: { beat, actors: [{x, y, flubs}], crates: [{x, y}], openDoors: {a,b,c booleans} }
step(level, state, actions /* one action per on-stage actor */) -> { state, events }
// events: [{ type: 'move'|'bump'|'flub'|'push'|'door', role?, from?, to?, colour?, open? }]
runTake(level, scripts /* string[] for roles 0..k */) -> { states: State[], events: Event[][], flubs: number }
isSolved(level, state, rolesOnStage) -> boolean
verifySolution(level, scripts) -> { solved, flubs, steps }

// session.js  (what the UI drives; no browser APIs)
createSession(level) -> Session
// Session methods: act(action), undo(), hold(), retake(), previousRole(), nextTake(),
// amend(role), canAmend(role), cancelAmend()   (section 4.4; added after the sixth review)
// and read-only: liveRole, amending, beat, state, recorded (scripts), scripts, status ('playing'|'curtain'|'solved'), ribbons
// runTake(level, scripts, live?) takes the live role as an optional third argument for an amended take
```

## 10. Changes after the independent review (2026-12-22)
- Play time claim lowered from "about an hour" to 30 to 45 minutes (QA finding F03); Act III grows from 6 to 8 scenes.
- A second role appears in the second scene, and the title screen shows a replay of the finale (recommendation 1).
- Tape preview and drawn tape paths added to section 6 (finding F04): a "Watch tapes" control plays the taped roles alone.
- `given` is validated by `parseLevel` and the lock is owned by the session (finding F22).
- A scene whose solutions all cost the same has `par: null` and no Brisk ribbon (finding F13).
- Coverage is reported for all of `src/`, not the core alone (finding F07).

## 11. Changes after a judge's play-through (2026-12-22)
- Stuck players: nudges for every scene, offered after two failed curtains, and "Skip scene" after four (new section 4.7).
- Typed-ahead keys no longer leak into the next take; the stuck card is docked beside the stage and defaults to Undo (section 6).
- A curtain-call finale before the credits (section 6).
- The step counter is labelled "Moves": it counts every move that is tried, bumps included, which is how par has always been defined (section 4.6).
- Tape paths are redrawn from the takes as they stand (section 6).
- Touch wording for hints, cards and toasts; audio starts only on a real activation (sections 6 and 7).
- "Prev role" says that it clears the earlier role's take (section 4.4).
- Tape scenes where every solved ending costs the same offer a single ribbon, Improv; only the finale keeps Brisk in Act III (section 4.6, QA finding F13).
- The browser claim is cut down to what has been tested (section 7).

## 12. Changes after the fourth review (2026-12-22)
- The between-takes card waits for the player and is never faded out over a take that has begun; the press that lifts it is never played (section 6, finding R01).
- The first opening-night replay is slower and the final pose is shown before the result card (section 6, R02).
- Side layout for landscape windows up to 859 px high, and all-wall map edges tucked behind the curtains, so that maps are drawn larger (section 6, R03).
- Stage directions in Acts II and III no longer say who does what; the nudges carry that (section 5).
- With a rehearsal saved, the title button reads "Continue" and opens that scene, and the scene list marks it "In rehearsal" (R06). "Prev role" shows "clears A's take" on the button (R07).

## 13. Changes after the fourth review, scenes (2026-12-22, run 4)
- Four harder scenes: a2s7 "Hold, Please" and a2s8 "Top Billing" close Act II, a3s8 "The Unwitting Stagehand" and a3s9 "In Order of Appearance" come before the finale, which is now a3s10 (section 5). 24 scenes, 300 player moves in a perfect run (520 key presses with the waits, 507 when Hold ends each take; see section 16), 40 ribbons. No rule changed.
- a3s8 has two endings of different cost, so it is the second tape scene with a par and a Brisk ribbon (section 4.6).
- Saved progress is version 2. A version 1 save has its entry for the old a3s8 (Curtain Call) read as a3s10; the four new scenes read as not yet played.
- Play time is not re-measured: the new scenes have not been played blind (see `docs/KNOWN_LIMITATIONS.md`).

## 14. Changes after the fifth review (2026-12-22)
- The side layout is also used in taller landscape windows of 7:5 or wider, so a larger window never draws a smaller map (section 6, finding V01). The status lines wrap only at their separators (V02).
- No key that lifts a card is played, on a scene's first card as on the card between takes (V03). The dead time after the card between takes is lifted is cut from 0.4 s to 0.1 s (V04). Both cards name Enter and Space (V06).
- The Scenes page opens at the top (V07). Acts II and III open with a title card (V08).

## 15. Changes after the sixth review (2026-12-22)
- Amending one take: any earlier role that is not on tape can be recorded again while every other take is kept and replays, from the role list (click, tap or keys 1 to 4) and from the "scene isn't working yet" card (section 4.4, finding W01). New session methods in section 9. No scene, solution or par changed.
- The play screen names the par only once the scene has been solved (section 4.6, W02).
- A nudge can be hidden, and a solved or re-rehearsed scene opens without the nudges asked for earlier (section 4.7, W07). The nudges of a2s7 allow for its second par solution (W03), and no nudge calls a role "lower-numbered" or "higher-numbered" (W06).
- The rule about who can follow whom through a closing door is stated in section 4.3 and in the hint of a2s4; a replaying role that walks into a shut door is named on screen with the door (W09).
- The result card is placed clear of the actors (section 6, W08). The live region is updated on every beat and on undo (W10). Phone Scenes page: the mute button scrolls with the page, act headings and scene numbers stay on one line (W11).

## 16. Changes after the outside code review (2026-12-22)
- Scene select: the first scene of each act is open from the start. Inside an act a scene opens when the one before it is solved or skipped, as before. The title screen has a link, "Jump to Act III: locked tapes", to the first scene with a tape, shown until that scene is solved; "Play" and "Continue" still go to the earliest open scene that is not solved. A player who opens any scene but the very first before solving anything gets the rules in two sentences on that scene's first card. No scene id or order changed, so saved progress stays at version 2.
- A door is heard and announced when it opens or shuts on stage (section 4.3: a door is open while its plate is pressed or its doorway is occupied), not when its plate changes. A plate let go under an occupied doorway is announced as "the door is held open from the doorway".
- While the solved scene is being shown, N, X and 1 to 4 skip to the result card like every other game key. On the result card they do nothing, and a nudge can no longer be asked for in a solved take, so nothing about nudges is written back to the save of a solved scene. On a scene's first card they lift the card.
- H and T are covered by the 0.1 s guard after the card between takes is lifted (section 6). R on that card only takes the card down: a take that was set aside for a re-recording and has just come back is not cleared from behind the card.
- A rehearsal that was left after a take's last beat and before the next role's card is restored on the next role's card.
- "Prev role" is disabled while the tapes are being watched. A flub line names the role that really stood in the way when three or more roles are on stage. The finale keeps drawing until the last piece of confetti has left the picture.
- a1s6 has a hint: "A door that is open when a beat starts stays open for that beat. So one role can step off the plate on the very beat the other steps into the doorway." Its map, beats, par and solution are unchanged.
- Counting: a perfect run is 300 moves. With every wait pressed it is 520 key presses, and 507 when Hold is used for the waits that end a take. Three scenes (a3s4, a3s7, a3s8) have more roles than marks, so the goal is stated as "an actor on every mark", not "every role on its mark".

## 17. Music and "Play in tempo" (2026-12-23)
- The band: Lead clarinet, Rival plucked bass, Fool celesta, Queen horn. On opening night the pit joins them: held chords, a harp and brushes, and a bass where the scene has no Rival. Act I is in F major, Act II goes from D minor to D major, Act III from G minor to B flat major. The title screen (22 seconds) and the curtain call (19 seconds, with a chord on each bow) have pieces of their own.
- A beat's chord depends on how many beats are left until the curtain, so every take, whatever its length, closes with the same cadence. A take after which a role is still to come ends on the open dominant, a scene that works ends at home, and one that does not is left on a chord that asks for more.
- Which note of the chord a role plays depends on the move: up is higher, down is lower. A wait is a short breath, a bump is cut short, a flub slides down. A taped role is heard through a narrow, slightly unsteady tape until its first flub on opening night.
- Effects that carry news (doors, plates, crates, blocked moves) stay louder than the band in the range where they sit. Steps are softer while the music is on. Undo, Retake, leaving a scene and skipping let every note die away at once. A hidden tab is silent.
- "Play in tempo": a pulse of 100, 107 and 94 beats a minute in Acts I, II and III, seen in the footlights and heard as a woodblock with a soft brush on every second beat, until the curtain; after the count-in and four beats without a press it steps back to four fifths of its level and no further. A press within a fifth of a beat of it is in time. The press is timed by the event's own timestamp and the tick is placed on the audio clock so that it is heard when it is seen. The pulse is a fixed grid from the count-in on and does not move for a press, so every press is judged against the tick that is heard, the first of a take and the first after a pause included; a second press inside the window of a tick that has its move is off, and is called "a second move on one beat"; outside the window a press is late or early. A handoff move off the pulse is said at once, with Undo. The timing belongs to the take: Undo takes a beat's mark away with the beat, and a take that is brought back brings its marks.
- The mark "In time" is given when at least four of five judged beats were in time and at least half of the player's moves (waits left out) were judged. It stands on the result card and on the scene list, and it is saved. It is not one of the 40 ribbons. The save format stays at version 2; a save without the new settings reads as music on, effects on, tempo off.
- The handoff is the goal of "Play in tempo". One role's move puts it, or a crate, on a plate and another role goes through a door of that plate's colour while it is held; or one role pushes a crate that another pushes later (or on the same beat). At least one of the two is a role of the player's. When both moves were in time the handoff is landed; a tape's move always is. One landed handoff in the solved run earns the scene's handoff, which is saved and counted on the scene list ("N of 20 handoffs in tempo") and is no ribbon. It is read off the run, so it holds for any solution; in the 20 scenes that have one no solution goes without one (`src/ui/handoff.js`, `tests/handoff.test.js`). A take is counted in with four ticks. `?tempo=1` on a fresh save opens the first scene that has a handoff.
- When the chord changes, the band lets go of every note that does not belong to the new one, with a time constant of 5 ms. Notes that bend and the passing notes of opening night are the exceptions (section 15 of `docs/QA_REPORT.md`).
