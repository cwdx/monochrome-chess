# Rook & Crown

[Play in 3D](https://monochrome-chess.vercel.app/) · [Play in 2D](https://monochrome-chess.vercel.app/?view=2d) · [Study the animations](https://monochrome-chess.vercel.app/study.html#Knight/859/0)

[![The perspective court in Chromium](docs/opening.png)](https://monochrome-chess.vercel.app/)
[![The flat board in Chromium](docs/flat.png)](https://monochrome-chess.vercel.app/?view=2d)

An original one-bit medieval chess game for the terminal and browser. The visual reference is the [1993 Macintosh game footage](https://www.youtube.com/watch?v=CVA_lQtIPAo). The characters, masonry, lettering and animation are drawn in code. The flat board has its own engraved chessmen and two landscape illustrations.

## Play

Use **Settings → 2D Board** for quick play or **Settings → 3D Board** for the animated court. Switching boards keeps your position, selection, orientation and move record. If a piece is moving, it finishes its move immediately.

Click a piece and a marked destination, drag between them, or use the arrow keys and Return. Choose a promotion with the pointer or Q, R, B, N. White starts against a small local chess engine. Choose Settings → Two Players to play both sides.

| Key | Action |
| --- | --- |
| 2 / 3 / V | Show 2D / show 3D / switch views |
| U / N | Undo / new game |
| M / L | Toggle computer / cycle through three search depths |
| P / S / K | Page / Squire / Knight difficulty |
| B / F | Toggle 3D capture battles / flip the board |
| H / Esc | Recent moves / cancel |
| Q | Quit the native game |

## Run

Use Node.js 24 or later. Run `npm ci` once, then `npm start` in Ghostty or Kitty. Use `npm start -- --2d` to open the flat set directly, or `npm run dev` for Vite. The browser runs locally in a module worker. On narrow phones in portrait, the 2D board fills the width. Rotate to landscape to see the illustrated margins.

TUI selects the Kitty graphics protocol in a truecolor Ghostty or Kitty session. Run directly outside tmux or screen, with `COLORTERM=truecolor` and `NO_COLOR` unset. TUI's automatic half-block fallback loses fine detail at ordinary terminal sizes.

## Iterate

- Open `/study.html` on the Vite server. Choose [Midgame](https://monochrome-chess.vercel.app/study.html#Midgame/666/0) for a crowded position or isolate a single role, switch between flat and perspective, scrub its capture, flip sides, or replay. Copy the URL to share that exact frame. Use **Compare video** to open the YouTube player beside the board, or choose a local image. Local comparisons stay in the browser. The study draws the same scene directly to canvas, with no terminal transport or turn timer.
- Run `npm test` for rules, both projections, animation, input, and Kitty bytes. Run `npm run check` for TypeScript and `npm run build` for both pages.
- For the full browser path run `npx playwright-core install chromium` once or set `CHROMIUM` to an installed executable. Run `npm run shots`. Chromium plays a capture through the worker and Ghostty, changes boards during a turn, checks canvas geometry, compares the board pixels to the shared renderer, and saves desktop and phone screenshots to `shots/`. Set `BASE_URL` to verify an existing deployment. The browser clock is excluded from the pixel check.

## Graphics

The shared scene is a 640 × 432 ink-and-paper surface. Its second buffer maps visible pixels to chess squares. Each view uses its own projection for drawing and input. In 3D the figure pixels can be clicked above their squares. In 2D each square is a 48 × 48 grid cell. Chessops keeps the position and the pre-move snapshot. A time sampler reads that snapshot to animate the move, including castling and en passant.

The 3D figures register at their feet. Plate armor, limbs and drapery hold intermediate light levels in cached animation frames. The renderer narrows the soldiers, horses and towers with distance. The court portraits stay at full resolution so that a single-pixel eye or mouth survives. A 4 × 4 ordered dither moves with each character and resolves its shading to black and white after projection. The ground and its engraved hatching are drawn once.

The [rook](https://monochrome-chess.vercel.app/study.html#Rook/1335/0) unfolds from masonry into a stone guardian, including during castling. Soldiers brace in profile, horses rear and the [queen](https://monochrome-chess.vercel.app/study.html#Queen/1260/0) scatters her opponent into birds. The animation sampler computes each pose from elapsed time. The study page and regression tests share positions in `examples.ts` so you can inspect the same frame after a change.

The [TUI image path](https://github.com/vercel-labs/tui/blob/main/packages/tui/src/draw/image.ts) creates one RGBA image, updates its pixels on changes and places it with `drawImage`. TUI canvas modes pack pixels into cells, which limits their resolution. Like the [TUI live examples](https://github.com/vercel-labs/tui/tree/main/apps/docs/src/components/live-example), the worker installs a TTY before loading the app. The browser advertises Ghostty and translates TUI's virtual Kitty placement to a pinned placement for wterm 0.6.1. The binary image payload goes to Ghostty WASM. wterm draws it into the DOM at native resolution.

GPL-3.0-or-later

### FICS guest blitz (terminal only)

Run `npm start -- --fics` in your terminal (`--2d` also works). Once connected,
press **O** or choose **File → Find 5+0 game** to advertise an unrated blitz game
on the Free Internet Chess Server. **Esc** cancels a pending search; **R** opens
the resign confirmation. Press **O** again after a game to find a new opponent,
or to reconnect after a disconnect. No FICS account or separate proxy is needed.

The opponent, position, clocks and result come from FICS. The local computer
player and undo are disabled in this mode. A guest connection that drops cannot
be relied on to resume a match. The browser build and default local play are
unchanged. This mode needs outbound TCP access to `freechess.org:5000`.

### Play modes on the Vercel site

Choose **OTB** for two players sharing the board (or choose Play Computer in
Settings), or open **Live Blitz**, select **3+0**, **3+2**, or **5+0**, and click
**Find opponent**. Selecting Live Blitz alone does not enter a queue. Switching
back preserves the local board; leaving a live game closes the guest connection.

The same-origin Vercel WebSocket route connects to FICS over TCP. It accepts
only supported guest seeks, cancel, resign, and chess moves; no free-form
commands or destination addresses. It filters out registered computer accounts
through the FICS seek formula. Searches time out after 45 seconds, and a new
connection does not recover a disconnected FICS guest game. Vercel WebSocket
duration limits apply (configured for 800 seconds on the existing project).
Use `vercel dev` to run the API route locally; Vite alone serves offline OTB.
