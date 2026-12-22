import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSquare as sq, parseUci } from 'chessops/util'
import { type NormalMove, type SquareName } from 'chessops/types'
import { Game, computer } from './game.ts'
import { captureBoard, restoreBoard } from './recovery.ts'

function click(game: Game, ...squares: SquareName[]) {
  for (const square of squares) game.choose(sq(square))
}

test('both castling gestures survive recovery, invalid input cannot overwrite a game', () => {
  const game = new Game()
  assert.ok(restoreBoard(game, { fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', moves: [] }))
  click(game, 'e1', 'g1', 'e8', 'a8')
  const copy = new Game()
  assert.ok(restoreBoard(copy, captureBoard(game)))
  assert.ok(!restoreBoard(copy, { ...captureBoard(game), moves: ['e1e4'] }))
  assert.deepEqual(
    copy.history.map(({ san }) => san),
    ['O-O', 'O-O-O']
  )
})

test('promotion waits for a choice and undo restores en passant', () => {
  const game = new Game()
  game.mode = '2P'
  click(game, 'e2', 'e4', 'a7', 'a6', 'e4', 'e5', 'd7', 'd5', 'e5', 'd6')
  assert.equal(game.pos.board.get(sq('d5')), undefined)
  game.undo()
  assert.ok(game.destinations(sq('e5')).includes(sq('d6')))
  assert.ok(restoreBoard(game, { fen: '7k/P7/8/8/8/8/8/4K3 w - - 0 1', moves: [] }))
  click(game, 'a7', 'a8')
  assert.equal(game.history.length, 0)
  game.promote('knight')
  assert.equal(game.pos.board.getRole(sq('a8')), 'knight')
})

test('the offline player finds checkmate, undo takes back the whole turn', () => {
  const game = new Game()
  click(game, 'f2', 'f3', 'e7', 'e5', 'g2', 'g4')
  assert.ok(game.play(computer(game.pos, 1)!))
  assert.equal(game.result()?.detail, 'Checkmate')
  assert.equal(game.canSelect(), false)
  game.undo()
  assert.equal(game.history.length, 2)
})

test('an announced draw survives reload without playing the intended move', () => {
  const game = new Game()
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
  for (const uci of [...cycle, ...cycle.slice(0, 3)]) assert.ok(game.play(parseUci(uci) as NormalMove))
  assert.equal(game.claimDraw(), false)
  assert.ok(game.claimDraw(parseUci('f6g8') as NormalMove))
  const copy = new Game()
  assert.ok(restoreBoard(copy, captureBoard(game)))
  copy.restoreClaim('f6e4')
  assert.equal(copy.result(), undefined)
  copy.restoreClaim(game.claim)
  assert.equal(copy.result()?.detail, 'Threefold repetition')
  assert.equal(copy.history.length, 7)
})

test('the running clock charges time across a reload and refuses moves after flag fall', (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.method(Date, 'now', () => now)
  const game = new Game()
  game.setClock('3+2')
  click(game, 'e2', 'e4')
  assert.equal(game.clocks()?.white, '3:02')
  const saved = game.saveClock()
  now += 171000
  game.restoreClock(saved)
  assert.equal(game.clocks()?.black, '0:09.0')
  now += 9000
  assert.equal(game.result()?.title, 'White wins')
  assert.equal(game.play({ from: sq('e7'), to: sq('e5') }), false)
})
