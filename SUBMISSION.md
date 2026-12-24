# Entry text for the PWR Global Build Challenge form

Form: https://pwr.build/challenge/enter (rules: https://pwr.build/challenge/rules). The links assume a public repository `sahas-goli/chorus-of-one` with GitHub Pages on `main`; change them if the repository has another name.

**Game title:** Chorus of One

**One line:** A stage puzzle where you rehearse the roles one take at a time, beside replays of the takes you have finished.

**Description (about 120 words):**
You are the only actor in the company, and the play has four roles. Rehearse each role in its own take; every take you have finished replays beside you, beat for beat. Hold a door for the person you were a minute ago, hand yourself a crate, and have an actor standing on every mark when the curtain falls. Then watch opening night: the whole scene, all of you at once. In the last act the rest of the cast has already recorded their parts and gone home. You can't re-record their tapes, but you can get in their way, and a role that is blocked stumbles and carries on from where it stands. Turn-based, keyboard or touch, in the browser, with graphics drawn in code and a score in which each role is an instrument and each move writes it a note.

**The tempo mode, in three sentences (if the form has room):** On a first visit the game plays in tempo, and each move is timed to a pulse. Land a handoff, where one role steps on a plate and another goes through its door, both on the pulse, and the two instruments ring together on opening night; miss it and the game says who was early or late and lets you record that role again. The puzzles and their ribbons do not need it, and one button switches it off.

**Repository:** https://github.com/sahas-goli/chorus-of-one
**Playable build:** https://sahas-goli.github.io/chorus-of-one/
**The same build, straight into the tempo mode:** https://sahas-goli.github.io/chorus-of-one/?tempo=1

**Links to the required items:**
| Item | Link |
|---|---|
| Game source code | https://github.com/sahas-goli/chorus-of-one/tree/main/src |
| Product requirements document | https://github.com/sahas-goli/chorus-of-one/blob/main/docs/PRD.md |
| Development plan | https://github.com/sahas-goli/chorus-of-one/blob/main/docs/PLAN.md |
| Automated tests | https://github.com/sahas-goli/chorus-of-one/tree/main/tests |
| Code coverage report | https://github.com/sahas-goli/chorus-of-one/tree/main/docs/coverage |
| Independent AI QA findings | Reviews 1 to 3 and the developer responses: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_REPORT.md <br> Review 4: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_RETEST_4.md <br> Review 5: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_RETEST_5.md <br> Review 6: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_RETEST_6.md <br> Review 7: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_RETEST_7.md <br> Review 8: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_RETEST_8.md (answered in section 13 of QA_REPORT.md) <br> Review 9: https://github.com/sahas-goli/chorus-of-one/blob/main/docs/QA_RETEST_9.md (answered in section 14 of QA_REPORT.md) |
| Playable build | https://sahas-goli.github.io/chorus-of-one/ |
| Build and run instructions | https://github.com/sahas-goli/chorus-of-one/blob/main/README.md |
| Known limitations | https://github.com/sahas-goli/chorus-of-one/blob/main/docs/KNOWN_LIMITATIONS.md |

**Development agent or tool:** Claude Code (Anthropic), main session plus three development subagents (core, interface, scenes).

**Review or QA agent or tool:** Nine independent reviews, each by a fresh Claude Code agent that wrote none of the code and was given only the finished repository. Reviews 1 to 3 are in `docs/QA_REPORT.md`, reviews 4 to 9 in `docs/QA_RETEST_4.md` to `docs/QA_RETEST_9.md`; the findings of the eighth are answered in section 13 of `docs/QA_REPORT.md` and those of the ninth in section 14. An outside code review by Gemini (Google), which read the code and texts without running the game, is answered in section 12 of `docs/QA_REPORT.md`. An outside review of the music and the tempo mode by Codex (OpenAI), which ran the tests and its own probes and did not listen to the sound, is answered in section 15.

**Who directed and tested:** AI agents did the directing, the building and the testing so far, working for the entrant, who owns the entry and its repository. No person has yet played the game or heard its sound.

**Human-authored production code:** none.
