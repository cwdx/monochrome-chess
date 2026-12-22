import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSquare as sq } from 'chessops/util'
import { createTestApp } from 'tui'
import { FicsGame } from './fics-game.ts'
import { Game } from './game.ts'
import { drawTerminalBoard } from './terminal-board.ts'

function render(game: Game, width: number, height: number, options: Parameters<typeof drawTerminalBoard>[3] = {}) {
  let hit!: ReturnType<typeof drawTerminalBoard>
  const app = createTestApp({
    columns: width + 4,
    rows: height + 2,
    graphics: false,
    colors: 'none',
    view: (f) => {
      hit = drawTerminalBoard(f, { x: 2, y: 1, columns: width, rows: height }, game, options)
    },
  })
  return { app, hit, screen: app.screen().join('\n') }
}

test('plain terminal squares fit, keep their contrast and remain clickable on either board from either side', () => {
  for (const [w, h, views] of [
    [28, 12, 1],
    [37, 12, 2],
    [40, 13, 2],
    [40, 22, 2],
    [57, 12, 2],
    [80, 21, 2],
    [120, 35, 2],
  ]) {
    for (const flip of [false, true])
      for (const both of [false, true]) {
        const game = new Game()
        game.flip = flip
        game.flat = !both
        const { app, hit, screen } = render(game, w, h, { both })
        assert.equal(app.graphics(), '')
        assert.doesNotMatch(screen, /[^ -~\n]/)
        const seen = Array(64).fill(0)
        for (let y = 0; y < h + 2; y++)
          for (let x = 0; x < w + 4; x++) {
            const cell = app.cell(x, y)
            const square = hit(x, y)
            if (x < 2 || x >= w + 2 || y === 0 || y > h) {
              assert.equal(square, undefined)
              assert.equal(cell.text, ' ')
            }
            if (square === undefined) continue
            assert.equal(cell.inverse, ((square % 8) + (square >> 3)) % 2 === 1)
            if (cell.text === ' ') continue
            if (square === sq('e1')) assert.equal(cell.text, 'K')
            if (square === sq('b8')) assert.equal(cell.text, 'n')
            seen[square]++
          }
        assert.deepEqual(seen, Array(64).fill(both ? views : 1))
      }
  }
})

test('cursor, selection, captures, last move and check stay distinct on an ASCII board', () => {
  const game = new Game()
  game.mode = '2P'
  for (const square of ['e2', 'e4', 'd7', 'd5']) game.choose(sq(square)!)
  assert.match(render(game, 40, 13).screen, /\(p\)/)
  assert.doesNotMatch(render(game, 40, 13, { markers: false }).screen, /\(p\)/)
  game.choose(sq('e4'))
  game.cursor = sq('e5')
  const { screen } = render(game, 40, 13, { cursor: true })
  assert.match(screen, /\[P\]/)
  assert.match(screen, />\*</)
  assert.match(screen, /xpx/)
  game.choose(sq('d5'))
  game.choose(sq('d8'))
  game.choose(sq('d5'))
  game.choose(sq('f1'))
  game.choose(sq('b5'))
  const scored = render(game, 80, 21).screen
  assert.match(scored, /!k!/)
  assert.match(scored, /Black in check/)
  assert.match(scored, /2\. exd5 +Qxd5/)
  assert.match(scored, /3\. Bb5\+/)
  assert.doesNotMatch(render(game, 80, 21, { record: false }).screen, /Move record/)
})

const position =
  '<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 42 Scout Earl 0 3 2 39 39 178 8 1 none (0:00) none 0 0'

test('watching shows both clocks and ratings, playing shows the queued premove before submission', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  game.ready()
  game.listGames()
  game.receiveBatch(['42 1820P Scout 2150 Earl [ br 3 2] 02:58 - 00:08 (39-39) W: 1', '1 game displayed'])
  assert.ok(game.watch(game.games![0]))
  game.receive(position)
  const { screen } = render(game, 40, 13, { both: true })
  assert.match(screen, /Earl +2150 +0:08.0/)
  assert.match(screen, /Scout +1820P +2:58/)
  assert.match(screen, /Watching #42 +3\+2 +Rated/)
  game.stopWatching()
  game.guest = 'Earl'
  game.receive(position.replace('Earl 0', 'Earl -1'))
  game.choose(sq('d7'))
  game.choose(sq('d5'))
  const live = render(game, 28, 12).screen
  assert.match(live, /Queued d7d5/)
  assert.match(live, /\{p\}/)
  assert.match(live, /\{\.\}/)
  assert.equal(game.awaitingMove, false)
})
