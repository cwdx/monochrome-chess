# Monochrome Chess

[Play](https://monochrome-chess.vercel.app/) · [Study the animations](https://monochrome-chess.vercel.app/study.html#Knight/859/0)

![The opening position rendered by Ghostty in Chromium](docs/opening.png)

An original one-bit medieval chess game for the terminal and browser. The visual reference is the [1993 Macintosh game footage](https://www.youtube.com/watch?v=CVA_lQtIPAo). The characters, masonry, lettering and animation are drawn in code.

## Play

Click a piece and a marked destination, drag between them, or use the arrow keys and Return. Choose a promotion with the pointer or Q, R, B, N. White starts against a small local chess engine. Choose Settings → Two Players to play both sides.

| Key | Action |
| --- | --- |
| U / N | Undo / new game |
| M / L | Toggle computer / cycle through three search depths |
| B / F | Toggle capture battles / flip the board |
| H / Esc | Recent moves / cancel |
| Q | Quit the native game |

## Run

Use Node.js 24 or later. Run `npm ci` once, then `npm start` in Ghostty or Kitty, or `npm run dev` for Vite. The browser runs locally in a module worker. A landscape screen gives the largest board on a phone.

TUI selects the Kitty graphics protocol in a truecolor Ghostty or Kitty session. Run directly outside tmux or screen, with `COLORTERM=truecolor` and `NO_COLOR` unset. TUI's automatic half-block fallback loses fine detail at ordinary terminal sizes.

## Iterate

- Open `/study.html` on the Vite server. Pick a role, scrub its capture, flip sides, or replay. Copy the URL to share that exact frame. Use **Compare video** to open the YouTube player beside the board, or choose a local image. Local comparisons stay in the browser. The study draws the same scene directly to canvas, with no terminal transport or turn timer.
- Run `npm test` for rules, perspective, animation, input, and Kitty bytes. Run `npm run check` for TypeScript and `npm run build` for both pages.
- For the full browser path run `npx playwright-core install chromium` once or set `CHROMIUM` to an installed executable. Run `npm run shots`. Chromium plays a capture through the worker and Ghostty, compares the board pixels to the shared renderer, and saves screenshots to `shots/`. Set `BASE_URL` to verify an existing deployment. The browser clock is excluded from the pixel check.

## Graphics

The shared scene is a 640 × 432 ink-and-paper surface. Its second buffer maps visible pixels to chess squares. The same projection places the feet, draws the squares, and maps pointer coordinates back to the board. Chessops keeps the position and the pre-move snapshot. A time sampler reads that snapshot to animate the move, including castling and en passant.

The [TUI image path](https://github.com/vercel-labs/tui/blob/main/packages/tui/src/draw/image.ts) creates one RGBA image, updates its pixels on changes and places it with `drawImage`. TUI canvas modes pack pixels into cells, which limits their resolution. Like the [TUI live examples](https://github.com/vercel-labs/tui/tree/main/apps/docs/src/components/live-example), the worker installs a TTY before loading the app. The browser advertises Ghostty and translates TUI's virtual Kitty placement to a pinned placement for wterm 0.6.1. The binary image payload goes to Ghostty WASM. wterm draws it into the DOM at native resolution.

GPL-3.0-or-later
