import assert from 'node:assert/strict'
import test from 'node:test'
import { parseUci } from 'chessops/util'
import { makeFen } from 'chessops/fen'
import { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'
import { captureBoard, restoreBoard } from './recovery.ts'

test('checkpoint restores position and undo history, never unconfirmed input', () => {
  const game = new Game()
  game.mode = '2P'
  for (const uci of ['e2e4', 'd7d5', 'e4d5']) {
    const move = parseUci(uci)!
    if ('from' in move) assert.ok(game.play(move))
  }
  game.premove = { from: 6, to: 21 }
  const saved = JSON.parse(JSON.stringify(captureBoard(game)))
  const restored = new FicsGame()
  assert.equal(restoreBoard(restored, saved), true)
  assert.equal(restored.history.at(-1)?.san, 'exd5')
  assert.equal(restored.premove, undefined)
  assert.equal(restored.canSelect(), false)
  const local = new Game()
  local.mode = '2P'
  assert.equal(restoreBoard(local, saved), true)
  local.undo()
  game.undo()
  assert.equal(makeFen(local.pos.toSetup()), makeFen(game.pos.toSetup()))
  assert.equal(restoreBoard(local, { ...saved, moves: ['a1a8'] }), false)
})
