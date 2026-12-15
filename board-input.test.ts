import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSquare as sq } from 'chessops/util'
import { createTestApp } from 'tui'
import { options } from './app.ts'
import { FicsGame } from './fics-game.ts'
import { flatCorners } from './flat.ts'
import { center, flatCenter, W } from './projection.ts'
import { Scene, projectedCorners } from './scene.ts'

function fics() {
  const game = new FicsGame()
  game.pos = Chess.fromSetup(parseFen('1r5k/P7/8/5p2/8/8/4P3/7K b - - 0 1').unwrap()).unwrap()
  game.phase = 'playing'
  game.side = 'white'
  return game
}

test('real and conditional pawn captures show four corners before a premove is queued', () => {
  for (const flat of [true, false]) for (const [from, target] of [['a7', 'b8'], ['e2', 'd3']] as const) {
    const game = fics()
    game.flat = flat
    const renderer = new Scene()
    const before = renderer.paint(game).bits.slice()
    game.choose(sq(from))
    assert.ok(game.destinations(sq(from)).includes(sq(target)))
    assert.equal(game.premove, undefined)
    const after = renderer.paint(game).bits
    const corners = (flat ? flatCorners : projectedCorners)(sq(target))
    const at = ({ x, y }: (typeof corners)[number]) => Math.round(y) * W + Math.round(x)
    assert.ok(corners.every((point) => after[at(point)] === 0), [flat, from, target].join())
    assert.ok(corners.every((point) =>
      [-2, -1, 0, 1, 2].some((dx) => [-2, -1, 0, 1, 2].some((dy) => {
        const i = at(point) + dx + dy * W
        return before[i] !== after[i]
      }))))
  }
})

test('drag previews change the rendered frame without moving the board; dropping a capture opens promotion', () => {
  for (const flat of [true, false]) {
    const game = fics()
    game.flat = flat
    const opts = options(game)
    const app = createTestApp({ ...opts, columns: 80, rows: 27, graphics: true, cellSize: { width: 8, height: 16 } })
    const p = flat ? flatCenter : center
    const { x, y } = p(sq('a7'))
    const end = p(sq('b8'))
    opts.pointer(Math.round(x), Math.round(y), 'press')
    app.settle()
    assert.equal(game.selected, sq('a7'))
    app.graphics()
    opts.pointer(Math.round((x + end.x) / 2), Math.round((y + end.y) / 2), 'move')
    app.settle()
    assert.match(app.graphics(), /a=t,f=32/)
    assert.equal(game.pos.board.get(sq('a7'))?.role, 'pawn')
    assert.equal(game.premove, undefined)
    opts.pointer(Math.round(end.x), Math.round(end.y), 'release')
    assert.deepEqual(game.promotion, { from: sq('a7'), to: sq('b8') })
    app.press('n')
    assert.deepEqual(game.premove, { from: sq('a7'), to: sq('b8'), promotion: 'knight' })
  }
})

test('cancelling a lifted piece leaves the position untouched', () => {
  const game = fics()
  game.flat = true
  const { pointer } = options(game)
  const a = flatCenter(sq('e2'))
  const b = flatCenter(sq('d3'))
  pointer(a.x, a.y, 'press')
  pointer(b.x, b.y, 'move')
  pointer(-1, -1, 'release')
  assert.equal(game.premove, undefined)
  assert.equal(game.pos.board.get(sq('e2'))?.role, 'pawn')
})
