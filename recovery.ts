import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { makeUci, parseUci } from 'chessops/util'
import { Game, type ClockSnapshot } from './game.ts'

type Board = { fen: string; moves: string[] }
export type Recovery = {
  member?: boolean
  local: Board
  clock?: ClockSnapshot
  claim?: string
  live?: { board: Board; flip: boolean }
}

export function captureBoard(game: Game): Board {
  // Limit browser storage and replay work; keep the latest section of long games.
  const history = game.history.slice(-512)
  return { fen: makeFen((history[0]?.pos ?? game.pos).toSetup()), moves: history.map(({ move }) => makeUci(move)) }
}

export function restoreBoard(game: Game, value: unknown) {
  if (!value || typeof value !== 'object' || !('fen' in value) || !('moves' in value) ||
      typeof value.fen !== 'string' || value.fen.length > 128 || !Array.isArray(value.moves) || value.moves.length > 512) return false
  const setup = parseFen(value.fen)
  if (setup.isErr) return false
  const position = Chess.fromSetup(setup.value)
  if (position.isErr) return false
  const replay = new Game()
  replay.pos = position.value
  for (const uci of value.moves) {
    const move = typeof uci === 'string' && uci.length <= 5 ? parseUci(uci) : undefined
    if (!move || !('from' in move) || !replay.play(move, true)) return false
  }
  game.pos = replay.pos
  game.history = replay.history
  game.cursor = game.history.at(-1)?.move.to ?? game.cursor
  return true
}
