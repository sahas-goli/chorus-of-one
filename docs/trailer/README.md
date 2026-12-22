# Trailer

| File | What it is |
|---|---|
| `chorus-of-one-trailer.mp4` | Gameplay trailer, about 30 seconds, 1280x720, H.264 (yuv420p) |
| `chorus-of-one.gif` | A 6 to 8 second loop of one scene, 640 px wide |

Both are silent. They are recorded from a headless browser, which captures no audio; the game itself has synthesized sound.

Everything on screen is the real game, played with key presses from the solutions stored in `src/levels.js`. The captions and the black cuts between shots are added to the page by the recording script and are not part of the game.

## Shots
1. The title screen.
2. A two-role scene with a door: take 1, the card between takes, take 2 beside the replay of take 1, the curtain, opening night and the result card.
3. A scene with a crate and a door, joined partway through its last take.
4. A scene from the act with tapes: the tape's path on the floor, the tape blocked so that it stumbles, and the scene solved.
5. The curtain call.

## Regenerate
```
npm run trailer
```
This runs `tools/trailer.mjs`. It starts its own server on a free port, records the page in Chromium with Playwright, and converts the recording with the `ffmpeg` and `ffprobe` found on `PATH` (or named in the `FFMPEG` and `FFPROBE` environment variables). It needs Playwright and a Chromium it can launch (the same as `npm run e2e`); without ffmpeg it records and then stops with a message, writing nothing. It takes about a minute and overwrites the two files above. Scenes are picked by what they contain, so the trailer follows `src/levels.js` as it changes.
