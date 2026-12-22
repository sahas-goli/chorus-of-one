# Entry text for the PWR Global Build Challenge form

Form: https://pwr.build/challenge/enter (rules: https://pwr.build/challenge/rules). Replace the two placeholders once the public repository and the hosted build exist.

**Game title:** Chorus of One

**One line:** A stage puzzle where you play every role yourself, one take at a time, beside replays of your earlier takes.

**Description (about 120 words):**
You are the only actor in the company, and the play has four roles. Rehearse each role in its own take; every earlier take replays beside you, beat for beat. Hold a door for the person you were a minute ago, hand yourself a crate, and get every role onto its mark before the curtain falls. Then watch opening night: the whole scene, all of you at once. In the last act the rest of the cast has already recorded their parts and gone home. You can't re-record their tapes, but you can get in their way, and a role that is blocked stumbles and carries on from where it stands. Turn-based, keyboard or touch, in the browser, with drawn-in-code graphics and synthesized sound.

**Repository:** REPO_URL
**Playable build:** PLAY_URL

**Links to the required items:**
| Item | Link |
|---|---|
| Game source code | REPO_URL/tree/main/src |
| Product requirements document | REPO_URL/blob/main/docs/PRD.md |
| Development plan | REPO_URL/blob/main/docs/PLAN.md |
| Automated tests | REPO_URL/tree/main/tests |
| Code coverage report | REPO_URL/tree/main/docs/coverage |
| Independent AI QA findings | REPO_URL/blob/main/docs/QA_REPORT.md |
| Playable build | PLAY_URL |
| Build and run instructions | REPO_URL/blob/main/README.md |
| Known limitations | REPO_URL/blob/main/docs/KNOWN_LIMITATIONS.md |

**Development agent or tool:** Claude Code (Anthropic), main session plus three development subagents (core, interface, scenes).

**Review or QA agent or tool:** A separate Claude Code agent that wrote none of the code and reviewed the finished repository. Its report is `docs/QA_REPORT.md`.

**Human-authored production code:** none.
