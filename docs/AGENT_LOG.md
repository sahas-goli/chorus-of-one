# Agent log: who did what

All production code in this repository was written by AI coding agents (Claude Code, Anthropic). No production code was written by hand. The entrant owns the entry and manages the repository, so commits carry the repository owner's name; this file maps each commit to the agent role that produced its content.

Roles:
- **Director**: the main Claude Code session. It wrote the requirements and plan, briefed the other agents, integrated their work and wrote the documents.
- **Development agents**: Claude Code subagents briefed by the director, one each for the core rules, the interface and the scenes. Each worked only in its own files.
- **Review agents**: fresh Claude Code agents with no memory of the development work. Each was given only the finished repository, was told not to change game files, and tested the running game in a browser.

Times are UTC on 2026-12-22. The rows for commits before 08:54 were reconstructed from the commit history and the plan; the briefs are summaries, except where marked "verbatim".

| Commit (subject) | Time | Role | Brief, in short |
|---|---|---|---|
| requirements and plan | 07:01 | Director | Concept, `docs/PRD.md`, `docs/PLAN.md` |
| core rules, session, solver and unit tests | 07:13 | Development: core | Implement PRD sections 4 and 9 as pure functions with unit tests and a solver |
| stage renderer, screens, input, sound, saving and browser smoke test | 07:41 | Development: interface | Build the playable game on the core API; code-drawn art, synthesized sound, Playwright smoke test |
| 18 scenes with checked solutions; taped roles added to the rules | 07:47 | Development: scenes, core | Design scenes with the search tool; every scene ships a solution the tests replay |
| second scene pass | 07:52 | Development: scenes | Rebuild Act III around taped roles |
| taped roles in the interface, all-scenes smoke test | 07:54 | Development: interface | Show tapes; browser test solves every scene |
| README and licence | 07:55 | Director | Documents |
| independent QA report (31 findings, all open) | 08:17 | Review 1 | Review the finished repository and the running game; change nothing; write `docs/QA_REPORT.md` |
| third scene pass after review | 08:28 | Development: scenes | Answer review findings F03, F04, F13, F24 |
| review fixes | 08:44 | Development: interface, core | Answer the other review findings; add a developer response to each row of the report |
| later commits | | see below | |

## Later reviews and fixes
- **Second review** (commit "second independent review"): a fresh review agent re-tested the first round of fixes and reported 13 new findings (N01 to N13), `docs/QA_REPORT.md` section 8. A development agent fixed them (commit "second-review fixes").
- **Third review**: at the same time, another fresh review agent played the earlier build as a contest judge would, with real key presses and no test hooks. Its brief began (verbatim): "You are a strict, sceptical contest judge. Do not change any file ... Play it as a first-time judge would, with real key presses through Playwright ... Do NOT use any test hook". Findings T01 to T13 are in `docs/QA_REPORT.md` section 9.
- A development agent then implemented the third review's findings (commit "nudges and scene skip, docked stuck card, curtain call, ...") and merged them with the second-review fixes. Its brief listed the findings in priority order and required a test for each logic change.
- **Trailer** (Dec 22, about 11:00 UTC): the interface development agent wrote `tools/trailer.mjs`, which records `docs/trailer/` from the real game. The director wrote `docs/VOTE_PLAN.md`. No game code changed.
- **Fourth review and fixes**: a fresh review agent re-tested T01 to T13 and played Acts II and III blind (`docs/QA_RETEST_4.md`, findings R01 to R08). A development agent then fixed them: the between-takes card now waits for the player, opening night is slower, maps are drawn larger, and the stage directions of Acts II and III no longer give the idea away. Its response is at the end of that file. Screenshots, coverage and the trailer were made again.
- **Level design, run 4** (2026-12-22): a development agent in the role of level design agent answered the fourth review's "short, and nothing resisted a first attempt". Its brief asked for four harder scenes from the existing rules, each searched exhaustively, each with a first plan that fails, and for every count in the documents to be made true. It added a2s7 "Hold, Please", a2s8 "Top Billing", a3s8 "The Unwitting Stagehand" and a3s9 "In Order of Appearance" (24 scenes, 300 player key presses, 40 ribbons), tests for them, and, outside the scene files, a save-format step in `src/ui/storage.js` so that an old save's Curtain Call (a3s8, now a3s10) keeps its place. No file in `src/core` changed. Numbers and the plans that fail are in `docs/SCENES.md`, "The four scenes of run 4". Screenshots, coverage and the trailer were made again. A review agent played the four new scenes blind afterwards (`docs/QA_RETEST_6.md`).
- **Fifth review and fixes** (2026-12-22): a fresh review agent played the 20-scene build blind as a strict judge (`docs/QA_RETEST_5.md`, findings V01 to V08). A development agent then answered V01 to V04 and V06 to V08: the side layout is used at 1440x900 and 1920x1080 as well, the status lines wrap only at their separators, no key that lifts a card is played (the first card of a scene included), the dead time after the between-takes card is lifted went from 400 ms to 100 ms, both cards name Enter and Space, the Scenes page opens at the top, and Acts II and III open with a title card. V05 (difficulty) is a design finding and was left to the level design pass above. The same agent shortened the trailer so that it stays inside its 28 to 35 seconds, and marked sections 3, 5 and 6 of `docs/QA_REPORT.md` as describing the 18-scene build. Its response is at the end of `docs/QA_RETEST_5.md`. No file in `src/core` and no scene changed. Screenshots, coverage and the trailer were made again.
- **Sixth-review fixes** (2026-12-22): a development agent answered the sixth review (`docs/QA_RETEST_6.md`, findings W01 to W12). Its brief listed the cheap findings first (W02, W03, W06 to W11) and then the reviewer's main request, W01, as "amend one take": re-record any earlier role while every other take, the later ones included, replays around it, with the logic in the core and session layer under unit tests, and to be taken out again whole if it could not be made clean. It was kept. The same agent hid the par until a scene is solved, added a way to hide nudges, placed the Bravo card clear of the actors, and fixed the phone Scenes page. `src/core/session.js` and `src/core/sim.js` changed (new `amend`, `canAmend`, `cancelAmend`; `runTake` takes the live role). No map, solution or par changed; one hint and four nudges were reworded. Its response is section 10 of `docs/QA_REPORT.md`. Screenshots, coverage and the trailer were made again. No review agent has re-tested this pass.

## What the entrant did
Owns the entry, publishes the repository and the hosted build, and submits the entry form. The entrant wrote no production code.
