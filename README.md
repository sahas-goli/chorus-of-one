# Chorus of One

A stage puzzle for the browser. You are the only actor in the company, and the play has four roles. Rehearse each role in its own take; your earlier takes replay beside you, beat for beat. Hold a door for the person you were a minute ago, and get every role onto its mark before the curtain falls.

In Act III the rest of the cast has already recorded their parts and gone home. Their tapes can't be re-recorded, but you can get in their way.

![Two taped roles and one live role on stage](docs/screenshots/tapes-mid-play.png)

Entry for the [PWR Global Build Challenge](https://pwr.build/challenge), Season 1.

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
| Go back a role | P | Prev role button |
| Continue | Enter | Tap |
| Watch the tapes / show their paths | T / G | Buttons |
| Menu / mute | Esc / M | Buttons |

Settings include sound, reduced motion, reset progress and "unlock all scenes" (for judges short of time).

## What is in the game
- 20 scenes in three acts: Rehearsal (takes, marks, plates and doors), Props (crates, two door colours, slipping through a door behind yourself) and Improv (tapes you can't re-record).
- Every scene ships with a solution that the test suite replays, and a par found by exhaustive search. See `docs/SCENES.md`.
- Two ribbons per scene: Clean (nobody stumbled) or Improv, and Brisk (at or under par).
- All graphics are drawn in code and all sound is synthesized in the browser. There are no image, audio or font files and no network requests.

## How it was built
All production code in this repository was written by AI coding agents. The concept, requirements and task briefs also came from an agent (the main session below). The entrant owns the entry and manages the repository.

| Role | Agent | What it did |
|---|---|---|
| Direction and requirements | Claude Code (Anthropic), main session | Concept, `docs/PRD.md`, `docs/PLAN.md`, task briefs, integration |
| Development: core | Claude Code subagent | `src/core/`, `tools/solver.mjs`, `tools/search.mjs`, unit tests |
| Development: interface | Claude Code subagent | `index.html`, `styles.css`, `src/ui/`, browser smoke test |
| Development: scenes | Claude Code subagent | `src/levels.js`, `docs/SCENES.md`, scene tests |
| Independent review and QA | A separate Claude Code agent that wrote none of the code and only saw the finished repository | `docs/QA_REPORT.md` |

## Required documents
| Item | Where |
|---|---|
| Product requirements | `docs/PRD.md` |
| Development plan | `docs/PLAN.md` |
| Automated tests | `tests/` (unit and scene tests), `tests/e2e/smoke.mjs` (browser) |
| Coverage report | `docs/coverage/` |
| Independent AI QA findings | `docs/QA_REPORT.md` |
| Playable build | This folder is the build: open `index.html` through any static server |
| Build and run instructions | This file |
| Known limitations | `docs/KNOWN_LIMITATIONS.md` |

## Tests
```
npm test          # unit tests, scene solutions, solver
npm run coverage  # the same with Node's built-in coverage
npm run e2e       # Playwright: plays scenes in Chromium and solves all 20
```
`npm run e2e` needs Playwright and a Chromium it can launch; the other commands need only Node. The game has been tested in Chromium only.

## Layout
```
index.html, styles.css   page shell and styles
src/core/                rules of play: pure logic, no browser APIs
src/ui/                  canvas stage, screens, input, sound, saving
src/levels.js            the 20 scenes
tools/                   static server, solver and scene search
tests/                   unit, scene and browser tests
docs/                    requirements, plan, scenes, QA report, coverage, screenshots
```

## Licence
Code: MIT (see `LICENSE`). There are no third-party assets.
