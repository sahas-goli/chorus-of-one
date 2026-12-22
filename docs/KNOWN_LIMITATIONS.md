# Known limitations

- **Browsers.** Tested in Chromium only (by the automated browser test and by the review agent). Firefox and Safari have not been run.
- **Sound.** All sound is synthesized with the Web Audio API and has been checked only by code review and by tests against a stub audio context. No one has listened to it yet.
- **Screen readers.** Buttons, the beat track and status changes are labelled and announced, but the stage is a canvas. The positions of walls, doors, plates and actors are not available as text, so the game cannot be played with a screen reader alone.
- **Length.** 20 scenes; a perfect run is about 217 key presses, and a first play-through takes roughly 30 to 45 minutes.
- **Third act.** Six of its eight scenes have a single solved layout, so some of them come down to timing. The "Watch tapes" preview and the drawn tape paths are there to help.
- **Recording blind.** A few scenes ask you to record a role walking into a door that only opens in a later take. One early scene teaches this, and undo works across takes, but it can still surprise.
- **Unit coverage.** `src/ui/main.js` and `src/ui/play.js` need a browser DOM and are covered only by the browser test (`tests/e2e/smoke.mjs`), not by unit tests. `docs/coverage/` says so.
- **Rendering tests.** The renderer and audio tests prove the code runs on every scene. They do not check how it looks or sounds.
- **Keys carried across cards.** A movement key pressed while a between-takes card is showing is applied to the new take.
- **Very small or very large screens.** Layout is checked from 360 px wide phones to 2560 px desktops. Below 360 px some text can overflow by a few pixels.
- **No editor, no online features, no music track, English only.**
- **Open review findings.** `docs/QA_REPORT.md` keeps the status of every finding from the independent review.
