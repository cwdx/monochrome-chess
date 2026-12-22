import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { makeSquare } from 'chessops/util'

export function readPosition(fen: string) {
  const parsed = parseFen(fen).chain((setup) => Chess.fromSetup(setup))
  if (parsed.isOk && parsed.value.board.occupied.size() <= 32) return parsed.value
}

export function positionFacts(pos: Chess) {
  const outcome = pos.outcome()
  return {
    fen: makeFen(pos.toSetup()),
    turn: pos.turn,
    check: pos.isCheck(),
    checkers: [...pos.ctx().checkers].map(makeSquare),
    mate: pos.isCheckmate(),
    stalemate: pos.isStalemate(),
    outcome: outcome && { winner: outcome.winner ?? null },
  }
}
