import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSquare as sq } from 'chessops/util'
import { createTestApp } from 'tui'
import { options } from './app.ts'
import { FicsGame } from './fics-game.ts'
import { Desk } from './companion/desk.ts'
import { Table } from './table.ts'
import { Game } from './game.ts'
import { center, hit } from './projection.ts'
import { Scene } from './scene.ts'

function terminal(g: Game) {
  const table = new Table()
  const desk = new Desk({ game: () => g, table, draw() {}, sync() {}, mode() {}, post() {}, command() {} })
  const opts = options({ desk, table, onChanges: () => desk.changed() })
  const app = createTestApp({ ...opts, columns: 80, rows: 27, graphics: true, cellSize: { width: 8, height: 16 } })
  function tap(x: number, y: number) {
    opts.pointer(x, y, 'press')
    opts.pointer(x, y, 'release')
    app.settle()
  }
  return { app, tap, opts }
}

test('a press and release on the e2 sprite over e3 selects only, then e4 works', () => {
  const g = new Game()
  const { tap, app, opts } = terminal(g)
  assert.match(app.graphics(), /a=t,f=32,s=640,v=432/)
  opts.pointer(364, 305, 'press')
  opts.pointer(914, 143, 'release')
  assert.equal(g.history.length, 0)
  g.clearInput()
  assert.equal(hit(364, 305), sq('e3'))
  tap(364, 305)
  assert.equal(g.selected, sq('e2'))
  assert.equal(g.history.length, 0)
  tap(352, 258)
  assert.equal(g.history[0].san, 'e4')
  app.advance(500)
  assert.equal(g.history.length, 1)
  app.advance(300)
  assert.equal(g.history.length, 2)
  app.press('u')
  app.advance(2000)
  assert.equal(g.history.length, 0)
})

test('FICS drop previews stay put until acknowledgement and roll back on rejection', (t) => {
  const paint = t.mock.method(Scene.prototype, 'paint')
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  game.receive(
    '<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 42 GuestABCD Rival 1 300 0 39 39 299 298 1 none (0:00) none 0 0'
  )
  const { opts, app } = terminal(game)
  const drop = () => {
    const from = center(sq('e2')),
      to = center(sq('e4'))
    opts.pointer(Math.round(from.x), Math.round(from.y), 'press')
    opts.pointer(Math.round(to.x), Math.round(to.y), 'release')
    app.settle()
    assert.equal(game.history.length, 0)
    assert.equal(game.pos.board.get(sq('e2'))?.role, 'pawn')
    assert.equal(paint.mock.calls.at(-1)!.arguments[0].pos.board.get(sq('e4'))?.role, 'pawn')
  }
  drop()
  game.receive('Illegal move (e2e4)')
  opts.sync(undefined)
  app.settle()
  assert.equal(paint.mock.calls.at(-1)!.arguments[0], game)
  drop()
  game.receive(
    '<12> rnbqkbnr pppppppp -------- -------- ----P--- -------- PPPP-PPP RNBQKBNR B 4 1 1 1 1 0 42 GuestABCD Rival -1 300 0 39 39 298 298 1 P/e2-e4 (0:01) e4 0 0'
  )
  opts.sync(undefined)
  app.settle()
  assert.equal(game.history.at(-1)?.san, 'e4')
  assert.equal(paint.mock.calls.at(-1)!.arguments[2], undefined)
})
