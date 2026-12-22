import { defineTool } from 'eve/tools'
import { z } from 'zod'
import { parseFen, makeFen } from 'chessops/fen'
import { Chess } from 'chessops/chess'
import { makeSan, parseSan } from 'chessops/san'
import { makeSquare, kingCastlesTo } from 'chessops/util'
import { between } from 'chessops/attacks'
import { computer, moves } from '../../game.ts'

function castle(pos: Chess, side: 'a' | 'h') {
  const rook = pos.castles.rook[pos.turn][side]
  const king = pos.board.kingOf(pos.turn)
  if (rook === undefined || king === undefined) return { rights: false }
  const to = kingCastlesTo(pos.turn, side)
  const occupied = pos.board.occupied.without(king)
  const blocked = pos.castles.path[pos.turn][side].intersect(pos.board.occupied)
  const attacked = [...between(king, to).with(king).with(to)].filter((sq) =>
    pos.kingAttackers(sq, pos.turn === 'white' ? 'black' : 'white', occupied).nonEmpty()
  )
  return {
    rights: true,
    legal: pos.dests(king).has(rook),
    blocked: [...blocked].map(makeSquare),
    attacked: attacked.map(makeSquare),
  }
}

export default defineTool({
  description:
    'Inspect a FEN or test up to six consecutive moves on a copy. Returns canonical SAN, legal replies, checks, castling paths, en passant, the outcome and a shallow two-ply candidate. Use an empty line for the position as it stands.',
  inputSchema: z.object({ fen: z.string().max(120), line: z.array(z.string().max(10)).max(6) }),
  execute({ fen, line }) {
    const parsed = parseFen(fen).chain((setup) => Chess.fromSetup(setup))
    if (parsed.isErr || parsed.value.board.occupied.size() > 32) return { error: 'Invalid position' }
    const pos = parsed.value
    const played: string[] = []
    for (const san of line) {
      const move = parseSan(pos, san)
      if (!move || pos.isEnd()) return { error: 'Illegal move: ' + san }
      played.push(makeSan(pos, move))
      pos.play(move)
    }
    const choice = computer(pos, 2)
    const legal = pos.isEnd() ? [] : moves(pos)
    return {
      fen: makeFen(pos.toSetup()),
      played,
      turn: pos.turn,
      check: pos.isCheck(),
      checkers: [...pos.ctx().checkers].map(makeSquare),
      mate: pos.isCheckmate(),
      stalemate: pos.isStalemate(),
      outcome: pos.outcome(),
      castling: { short: castle(pos, 'h'), long: castle(pos, 'a') },
      enPassant: legal.filter((m) => m.to === pos.epSquare && pos.board.pawn.has(m.from)).map((m) => makeSan(pos, m)),
      suggestion: choice && makeSan(pos, choice),
      legal: legal.map((m) => makeSan(pos, m)),
    }
  },
})
