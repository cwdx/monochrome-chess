import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSquare as sq } from 'chessops/util'
import type { SquareName } from 'chessops/types'
import { createTestApp } from 'tui'
import { sequence, sample } from './animation.ts'
import { options } from './app.ts'
import { Game } from './game.ts'
import { Scene } from './scene.ts'
import { flatCenter, flatHit, orient } from './projection.ts'

function session(fen?: string) {
  const game = new Game()
  game.mode = '2P'
  if (fen) game.pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
  const opts = options(game, () => new Date(1993, 3, 17, 21, 28))
  const app = createTestApp({ ...opts, columns: 80, rows: 27, graphics: true, cellSize: { width: 8, height: 16 } })
  function tap(x: number, y: number) {
    opts.pointer(x, y, 'press')
    opts.pointer(x, y, 'release')
    app.settle()
  }
  function drag(from: SquareName, to: SquareName) {
    const start = flatCenter(orient(sq(from), game.flip))
    const end = flatCenter(orient(sq(to), game.flip))
    opts.pointer(start.x, start.y, 'press')
    opts.pointer(end.x, end.y, 'release')
    app.settle()
  }
  return { game, app, tap, drag }
}

test('flat board picks entire cells and ignores all four margins', () => {
  for (let square = 0; square < 64; square++) {
    const { x, y } = flatCenter(square)
    for (const dx of [-24, 0, 23]) for (const dy of [-24, 0, 23]) assert.equal(flatHit(x + dx, y + dy), square)
  }
  const a8 = flatCenter(sq('a8'))
  const h1 = flatCenter(sq('h1'))
  assert.equal(flatHit(a8.x - 25, a8.y), undefined)
  assert.equal(flatHit(a8.x, a8.y - 25), undefined)
  assert.equal(flatHit(h1.x + 24, h1.y), undefined)
  assert.equal(flatHit(h1.x, h1.y + 24), undefined)
})

test('switching views mid-move keeps the position and immediately accepts the next turn', () => {
  const { game, app, tap, drag } = session()
  assert.equal(game.flat, false)
  tap(222, 10) // Board
  tap(233, 30) // 2D Board
  assert.equal(game.flat, true)
  app.press('f')
  drag('e2', 'e4')
  app.press('3')
  assert.equal(game.flat, false)
  assert.equal(game.flip, true)
  game.cursor = sq('d7')
  for (const key of ['enter', 'up', 'up', 'enter']) app.press(key)
  app.press('v')
  assert.equal(game.flat, true)
  drag('e4', 'd5')
  assert.deepEqual(
    game.history.map((h) => h.san),
    ['e4', 'd5', 'exd5'],
  )
  assert.equal(game.depth, 2)
})

test('2D slides handle en passant and both castling pieces without starting combat', () => {
  const { game, app, drag } = session('4k3/8/8/3pP3/8/8/8/4K2R w K d6 0 2')
  app.press('2')
  assert.equal(game.flat, true)
  drag('e5', 'd6')
  const entry = game.history[0]
  const slide = sequence(entry, true, true)
  assert.equal(slide.victim, sq('d5'))
  assert.equal(slide.duel, false)
  assert.ok(slide.travel < sequence(entry, true).travel)
  assert.equal(sample(slide, slide.travel / 2).progress, 0.5)
  assert.equal(sample(slide, slide.travel).phase, 'done')
  assert.equal(game.pos.board.get(sq('d5')), undefined)
  app.press('u')
  drag('e1', 'g1')
  const castle = sequence(game.history[0], true, true)
  assert.equal(castle.actor.to, sq('g1'))
  assert.equal(castle.rook?.to, sq('f1'))
})

test('a 2D promotion slides the pawn and reveals the chosen piece on arrival', () => {
  const { game, app, drag } = session('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
  app.press('2')
  const scene = new Scene()
  const start = scene.paint(game).bits.slice()
  drag('a7', 'a8')
  assert.ok(game.promotion)
  app.press('r')
  assert.equal(game.pos.board.get(sq('a8'))?.role, 'rook')
  const slide = sequence(game.history[0], game.battle, game.flat)
  const at = (t: number) => scene.paint(game, false, slide, t).bits.slice()
  assert.deepEqual(at(0), start)
  const mid = at(slide.travel / 2)
  const end = at(slide.duration)
  assert.ok(mid.some((v, i) => v !== start[i]))
  assert.ok(mid.some((v, i) => v !== end[i]))
  assert.deepEqual(end, scene.paint(game).bits)
  assert.deepEqual(at(slide.travel / 2), mid)
  assert.ok(mid.every((v) => v === 0 || v === 1))
  app.press('u')
  assert.deepEqual(scene.paint(game).bits, start)
})

test('the board shortcuts leave the selected playing level and battle preference alone', () => {
  const { game, app, tap } = session()
  tap(130, 10) // Game
  tap(145, 70) // Play The Vizier
  tap(420, 245) // Knight
  app.press('enter')
  assert.equal(game.depth, 3)
  app.press('b')
  app.press('2')
  app.press('3')
  assert.equal(game.battle, false)
  assert.equal(game.depth, 3)
  app.press('s')
  assert.equal(game.depth, 2)
})
