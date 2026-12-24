# ChessDuel 64

*A bit medieval.*

Proper chess on a one-bit Macintosh court, in the browser or your terminal. Play a friend, challenge The Vizier or join a live blitz game. Defend the king. He won't help.

[Play](https://monochrome-chess.vercel.app/) · [Flat board](https://monochrome-chess.vercel.app/?view=2d) · [3D court](https://monochrome-chess.vercel.app/?view=3d) · [Open The Vizier](https://monochrome-chess.vercel.app/?view=2d&desk=1)

<a href="https://monochrome-chess.vercel.app/?view=3d"><img src="docs/opening.png" width="49%" alt="The court and its two armies in perspective"></a>
<a href="https://monochrome-chess.vercel.app/?view=2d"><img src="docs/flat.png" width="49%" alt="Flat chessboard between two castle landscapes"></a>

## Sit down to play

The title counts down for two seconds, then the four-second show starts automatically. Tap the title to start early with sound, subject to your browser’s audio settings. Choose **Skip** or press **Esc** to go straight to the board. During the show, any tap or key skips it. The browser honours your reduced-motion setting on first launch. [Skip the intro](https://monochrome-chess.vercel.app/?intro=0) without changing your preferences.

Choose **Two Players**, **Play The Vizier** or **Live Blitz** under **Game**. Against The Vizier, pick White, Black or Random and choose Page, Squire or Knight. The computer plays locally. Page uses the small built-in player. Squire and Knight use Stockfish 19 Lite with different search budgets and skill levels. Wins and losses in your last four saved games with the chosen colour adjust the strength within each band. Without Stockfish the game falls back to its built-in player.

Before the first move, choose **Game → Clock** or type `clock 3+2` in The Vizier. The local clock starts after the first move. Type `clock off` to play untimed. Use **Move → Claim Draw** or type `claim draw` when a position occurs three times or the fifty-move threshold is reached. You can also announce the move that would qualify, for example `claim draw Ng8`. Fivefold repetition and seventy-five moves end play automatically.

Tap a piece and its destination, drag it, or use the arrow keys and Return. Promote with **Q**, **R**, **B** or **N**. Switch views at any time. **Board → Both Boards** shows the same position from both perspectives. Tap or drag on either board. They stack on narrow screens and sit side by side in landscape. The second board’s title bar lets you keep either board on its own. Desktop users can drag dialog titles and drag, resize or zoom The Vizier. A change of screen size docks the window again. Touch layouts keep the panes fixed. A single board at 512 × 342 uses its own compact bitmap layout.

| Board keys | Action |
| --- | --- |
| **2**, **3**, **V** | Flat board, 3D court, switch views |
| **F**, **B** | Flip the board, toggle 3D battles |
| **H**, **U**, **N** | Move record, undo a local move, new game |
| **/** | Type a move or command in The Vizier |
| **G**, **R** | Live Blitz lobby, resign confirmation |
| **Esc**, **Q** | Cancel, quit the native app |

Open **Edit → Preferences**, or use the crown menu on a small screen. Compact menus put files under the crown and notes and undo under **Move**. The small square shows whose turn it is. Switch the title, music, sound effects, clock ticks, motion, battles, commentary and spoken replies on or off independently. **Quiet mode** turns them all off. **Replay intro** gives the pawn another entrance.

## The Vizier

Press **/** and try `e4`, `g1f3`, `knight takes c6`, `castle queenside` or `a8=N`. Type `flip board`, `both boards`, `play The Vizier` or `two players` to use the same controls as the menus. **Tab** completes a command. **Up** and **Down** recall earlier entries. **History** shows past replies.

- **Hint** checks for mate first. Type `analyse` for a locally searched line. Hold or tap any move to inspect the position. **Esc** stops a search.
- **Move → Turning Point** checks the game for a decision to revisit. Try the alternative yourself or reveal the continuation. **Game → Practice → Retry** keeps missed lines with the saved game.
- **Game → Practice** offers five opening lessons and 368 daily positions, including 90 mates in two. Star games in the library and choose **Repertoire** to practise either side of their first eight moves. The board plays the replies.
- **Review** rewinds a copy of the game. Select a move or click the graph. The graph estimates material and placement from White's perspective. A proven mate in one takes priority over the static score.
- Try `f3`, `e5`, `g4` in a two-player game. Type `review` and choose **Why?** Hold **Qh4#** to see the threat, release to return, or tap to keep it. In the browser, hold **Alt+Space** to preview the first move. **Esc** backs out. Type `try 2.e4` to replace the last move on a copy.
- **Move → Play from Here** starts a local game from the displayed position. **Replay Finish** shows the last four half-moves on the court. Tap the board or press **Esc** to return. Press **Space** to pause, **Left/Right** to step through moves, **Up/Down** to step through frames, **F** to flip and **S** for quarter speed. Drag the timeline in graphics mode. **Board → Battle Gallery** lets you inspect all 30 encounters. The About window keeps a record of court appointments when commentary is on.

### Games and puzzles

Finished games go into **File → Game Library**. Save an unfinished game with **Save Game**. Star a favourite, add a note with **Edit → Note on Move**, or use PGN to take a game elsewhere. The library holds up to 40 games. PGN import reads the first standard game, with up to 512 half-moves per line and 2,048 moves across the tree. Notes on different moves and nested alternatives survive export. Open **Lines** at a branch point in Review. Play a different move and choose **Save line** to retain the variation alongside the original game.

In the browser, **Ask Vizier** on the result opens a debrief. Ask where the game changed or request a few options. The Vizier can offer a move, an earlier position, a line to try or a game control. Click to act.

After checkmate, **Share Finish** creates a link that opens one move before mate. The link contains a starting position and moves. Player names, notes and questions stay out of it. You can also save a printable game sheet or an animated GIF. The export runs on your device.

### Live Blitz

Choose **Network → FICS Account** or press **A**. You can play and watch as a guest, sign in to your existing account or [register with FICS](https://www.freechess.org/Register/index.html) and activate it by email. In a terminal, use `npm start -- --login` and enter your password at the masked prompt. Never paste it into The Vizier.

The account window shows Lightning, Blitz and Standard ratings and win, loss and draw counts. A dash means no rating was supplied. Leaving Live Blitz ends the connection. To switch accounts, finish your game, stop watching or cancel your search first.

Choose **2+1**, **3+0**, **3+2** or **5+0** and **Find opponent**, or type `seek 3 2` for three minutes plus two seconds per move. Searches start unrated. Members can tick **Rated game** to post or accept rated offers.

- **Open Games** lists offers. Choose **Accept** for an instant offer or **Request** when the other player must confirm. **Watch** lists public games with both players, ratings, time control and rated status. Tap either player during a game or open **Game Information** for details. The library and PGN exports keep numeric ratings supplied for the game.
- **Invite a Friend** creates a challenge link tied to your current FICS handle. Keep the session open. **Rematch** requests the same opponent with colours reversed. The client keeps the time control and rated status for eligible rematches. Rivalries, favourites and best-of-five scores are saved on this device. **Another 3+2** starts a fresh search.
- Queue one premove on the opponent's turn. **Esc** cancels a premove or search. FICS confirms every move. The **Network** menu handles draw offers and the return to local play.

**Open Games** has a graph by rating and time control. Use **F** for filters, **P** for players and **V** for the graph. **Network → Players** shows recent results and favourites. In **Watch**, choose the last watched game with **L**. Use **Left/Right** to rewind or step forward, and **Esc** or **Jump to Live** to catch up. Midgame records stay marked partial unless the moves from FICS reproduce the observed position.

Coaching and WebMCP pause during live play and observation. Both clients connect directly to FICS over the secure Timeseal WebSocket at `www.freechess.org:5001`. ChessDuel sets FICS board style 12 and enables seek notifications, which may carry over to other clients. An interrupted match can be reviewed locally. After signing in, use **FICS Account → Stored Games** to request resumption with a specific opponent. FICS must still have the game and confirm that play has resumed.

### Remember a FICS sign-in

Saving is optional. On a private device, choose it before signing in. ChessDuel waits for FICS to confirm the account. A saved sign-in opens the lobby or the requested view. It never posts an offer, resumes a match or retries a rejected password.

- **Terminal** — use `--remember` or press **Ctrl+R** at the sign-in prompt. ChessDuel uses macOS Keychain or Linux Secret Service via `secret-tool`. The keyring may ask for permission. If it is unavailable, you can still sign in for this session. Opening Live Blitz again uses the saved login. **Sign out** or `--forget` removes it. Use `--guest` to bypass it for one launch.
- **Browser** — choose **Sign in automatically** when available and allow the browser to save the login. The app remembers the handle. Your browser manages the password and decides when it may sign you in automatically. Otherwise use autofill or the ordinary form. Signing out or switching to local play disables automatic sign-in. Manage saved passwords in the browser.
- Credentials stay out of PGNs, cookies, game data and Vizier requests. After a lost connection, choose whether to reconnect. Registering a new account still uses FICS’s registration and email activation pages.

### Optional browser services

Ask a chess question in The Vizier. The browser sends the text, board and study context, up to 80 recent half-moves, commentary preference and a shallow alternative and, when available, a local Stockfish line to Eve on Vercel. **Esc** cancels a pending answer. The client checks each suggested line against the position before offering a preview. Moves, hints and review work offline.

**Preferences → Voice settings** offers **Mic** for one phrase and **Listen** for continuous input. Hold **Ctrl+Space** to talk after setup. Microphone access needs HTTPS or localhost.

Setup asks before downloading the [Parakeet TDT v3 ONNX model](https://huggingface.co/ysdede/parakeet-tdt-0.6b-v3-onnx) by ysdede (CC BY 4.0). Allow 670 MB for CPU or 1.26 GB for WebGPU, plus runtime memory. Mic audio stays on the device. Unrecognised commands can be sent as text questions. Spoken replies may use an online system voice.

## Install in Terminal

On macOS or Linux with Bun 1.5+ or Node.js 24+, open the crest menu at the top left and choose **Install in Terminal…**. Copy the command for that site. For the main site, run

```sh
curl -fsSL https://monochrome-chess.vercel.app/install.sh | sh
~/.local/bin/chessduel64
```

The [installer](https://monochrome-chess.vercel.app/install.sh) verifies the download and installs one file in `~/.local/bin`. Run it again to update. If this folder is on your PATH, just type `chessduel64`.

Choose **Play on the Web** from the crest menu or run `chessduel64 --web` to open the site you installed from. Over SSH or without a desktop, it displays the URL. Games and sign-ins stay on each device.

## System reset

Close other game tabs or sessions. Choose **System Reset…** from the top-left crest menu. In text mode, press **Tab** and use the arrow keys to reach the `*` menu. Cancel is selected first. In a terminal you can also run `chessduel64 --reset` and type `RESET` to confirm.

Reset clears the current board, saved games and notes, rivals, settings and automatic FICS sign-in for that client. The web version clears its downloaded voice model. The terminal removes its remembered login from the system keyring. Exported files, browser passwords and your FICS account stay intact.

## Run locally

Use Bun 1.5 for the TUI or Node.js 24 and later. The following commands build a native executable for the current machine. The executable carries its runtime, Stockfish worker and chess assets. The smaller portable JavaScript build runs under Bun or Node.

```sh
bun install --no-save
bun run tui --text --local
bun run build:bun
./bin/chessduel64 --no-intro
bun run test:bun
```

The Node alternative is `npm ci` followed by `npm start`. Apple Terminal, Linux shells, SSH and tmux get a character board with keyboard menus. White pieces use capitals, Black pieces use lowercase. For the original pixel artwork, run in Ghostty or Kitty outside tmux or screen with truecolour enabled and `NO_COLOR` unset. Use `--text` to force the character board.

**Tab** opens the menus. Use the arrows and Return to choose, **Esc** to back out. **/** opens The Vizier. Enter a move or command and press **Esc** to return to the board. **A** opens the account window, **W** lists games to watch or stops watching. Pick a row with the arrows, then press Return. **Q** quits from the board.

Build one portable executable with `npm run build:terminal`. Copy `bin/chessduel64.mjs` anywhere with Node 24 or later. The file contains the game, its terminal dependencies and their licence notices. Local chess needs no browser, web server, keyring or network.

```sh
node chessduel64.mjs --remember
node chessduel64.mjs --watch
node chessduel64.mjs --guest --watch
node chessduel64.mjs --forget
./bin/chessduel64 --film match.pgn > finish.gif
./bin/chessduel64 --sheet match.pgn > finish.html
```

For optional online questions, pass `--eve https://monochrome-chess.vercel.app` or a trusted server for that session. The terminal sends the same chess context as the browser. Local moves, hints, puzzles and review work without Eve. For browser development, use `npm run dev`.

```sh
npm start -- --2d --quiet --no-intro --no-motion --no-commentary
npm start -- --fics --control 3+2
npm start -- --import match.pgn --desk --export reviewed.pgn
npm start -- --help
```

The terminal's `--quiet` mutes audio. Flags update saved preferences. Use `--music`, `--sound`, `--ticks`, `--intro`, `--motion` and `--commentary` to restore individual features. Native audio uses an installed player such as `afplay` or `aplay`. Speech uses `say` or eSpeak.

Terminal data lives in `$XDG_DATA_HOME/chessduel64`, defaulting to `~/.local/share/chessduel64`. In **Open PGN**, type a path. In **Note on Move**, type the note. Leave either blank to read the clipboard if available. Choose a new filename for `--export`. The browser stores preferences in cookies, games locally and the active position in the current tab.

## Development

[Stockfish.js 19 Lite, single-thread build](https://github.com/nmrugg/stockfish.js/tree/v19.0.2) is distributed under GPLv3. The build uses the unmodified JavaScript and WASM pair from `stockfish@19.0.2`. In the browser they load on demand in a separate worker. Run `node scripts/check-engine.mjs` after a production build to check WebMCP, local analysis and practice with a simulated Eve answer. `node scripts/compose-puzzles.ts` rebuilds the generated positions from seeded legal games.

Both clients use chessops and the same move controller. Graphics terminals use Kitty images. Other terminals render the position directly into text cells. A browser worker sends the same image through Ghostty WASM and wterm. Open [the animation study](https://monochrome-chess.vercel.app/study.html#Knight/859/0) or local `/study.html` to isolate a piece, scrub a capture or share a frame.

Vite mounts Eve at `/eve/v1/chess/ask`. For local chat, set `AI_GATEWAY_API_KEY` on the development server before starting Vite. Gateway and workflow usage can incur charges. Eve checks legal moves and variations with `study_position` and inspects earlier positions and tactical events with `review_game`. Supporting browsers expose `chess_position`, `chess_move`, `chess_view`, `chess_study` and `chess_ask` through WebMCP. A move requires the current FEN.

- Use `npm test` for the fast offline checks and `npm run check` for TypeScript. Run `npm run build` before browser checks. The browser and Bun checks run separately.
- Install Chromium with `npx playwright-core install chromium` or set `CHROMIUM` to its executable. Run `npm run shots` for rendering checks and screenshots in `shots/`. Run `node blitz-browser.ts` against the build for a simulated FICS session. Run `node fold-browser.ts` to check the mobile viewport and touch controls across folds and rotations.

[Voice and identity](CONTENT.md) · [Design](DESIGN.md) · [Architecture](ARCHITECTURE.md) · [GPL-3.0-or-later](LICENSE)
