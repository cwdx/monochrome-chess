import { defineTool } from 'eve/tools'
import { z } from 'zod'
import { parseFen, makeFen } from 'chessops/fen'
import { Chess } from 'chessops/chess'
import { makeSan, parseSan } from 'chessops/san'
import { computer, moves } from '../../game.ts'

export default defineTool({
  description: 'Inspect a FEN and optionally follow up to six SAN moves on a copy. Returns legal moves and a shallow two-ply suggestion.',
  inputSchema: z.object({ fen: z.string().max(120), line: z.array(z.string().max(10)).max(6) }),
  execute({ fen, line }) {
    const parsed = parseFen(fen).chain(setup => Chess.fromSetup(setup))
    if (parsed.isErr || parsed.value.board.occupied.size() > 32) return { error: 'Invalid position' }
    const pos = parsed.value
    for (const san of line) {
      const move = parseSan(pos, san)
      if (!move) return { error: 'Illegal move: ' + san }
      pos.play(move)
    }
    const choice = computer(pos, 2)
    return {
      fen: makeFen(pos.toSetup()), check: pos.isCheck(), outcome: pos.outcome(),
      suggestion: choice && makeSan(pos, choice), legal: moves(pos).map(m => makeSan(pos, m)),
    }
  },
})
