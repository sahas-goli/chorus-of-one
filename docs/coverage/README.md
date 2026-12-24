# Coverage

`npm run coverage` runs every unit test with Node's built-in coverage over **all of `src/`**
and writes the table to `coverage.txt` in this folder.

## How to read it

Node's coverage lists only the files that a test loads. One file cannot be loaded without
a browser, so it is not in the table and not in its "all files" total. The report lists
it underneath the table with its line count and "0% unit coverage".

| File | Why it is not unit-tested, or hardly | What exercises it instead |
|---|---|---|
| `src/ui/main.js` | Boots on import: reads the document, storage and dialogs | `npm run e2e` (Playwright, Chromium) |
| `src/ui/play.js` | Builds the HUD and the cards in the DOM. Only its pulse and its pause are unit-tested (`tests/music-review.test.js`), so it has a low number in the table, and it pulls the "all files" total down | `npm run e2e` |

`play.js` used to hold the play screen's phase logic. That logic now lives in
`src/ui/flow.js`, which has no DOM in it and is unit-tested (`tests/ui-flow.test.js`).
`play.js` is the thin layer that turns the flow's calls into DOM and canvas updates.

Three files are measured through stand-ins rather than a real browser
(`tests/ui-render.test.js`):

- `src/ui/render.js` draws every shipped scene, in every mode, into a canvas context that
  accepts any call. This proves the drawing code runs for every scene without throwing. It
  says nothing about how the result looks; that is checked by eye from the screenshots
  written by `npm run screenshots`.
- `src/ui/audio.js` and `src/ui/band.js` run against a fake `AudioContext`. No sound was listened to. What the
  notes are is tested for behaviour in `tests/ui-score.test.js`, how long they overlap in
  `tests/sounding.test.js`, and the timing of "Play in tempo" in `tests/ui-tempo.test.js` and
  `tests/handoff.test.js`.
- `src/ui/input.js` runs against fake keyboard and pointer events.

So the honest summary is: the rules (`src/core`), the phase machine, storage, the models and
the animation maths are tested for behaviour, and so are the notes and their overlap; drawing,
the effects and input are tested for "runs on every scene and maps events correctly"; the DOM layer is tested only by the browser test.
