# Chorus of One: development plan

All production code is written by AI coding agents. A person directs, tests and manages the repository. Agent roles:
- **Development agents** write the core logic, the interface and the scenes.
- **A separate review agent**, with no part in writing the code, tests the finished game and writes `docs/QA_REPORT.md`.

| Step | What | Done when |
|---|---|---|
| 1 | Requirements (`docs/PRD.md`) and this plan | Rules of play and the core API are fixed |
| 2 | Core logic: level parser, simulation, session, with unit tests | `node --test` passes; core line coverage at or above 90% |
| 3 | Scene search tool (`tools/`) that finds and checks solutions | It solves the tutorial scenes on its own |
| 4 | Interface: stage renderer, input, beat track, screens, sound, saving | First scene playable end to end in a browser |
| 5 | Scenes: 24 scenes in 3 acts (18 before the first review, 20 until the fourth), each with a stored solution and a par | A test replays every stored solution; difficulty rises act by act |
| 6 | Browser smoke test (Playwright) and screenshots | Smoke test passes headless |
| 7 | Polish: transitions, opening-night replay, ribbons, touch, reduced motion | Checked at 360 px and 1280 px wide |
| 8 | Independent review by a separate agent; fix what it finds | `docs/QA_REPORT.md` lists each finding and its fix |
| 9 | Coverage report, build and run instructions, known limitations | Files in `docs/`; README complete |
| 10 | Publish: public repository, static hosting, entry form | Done by the entrant |
