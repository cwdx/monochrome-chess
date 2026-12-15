# Rook & Crown

[Play in 3D](https://monochrome-chess.vercel.app/) · [Play in 2D](https://monochrome-chess.vercel.app/?view=2d) · [Study the animations](https://monochrome-chess.vercel.app/study.html#Knight/859/0)

[![The perspective court in Chromium](docs/opening.png)](https://monochrome-chess.vercel.app/)
[![The flat board in Chromium](docs/flat.png)](https://monochrome-chess.vercel.app/?view=2d)

An original one-bit medieval chess game for the terminal and browser. The visual reference is the [1993 Macintosh game footage](https://www.youtube.com/watch?v=CVA_lQtIPAo). The characters, masonry, lettering and animation are drawn in code. The flat board has its own engraved chessmen and two landscape illustrations.

## Play

Use **Settings → 2D Board** for quick play or **Settings → 3D Board** for the animated court. Switching boards keeps your position, selection, orientation and move record. If a piece is moving, it finishes its move immediately.

Click a piece and a marked destination, drag between them, or use the arrow keys and Return. Choose a promotion with the pointer or Q, R, B, N. The browser starts with two players. Choose Settings → Play Computer to play White against the local chess engine.

| Key | Action |
| --- | --- |
| 2 / 3 / V | Show 2D / show 3D / switch views |
| U / N | Undo / new game |
| M / L | Toggle computer / cycle through three search depths |
| P / S / K | Page / Squire / Knight difficulty |
| B / F | Toggle 3D capture battles / flip the board |
| H / Esc | Recent moves / cancel |
| Q | Quit the native game |

## Chess Desk in the browser

[Open the board with Chess Desk](https://monochrome-chess.vercel.app/?view=2d&desk=1), click **Chess Desk** (or **Desk** in compact mode) in the menu bar or press **/**. The TUI draws Chess Desk beside the board in wide windows and underneath it on narrow screens. The close box in its title bar hides it. Click an example to edit it before sending. Click the dark input line to position the blinking caret, then type a move or question and press Return. Click the board to use its keyboard shortcuts again. Press **/** to return to the editor. Up and Down browse the conversation. Tab cycles through the current actions. Page Down pages through long replies. Escape stops a pending reply, leaves a study or closes the console. Click the review graph to jump to a move.

- Play with **e4**, **g1f3**, **knight takes c6**, **castle queenside** or **a8=N**. Choose the origin or promotion when prompted.
- Try **play against me**, **two players**, **flip board**, **2D**, **3D**, **undo**, **sound off**, **find 2+1** or **cancel search**. A search posts an unrated FICS seek. Coaching and WebMCP are disabled during Live Blitz. Direct commands still use FICS confirmation and premove rules.
- **Hint** searches two plies. **Review** steps through the game and shows a rough White-relative material and piece-placement graph. **Alternative** branches from before the displayed move. These are teaching aids, not tournament-strength evaluations.
- **Study** includes a small opening book, an Open Sicilian walkthrough and three mate-in-one puzzles. Use **Return** to leave a study without changing the game.
- **Mic** listens for one utterance. **Listen** keeps taking turns until stopped, the console closes or the tab is hidden. Hold **Ctrl+Space** to talk after model setup. **Speak** reads replies using the browser's speech service. **Sound** controls locally synthesized effects. These two preferences persist in a cookie.
- The optional [NVIDIA Parakeet TDT v3 ONNX conversion](https://huggingface.co/ysdede/parakeet-tdt-0.6b-v3-onnx) by ysdede (CC BY 4.0) downloads on first use. Allow about 670 MB for mobile/WASM or 1.26 GB for desktop WebGPU FP16, plus runtime memory. Chess Desk asks before fetching missing model files. Compatible desktops can choose the smaller CPU model too. The worker fetches the model files and Vercel-hosted ONNX runtime in parallel. Opening Chess Desk warms an existing IndexedDB cache after the first setup. Background warmup never downloads weights or opens the mic. Private browsing or low storage may prevent caching. Use HTTPS or localhost. Recognition runs in a dedicated worker. Only finalized phrases can submit a move.
- Moves and study controls are local. Conversation sends text, board position, recent moves and a shallow alternative to the Eve service on Vercel. Raw mic audio stays on the device. Only enable continuous listening where you are comfortable sending unrecognized commands as questions. The optional browser read-aloud service can use an online voice.

### Agent and browser tools

The Vite plugin mounts the Eve service at `/eve/v1`. The public chess channel accepts a bounded JSON request at `/eve/v1/chess/ask` and validates a structured reply. GPT-OSS 20B runs on AI Gateway with Qwen3.5 Flash as fallback. Vercel supplies project OIDC. For local chat, provide Gateway credentials to the development server (for example, export `AI_GATEWAY_API_KEY` before `npm run dev`). Static builds without the agent still support board controls and local study. Gateway and workflow usage can incur costs. The burst guard is per instance, not a global spending cap.

Chess Desk can inspect a copy with `study_position`. The browser requests NDJSON for progress, tool activity and the final reply. Plain JSON is also supported. The client checks suggestions against chessops. Click a move in a generated line to explore on a copy, then use Return to go back. Only the explicit Play button commits a suggestion. A small renderer maps `@json-render/core` specs onto the same one-bit framebuffer as the game. The prebuilt terminal adapter currently targets an older version of `tui`.

Browsers with WebMCP expose five tools through `document.modelContext` (or the older `navigator.modelContext`).

| Tool | Inputs |
| --- | --- |
| `chess_position` | Read the local FEN, legal moves and history |
| `chess_move` | Pass the latest `position` FEN and one SAN or UCI `move` |
| `chess_view` | Set `view` to `2d`, `3d` or `flip` |
| `chess_study` | Set `topic` to `hint`, `review`, `opening`, `lesson`, `puzzle` or `home` |
| `chess_ask` | Send a chess `question` to Chess Desk and show the answer on the board |

Run `npm test`, `npm run check` and `npm run build`. For the browser integration check, serve the build, set `BASE_URL` and `CHROMIUM` to the server URL and a recent Chromium executable, then run `node scripts/check-eve.mjs`. The test uses native WebMCP and stubs the chat response.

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

### Play modes

Open **Play → Live Blitz** (or press **G**) in the terminal or browser. Choose
**2+1**, **3+0**, **3+2** (default), or **5+0**, then **Find opponent**. The lobby
shows the number of distinct people advertising that unrated clock, not a count
of everyone online or a guarantee that they'll accept. **Esc** cancels a search
or premove; **R** opens the resign confirmation. On the opponent's turn you can
select a piece or queue one premove. Tap two squares or drag a piece on either
board. Corner marks show capture targets, including conditional pawn diagonals.
Drops settle immediately. A live drop is a visual preview until FICS confirms it, and a rejection restores the last confirmed position.
A premove only fires if the next server position
makes it legal. **Q/R/B/N** choose a promotion (or use arrows and Return).

**Play → Over the Board** returns to the local game without losing its position.
**Settings** still controls two-player or computer play, the board view, and
3D battles. 2D slides take 150 ms and can be interrupted by the next move.

Use `npm start -- --fics` to launch straight into the terminal lobby (TCP to
`freechess.org:5000`). The browser uses FICS's public Timeseal WebSocket, with
no proxy or account. Browser searches time out after 45 seconds. Cookies
remember the mode, clock, local board settings, audio preferences and whether
Chess Desk was open. Opening the desk never starts the microphone. The links
`?desk=1`, `?desk=0`, `?view=2d` and `?view=3d` apply once so that subsequent
choices survive a refresh. Older `?eve=1` links still work. The browser saves the local
game and last confirmed live position in this tab so refreshes don't lose the
board. A connection drop retries the lobby without starting a new search.
If FICS ends a guest connection, the interrupted game is review-only by FICS
rules. It never retries an unconfirmed move or premove.
