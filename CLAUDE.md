# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Classic falling-blocks game in vanilla JavaScript + HTML5 Canvas + CSS. No dependencies, no `package.json`, no build step, no linter, no test suite. The README and UI text are in Spanish.

## Running

Open `index.html` directly (`start index.html` on Windows), or serve the folder statically:

```bash
python -m http.server 8000   # then open http://localhost:8000
npx serve .
```

There are no automated tests; verify changes by playing in the browser.

## Architecture

Three files: `index.html` (DOM: `#board` canvas, side panel with `#score`/`#lines`/`#level`, `#next-canvas`, `#overlay`), `style.css` (dark theme), and `game.js` (all logic, loaded as a plain non-module script with `'use strict'`).

`game.js` key points:
- **Global mutable state**: `board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId` are module-level `let`s, (re)initialized in `init()`, which is also the restart handler.
- **Board model**: `ROWS × COLS` matrix; each cell is `0` (empty) or a piece type index 1–7. The same index keys into `COLORS` and is the value stored inside `PIECES[type]` shape matrices, so a shape's cells carry their own color.
- **Pieces** are `{ type, shape, x, y }`. Rotation (`rotateCW`) is transpose + row reverse on the square shape matrix; `tryRotate` applies simple horizontal wall kicks `[0, -1, 1, -2, 2]`.
- **`collide(shape, ox, oy)`** is the single collision primitive used by movement, rotation, gravity, ghost (`ghostY`) and spawn. Cells with `ny < 0` are allowed (above the board).
- **Game loop** (`loop`) uses `requestAnimationFrame`, accumulating `dt` into `dropAccum` and applying gravity when it exceeds `dropInterval`. Pause/game over work by `cancelAnimationFrame(animId)`; unpausing resets `lastTime` and calls `loop` directly.
- **Piece lifecycle**: `lockPiece()` → `merge()` → `clearLines()` (updates lines/score/level/`dropInterval`) → `spawn()` (promotes `next`, generates a new one, calls `endGame()` if the new piece collides immediately, redraws the preview).
- **Scoring/speed**: `LINE_SCORES[cleared] * level`; soft drop +1/row, hard drop +2/row; level = `floor(lines/10)+1`; `dropInterval = max(100, 1000 - (level-1)*90)`.
- **Input**: a single `keydown` listener on `document` (`e.code`: arrows, `KeyX`, `Space`, `KeyP`), which calls `updateHUD()` after every key.

## Gotchas

- Board geometry is duplicated: if you change `COLS`, `ROWS` or `BLOCK` in `game.js`, update the `<canvas id="board">` `width`/`height` in `index.html` to `COLS*BLOCK` × `ROWS*BLOCK`. The next-piece preview assumes a 4×4 grid of 30px cells (`#next-canvas` is 120×120).
- Controls are listed in three places: the `keydown` handler, the controls list in `index.html`, and the README table — keep them in sync.
