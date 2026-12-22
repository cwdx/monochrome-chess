import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSquare as sq } from 'chessops/util'
import type { SquareName } from 'chessops/types'
import { Game, computer, moves, promotions, targets } from './game.ts'

function local(fen?: string) {
  const game = new Game()
  game.mode = '2P'
  if (fen) game.pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
  return game
}

function click(game: Game, ...squares: SquareName[]) {
  for (const square of squares) game.choose(sq(square))
}

test('legal starts, illegal targets and reselecting or deselecting a piece', () => {
  const game = local()
  assert.equal(moves(game.pos).length, 20)
  click(game, 'e2', 'e5')
  assert.equal(game.selected, sq('e2'))
  assert.equal(game.history.length, 0)
  click(game, 'd2', 'd2')
  assert.equal(game.selected, undefined)
  click(game, 'e2', 'e4')
  assert.equal(game.history[0].san, 'e4')
  assert.equal(game.pos.turn, 'black')
})

test('castling by king endpoint or by rook keeps the normalized move and pre-move board', () => {
  const game = local('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
  const legal = targets(game.pos, sq('e1'))
  for (const square of ['a1', 'c1', 'g1', 'h1'] as const) assert.ok(legal.includes(sq(square)))
  click(game, 'e1', 'g1')
  assert.deepEqual(game.history[0].move, { from: sq('e1'), to: sq('h1') })
  assert.equal(game.history[0].pos.board.getRole(sq('e1')), 'king')
  assert.equal(game.pos.board.getRole(sq('g1')), 'king')
  assert.equal(game.pos.board.getRole(sq('f1')), 'rook')
  click(game, 'e8', 'a8')
  assert.deepEqual(
    game.history.map((h) => h.san),
    ['O-O', 'O-O-O'],
  )
  assert.equal(game.pos.board.getRole(sq('c8')), 'king')
  assert.equal(game.pos.board.getRole(sq('d8')), 'rook')
})

test('selecting another piece does not castle, and castling through check is illegal', () => {
  const game = local('1k3r2/8/8/8/8/8/P7/R3K2R w KQ - 0 1')
  click(game, 'e1', 'g1')
  assert.equal(game.history.length, 0)
  assert.ok(!targets(game.pos, sq('e1')).includes(sq('g1')))
  click(game, 'a2')
  assert.equal(game.selected, sq('a2'))
  click(game, 'e1', 'e1')
  assert.equal(game.selected, undefined)
  click(game, 'e1')
  assert.equal(game.selected, sq('e1'))
  click(game, 'a1')
  assert.equal(game.history[0].san, 'O-O-O')
})

test('en passant removes the adjacent pawn and undo restores the right to capture', () => {
  const game = local()
  click(game, 'e2', 'e4', 'a7', 'a6', 'e4', 'e5', 'd7', 'd5', 'e5', 'd6')
  assert.equal(game.history.at(-1)?.san, 'exd6')
  assert.equal(game.pos.board.get(sq('d5')), undefined)
  assert.equal(game.pos.board.getColor(sq('d6')), 'white')
  game.undo()
  assert.equal(game.pos.board.getColor(sq('d5')), 'black')
  assert.ok(targets(game.pos, sq('e5')).includes(sq('d6')))
})

test('promotion waits for a role, including underpromotion', () => {
  const game = local('7k/P7/8/8/8/8/8/4K3 w - - 0 1')
  assert.deepEqual(
    moves(game.pos)
      .filter((m) => m.from === sq('a7'))
      .map((m) => m.promotion),
    promotions,
  )
  click(game, 'a7', 'a8')
  assert.equal(game.history.length, 0)
  assert.ok(game.promotion)
  assert.ok(game.play({ ...game.promotion, promotion: 'knight' }))
  assert.equal(game.pos.board.getRole(sq('a8')), 'knight')
  assert.equal(game.promotion, undefined)
  assert.equal(game.status(), 'DRAW')
})

test('threefold repetition can be claimed, undo reopens it', () => {
  const game = local()
  for (let i = 0; i < 2; i++) click(game, 'g1', 'f3', 'g8', 'f6', 'f3', 'g1', 'f6', 'g8')
  assert.equal(game.status(), undefined)
  assert.equal(game.claimDraw(), true)
  assert.equal(game.result()?.detail, 'Threefold repetition')
  assert.equal(game.play({ from: sq('e2'), to: sq('e4') }), false)
  game.undo()
  assert.equal(game.status(), undefined)
  assert.equal(game.repetition(), 2)
})

test('CPU responds legally and deterministically without mutating the position, undo restores both turns', () => {
  const game = new Game()
  const start = makeFen(game.pos.toSetup())
  click(game, 'e2', 'e4')
  const before = makeFen(game.pos.toSetup())
  const reply = computer(game.pos, 2)
  assert.ok(reply && game.pos.isLegal(reply))
  assert.deepEqual(computer(game.pos, 2), reply)
  assert.equal(makeFen(game.pos.toSetup()), before)
  game.play(reply)
  game.undo()
  assert.equal(game.history.length, 0)
  assert.equal(makeFen(game.pos.toSetup()), start)
})

test('CPU finds mate in one and the finished game cannot continue', () => {
  const game = local()
  click(game, 'f2', 'f3', 'e7', 'e5', 'g2', 'g4')
  game.play(computer(game.pos, 1)!)
  assert.equal(game.history.at(-1)?.san, 'Qh4#')
  assert.equal(game.status(), 'BLACK WINS')
  assert.equal(computer(game.pos, 1), undefined)
})
