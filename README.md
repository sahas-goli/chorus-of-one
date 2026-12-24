# Chorus of One

A stage puzzle for the browser. You are the only actor in the company, and the play has four roles. Rehearse each role in its own take; your earlier takes replay beside you, beat for beat. Hold a door for the person you were a minute ago, and have an actor standing on every mark when the curtain falls.

In Act III the rest of the cast has already recorded their parts and gone home. Their tapes can't be re-recorded, but you can get in their way.

![A taped role and a live role on stage](docs/screenshots/tapes-mid-play.png)

![Two takes of one scene, then opening night](docs/trailer/chorus-of-one.gif)

`docs/trailer/chorus-of-one-gameplay.mp4` is about 90 seconds of gameplay with the game's own sound (`npm run gameplay` records it again). A 30-second silent trailer is beside it (`npm run trailer`).

Entry for the [PWR Global Build Challenge](https://pwr.build/challenge), Season 1.

**Five minutes to look at it?** The part that is this game's own is Act III: roles that are already on tape, which you cannot re-record and can only get in the way of. The first scene of each act is open from the start, and the title screen has a link, "Jump to Act III: locked tapes", that opens the first tape scene. Acts I and II teach the takes, plates, doors and crates that Act III builds on, so the first two scenes of Act I are worth a minute first.

## Play
- Hosted build: https://sahas-goli.github.io/chorus-of-one/
- Locally: any static file server works. With Node 22 or newer:
  ```
  npm run serve
  ```
  then open http://localhost:8080. There is nothing to install and no build step.

| Action | Keyboard | Touch |
|---|---|---|
| Move | Arrow keys or WASD | Swipe on the stage |
| Wait one beat | Space | Tap the stage, or the Wait button |
| Undo one beat | Z or Backspace | Undo button |
| Hold until the curtain | H | Hold button |
| Retake this role | R | Retake button |
| Re-record one earlier role and keep every other take | 1 to 4 (Role A to D) | Tap the role in the role list, or "Re-record" on the card |
| Go back a role (clears that role's take; undo restores it) | P | Prev role button |
| Ask for a nudge (offered after two failed curtains) | N | Nudge button |
| Hide a nudge | X | Hide button on the nudge |
| Lift a card (an act's title, a scene's first card, the card between takes) | Enter or Space (see below for the other keys) | Tap |
| Continue from the result card | Enter | Next scene button |
| Watch the tapes / show their paths | T / G | Buttons |
| Menu / mute | Esc / M | Buttons |

The press that lifts a card is never played as a move, so lifting a card never spends a beat. Enter, Space or a tap lift every card. An act's title card and a scene's first card are also lifted by any other game key in the table above (Esc and M keep their own meaning). The card between takes is different: besides Enter, Space and a tap, only H, T, G and a deliberate arrow or WASD press lift it, and Z, R, P and 1 to 4 keep their usual meaning there (R only lifts the card once it is up). Acts II and III open with a short title card.

The first scene of each act is open from the start; inside an act, a scene opens when the one before it is solved or skipped. Settings include sound, music, effects, "Play in tempo", reduced motion, reset progress and "unlock all scenes" (for judges short of time).

## What is in the game
- 24 scenes in three acts of 6, 8 and 10: Rehearsal (takes, marks, plates and doors), Props (crates, up to three door colours, slipping through a door behind yourself) and Tapes (roles you can't re-record). The last two scenes of Props and the two before the finale of Tapes are the hard ones: three roles to record, and the first plan that comes to mind does not work.
- Every scene ships with a solution that the test suite replays. Pars come from exhaustive search. See `docs/SCENES.md`.
- Got one role wrong? Pick that role and record it again. Every other take is kept and replays around you, the later roles too, so a mistake in the first role does not cost the takes after it. The card that comes up when a scene is not working offers this for each role.
- Ribbons: Clean (nobody is blocked on opening night) or Improv for every scene, and Brisk (at or under par) where there is more than one way to finish. 40 ribbons in all. A scene's par is shown once you have solved it.
- If a scene won't come right, the game offers a nudge after two failed curtains, a stronger one after that, and a way to skip the scene after four.
- A curtain call when the last scene is solved.
- All graphics are drawn in code and all sound is synthesized in the browser. There are no image, audio or font files and no network requests.

## The music
Each role is an instrument: the Lead a clarinet, the Rival a plucked bass, the Fool a celesta, the Diva a horn. A move plays the role's next note. The first take is a lone line, every later take joins the ones before it, and opening night plays the whole band at a steady pace.
- The notes come from a chord progression that is counted back from the curtain, so any mix of moves at any speed is in harmony, and the last beat of a take is always the last chord. It resolves when the scene works, stops on an open chord while a role is still to come, and is left hanging when the scene does not work.
- Up, down, left and right pick different notes of the chord. A wait is a breath, a blocked move is cut short, and a flub slides down. A taped role sounds like an old tape recorder until something gets in its way.
- Each act has its own key: F major, D minor ending in D major, G minor ending in B flat major. The title screen and the curtain call have short pieces of their own. Nothing plays while you think.
- The music is original and was written for this game, as code: `src/ui/score.js` decides which notes sound and when, `src/ui/band.js` plays them.

**Play in tempo** is an option, off by default: a switch on the title screen and in Settings, or `?tempo=1` at the end of the address. A soft pulse runs, and the footlights show it. A key press or a swipe near the pulse (about 120 ms either side in Act I) is "in time": it gets a fuller note, a flare of the footlights and a running count. Off the beat is still a legal move, only plainer. Pausing costs nothing: the pulse goes quiet and picks up again where you come back in. Opening night keeps the timing of your takes, and four beats out of five on the pulse earn the mark "In time" on the result card, beside the ribbons and not counted with them.

## How it was built
All production code in this repository was written by AI coding agents. The concept, requirements and task briefs also came from an agent (the main session below). AI agents did the directing, the building and the testing so far, working for the entrant, who owns the entry and its repository. No person has yet played the game or heard its sound.

| Role | Agent | What it did |
|---|---|---|
| Direction and requirements | Claude Code (Anthropic), main session | Concept, `docs/PRD.md`, `docs/PLAN.md`, task briefs, integration |
| Development: core | Claude Code subagent | `src/core/`, `tools/solver.mjs`, `tools/search.mjs`, unit tests |
| Development: interface | Claude Code subagent | `index.html`, `styles.css`, `src/ui/`, browser smoke test |
| Development: scenes | Claude Code subagent | `src/levels.js`, `docs/SCENES.md`, scene tests |
| Independent review and QA | Nine reviews, each by a fresh Claude Code agent that wrote none of the code and was given only the finished repository | `docs/QA_REPORT.md` (reviews 1 to 3), `docs/QA_RETEST_4.md` to `docs/QA_RETEST_9.md` |
| Outside code review | Gemini (Google) read the code and the texts without running the game; a second agent checked each finding against the code | Answered in section 12 of `docs/QA_REPORT.md` |

## Required documents
| Item | Where |
|---|---|
| Product requirements | `docs/PRD.md` |
| Development plan | `docs/PLAN.md` |
| Automated tests | `tests/` (unit and scene tests), `tests/e2e/smoke.mjs` (browser) |
| Coverage report | `docs/coverage/` |
| Independent AI QA findings | `docs/QA_REPORT.md` (reviews 1 to 3), `docs/QA_RETEST_4.md` and `docs/QA_RETEST_5.md` (fourth and fifth reviews, each with the developer response), `docs/QA_RETEST_6.md` (sixth review: blind play of the four newest scenes; the developer response to its findings W01 to W12 is section 10 of `docs/QA_REPORT.md`), `docs/QA_RETEST_7.md` (seventh review: blind play with the re-record feature; the developer response to its findings X01 to X10 is section 11 of `docs/QA_REPORT.md`), `docs/QA_RETEST_8.md` (eighth review: blind play from the title's jump to Act III; the developer response to its findings Y01 to Y08 is section 13 of `docs/QA_REPORT.md`), `docs/QA_RETEST_9.md` (ninth review: a re-test of those fixes; the developer response to its findings Z01 to Z05 is section 14 of `docs/QA_REPORT.md`). Section 12 of `docs/QA_REPORT.md` answers an outside code review. All nine reviews were made by AI agents; the reviewers' estimates of the entry's chance of winning have been taken out of these files, and nothing else in them was changed |
| Which agent did what | `docs/AGENT_LOG.md` |
| Playable build | This folder is the build: open `index.html` through any static server |
| Build and run instructions | This file |
| Known limitations | `docs/KNOWN_LIMITATIONS.md` |

## Tests
```
npm test          # unit tests, scene solutions, solver
npm run coverage  # the same with Node's built-in coverage
npm run e2e       # Playwright: plays scenes in Chromium and solves all 24
```
`node tools/sound.mjs <folder>` renders the music and the effects to WAV files in Chromium, for measuring.
`npm run e2e` needs Playwright and a Chromium it can launch; the other commands need only Node. The game has been tested in Chromium only.

## Layout
```
index.html, styles.css   page shell and styles
src/core/                rules of play: pure logic, no browser APIs
src/ui/                  canvas stage, screens, input, music and sound, saving
src/levels.js            the 24 scenes
tools/                   static server, solver, scene search, sound rendering, recording
tests/                   unit, scene and browser tests
docs/                    requirements, plan, scenes, QA report, coverage, screenshots
```

## Licence
Code: MIT (see `LICENSE`). There are no third-party assets.
