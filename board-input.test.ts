import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSquare as sq } from 'chessops/util'
import { createTestApp } from 'tui'
import { options } from './app.ts'
import { FicsGame } from './fics-game.ts'
import { Game } from './game.ts'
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

test('drag release settles on the first painted frame, even without an intermediate move event', t => {
  const paint = t.mock.method(Scene.prototype, 'paint')
  for (const flat of [true, false]) for (const moved of [true, false]) {
    const game = new Game()
    game.mode = '2P'
    game.flat = flat
    const opts = options(game)
    const app = createTestApp({ ...opts, columns: 80, rows: 27, graphics: true, cellSize: {width:8,height:16} })
    const p = flat ? flatCenter : center
    const start = p(sq('e2')), end = p(sq('e4'))
    opts.pointer(Math.round(start.x), Math.round(start.y), 'press')
    if (moved) {
      opts.pointer(Math.round(end.x), Math.round(end.y), 'move')
      app.settle()
    }
    opts.pointer(Math.round(end.x), Math.round(end.y), 'release')
    app.settle()
    assert.equal(game.history.at(-1)?.san, 'e4')
    const [shown, , motion, , drag] = paint.mock.calls.at(-1)!.arguments
    assert.equal(shown.pos.board.get(sq('e4'))?.role, 'pawn')
    assert.equal(motion, undefined)
    assert.equal(drag, undefined)
    app.graphics()
    app.advance(80)
    assert.equal(app.graphics(), '')
  }
})

test('FICS drop previews stay put until acknowledgement and roll back on rejection', t => {
  const paint = t.mock.method(Scene.prototype, 'paint')
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  game.receive('<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 42 GuestABCD Rival 1 300 0 39 39 299 298 1 none (0:00) none 0 0')
  const opts = options(game)
  const app = createTestApp({ ...opts, columns:80, rows:27,graphics:true,cellSize:{width:8,height:16} })
  const drop = () => {
    const from = center(sq('e2')), to = center(sq('e4'))
    opts.pointer(Math.round(from.x),Math.round(from.y),'press')
    opts.pointer(Math.round(to.x),Math.round(to.y),'release')
    app.settle()
    assert.equal(game.history.length,0)
    assert.equal(game.pos.board.get(sq('e2'))?.role,'pawn')
    assert.equal(paint.mock.calls.at(-1)!.arguments[0].pos.board.get(sq('e4'))?.role,'pawn')
  }
  drop()
  game.receive('Illegal move (e2e4)')
  opts.sync(undefined)
  app.settle()
  assert.equal(paint.mock.calls.at(-1)!.arguments[0],game)
  drop()
  game.receive('<12> rnbqkbnr pppppppp -------- -------- ----P--- -------- PPPP-PPP RNBQKBNR B 4 1 1 1 1 0 42 GuestABCD Rival -1 300 0 39 39 298 298 1 P/e2-e4 (0:01) e4 0 0')
  opts.sync(undefined)
  app.settle()
  assert.equal(game.history.at(-1)?.san,'e4')
  assert.equal(paint.mock.calls.at(-1)!.arguments[2],undefined)
})
