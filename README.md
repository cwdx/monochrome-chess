# ChessDuel 64

*A bit medieval.*

Proper chess on a one-bit Macintosh court, in the browser or your terminal. Play a friend, challenge The Vizier or join a live blitz game. Defend the king. He won't help.

[Play](https://monochrome-chess.vercel.app/) · [Flat board](https://monochrome-chess.vercel.app/?view=2d) · [3D court](https://monochrome-chess.vercel.app/?view=3d) · [Open The Vizier](https://monochrome-chess.vercel.app/?view=2d&desk=1)

<a href="https://monochrome-chess.vercel.app/?view=3d"><img src="docs/opening.png" width="49%" alt="The court and its two armies in perspective"></a>
<a href="https://monochrome-chess.vercel.app/?view=2d"><img src="docs/flat.png" width="49%" alt="Flat chessboard between two castle landscapes"></a>

## Sit down to play

The title counts down for two seconds, then the four-second show starts automatically. Tap the title to start early with sound, subject to your browser’s audio settings. Choose **Skip** or press **Esc** to go straight to the board. During the show, any tap or key skips it. The browser honours your reduced-motion setting on first launch. [Skip the intro](https://monochrome-chess.vercel.app/?intro=0) without changing your preferences.

Choose **Two Players**, **Play The Vizier** or **Live Blitz** under **Game**. Against The Vizier, pick White, Black or Random and choose Page, Squire or Knight. The computer plays locally.

Tap a piece and its destination, drag it, or use the arrow keys and Return. Promote with **Q**, **R**, **B** or **N**. Switch views at any time. **Board → Both Boards** shows the same position from both perspectives. Tap or drag on either board. They stack on narrow screens and sit side by side in landscape.

| Board keys | Action |
| --- | --- |
| **2**, **3**, **V** | Flat board, 3D court, switch views |
| **F**, **B** | Flip the board, toggle 3D battles |
| **H**, **U**, **N** | Move record, undo a local move, new game |
| **/** | Type a move or command in The Vizier |
| **G**, **R** | Live Blitz lobby, resign confirmation |
| **Esc**, **Q** | Cancel, quit the native app |

Open **Edit → Preferences**, or use the crown menu on a small screen. Switch the title, music, sound effects, clock ticks, motion, battles, commentary and spoken replies on or off independently. **Quiet mode** turns them all off. **Replay intro** gives the pawn another entrance.

## The Vizier

Press **/** and try `e4`, `g1f3`, `knight takes c6`, `castle queenside` or `a8=N`. Type `flip board`, `both boards`, `play The Vizier` or `two players` to use the same controls as the menus. **Tab** completes a command. **Up** and **Down** recall earlier entries. **History** shows past replies.

- **Hint** looks two half-moves ahead. **Study** offers a pocket opening book, a Sicilian lesson and a daily mate in one.
- **Review** rewinds a copy of the game. Select a move or click the graph. The graph estimates material and placement from White's perspective. A proven mate in one takes priority over the static score.
- Try `f3`, `e5`, `g4` in a two-player game. Type `review` and choose **Why?** Hold **Qh4#** to see the threat, release to return, or tap to keep it. In the browser, hold **Alt+Space** to preview the first move. **Esc** backs out. Type `try 2.e4` to replace the last move on a copy.
- **Move → Play from Here** starts a local game from the displayed position. **Replay Finish** shows the last four half-moves on the court. Tap or press **Esc** to return.

### Games and puzzles

Finished games go into **File → Game Library**. Save an unfinished game with **Save Game**. Star a favourite, add a note with **Edit → Note on Move**, or use PGN to take a game elsewhere. The library holds up to 40 games. PGN import reads the first standard game's main line, up to 512 half-moves.

In the browser, **Ask Vizier** on the result opens a debrief. Ask where the game changed or request a few options. The Vizier can offer a move, an earlier position, a line to try or a game control. Click to act.

After checkmate, **Share Finish** creates a link that opens one move before mate. The link contains a starting position and moves. Player names, notes and questions stay out of it.

### Live Blitz

Choose **Network → FICS Account** or press **A**. You can play and watch as a guest, sign in to your existing account or [register with FICS](https://www.freechess.org/Register/index.html) and activate it by email. On the terminal, use `npm start -- --login` and enter your password at the masked prompt. Never paste it into The Vizier.

The account window shows Lightning, Blitz and Standard ratings and win, loss and draw counts. A dash means no rating was supplied. Leaving Live Blitz signs you out. To switch accounts, finish your game, stop watching or cancel your search first.

Choose **2+1**, **3+0**, **3+2** or **5+0** and **Find opponent**, or type `seek 3 2` for three minutes plus two seconds per move. Searches start unrated. Members can tick **Rated game** to post or accept rated offers.

- **Open Games** lists offers. Choose **Accept** for an instant offer or **Request** when the other player must confirm. **Watch** lists public games with both players, ratings, time control and rated status. Tap either player during a game or open **Game Information** for details. The library and PGN exports keep numeric ratings supplied for the game.
- **Invite a Friend** creates a challenge link tied to your current FICS handle. Keep the session open. **Rematch** requests the same opponent with colours reversed. The client tracks a best-of-five score. **Another 3+2** starts a fresh search.
- Queue one premove on the opponent's turn. **Esc** cancels a premove or search. FICS confirms every move. The **Network** menu handles draw offers and the return to local play.

Coaching and WebMCP pause during live play and observation. Sign-in connects directly to FICS over the secure Timeseal WebSocket. ChessDuel never saves the password. The terminal uses TCP to `freechess.org:5000` for guests only. ChessDuel sets FICS board style 12 and enables seek notifications, which may carry over to other clients. After a connection loss, sign in again or choose guest play. An interrupted match can be reviewed locally.

### Optional browser services

Ask a chess question in The Vizier. The browser sends the text, board and study context, up to 80 recent half-moves, commentary preference and a shallow alternative to Eve on Vercel. **Esc** cancels a pending answer. The client checks each suggested line against the position before offering a preview. Moves, hints and review work offline.

**Preferences → Voice settings** offers **Mic** for one phrase and **Listen** for continuous input. Hold **Ctrl+Space** to talk after setup. Microphone access needs HTTPS or localhost.

Setup asks before downloading the [Parakeet TDT v3 ONNX model](https://huggingface.co/ysdede/parakeet-tdt-0.6b-v3-onnx) by ysdede (CC BY 4.0). Allow 670 MB for CPU or 1.26 GB for WebGPU, plus runtime memory. Mic audio stays on the device. Unrecognised commands can be sent as text questions. Spoken replies may use an online system voice.

## Run locally

Use Node.js 24 or later. Run `npm ci`, then `npm run dev` for the browser or `npm start` in Ghostty or Kitty. For full-resolution graphics, run outside tmux or screen with truecolour enabled and `NO_COLOR` unset.

```sh
npm start -- --2d --quiet --no-intro --no-motion --no-commentary
npm start -- --fics --control 3+2
npm start -- --import match.pgn --desk --export reviewed.pgn
npm start -- --help
```

The terminal's `--quiet` mutes audio. Flags update saved preferences. Use `--music`, `--sound`, `--ticks`, `--intro`, `--motion` and `--commentary` to restore individual features. Native audio uses an installed player such as `afplay` or `aplay`. Speech uses `say` or eSpeak.

Terminal data lives in `$XDG_DATA_HOME/chessduel64`, defaulting to `~/.local/share/chessduel64`. Terminal **Open PGN** and **Note on Move** read the clipboard. Choose a new filename for `--export`. The browser stores preferences in cookies, games locally and the active position in the current tab.

## Development

Both clients use chessops and the same one-bit renderer. The terminal displays Kitty graphics. A browser worker sends the same image through Ghostty WASM and wterm. Open [the animation study](https://monochrome-chess.vercel.app/study.html#Knight/859/0) or local `/study.html` to isolate a piece, scrub a capture or share a frame.

Vite mounts Eve at `/eve/v1/chess/ask`. For local chat, set `AI_GATEWAY_API_KEY` on the development server before starting Vite. Gateway and workflow usage can incur charges. Eve checks legal moves and variations with `study_position` and inspects earlier positions and tactical events with `review_game`. Supporting browsers expose `chess_position`, `chess_move`, `chess_view`, `chess_study` and `chess_ask` through WebMCP. A move requires the current FEN.

- Run `npm test`, `npm run check` and `npm run build` for tests, TypeScript and the production build.
- Install Chromium with `npx playwright-core install chromium` or set `CHROMIUM` to its executable. Run `npm run shots` for rendering checks and screenshots in `shots/`. Run `node blitz-browser.ts` against the build for a simulated FICS session. Run `node fold-browser.ts` to check the mobile viewport and touch controls across folds and rotations.
- With a site running, set `BASE_URL` to its URL and run `node scripts/check-eve.mjs` to test WebMCP and touch input with a stubbed answer.

[Voice and identity](CONTENT.md) · [Design](DESIGN.md) · [Architecture](ARCHITECTURE.md) · [GPL-3.0-or-later](LICENSE)
