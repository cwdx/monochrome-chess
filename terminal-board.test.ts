import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSquare as sq } from 'chessops/util'
import { createTestApp } from 'tui'
import { Game } from './game.ts'
import { drawTerminalBoard } from './terminal-board.ts'

test('every square is visible and selectable on narrow, stacked and side-by-side boards', () => {
  for (const [columns, rows, count] of [
    [28, 12, 1],
    [37, 12, 2],
    [40, 22, 2],
    [80, 21, 2],
  ]) {
    const game = new Game()
    game.flip = rows === 22
    let hit!: ReturnType<typeof drawTerminalBoard>
    const app = createTestApp({
      columns,
      rows,
      graphics: false,
      view(f) {
        hit = drawTerminalBoard(f, f.rect, game, { both: true })
      },
    })
    const seen = Array(64).fill(0)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < columns; x++) {
        const square = hit(x, y),
          cell = app.cell(x, y)
        if (square === undefined || cell.text === ' ') continue
        seen[square]++
        if (square === sq('e1')) assert.equal(cell.text, 'K')
        if (square === sq('b8')) assert.equal(cell.text, 'n')
      }
    assert.deepEqual(seen, Array(64).fill(count))
  }
})
