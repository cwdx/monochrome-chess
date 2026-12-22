import { defineTool } from 'eve/tools'
import { z } from 'zod'
import { between } from 'chessops/attacks'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { makeSan, makeSanAndPlay, parseSan } from 'chessops/san'
import type { Role } from 'chessops/types'
import { makeSquare, opposite } from 'chessops/util'
import { Game, moves } from '../../game.ts'

const inputSchema = z.strictObject({
  startFen: z.string().min(1).max(120),
  record: z.array(z.string().min(2).max(12)).max(80),
  index: z.number().int().min(-1).max(80),
})

// Piece counts in conventional pawn units. No positional or search score.
const points: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 }
function material(pos: Chess) {
  const count = { white: 0, black: 0 }
  for (const [, piece] of pos.board) count[piece.color] += points[piece.role]
  return count
}

function facts(pos: Chess) {
  const outcome = pos.outcome()
  return {
    fen: makeFen(pos.toSetup()),
    turn: pos.turn,
    check: pos.isCheck(),
    mate: pos.isCheckmate(),
    stalemate: pos.isStalemate(),
    outcome: outcome && { winner: outcome.winner ?? null },
    material: material(pos),
  }
}

// Inspect the checking pieces after a mating move, including discovered check.
function matingChecks(pos: Chess) {
  const { king, checkers } = pos.ctx()
  if (king === undefined) return []
  return [...checkers].map((sq) => ({
    from: makeSquare(sq),
    king: makeSquare(king),
    between: [...between(sq, king)].map(makeSquare),
    defendedBy: [...pos.kingAttackers(sq, opposite(pos.turn), pos.board.occupied)].map(makeSquare),
  }))
}

function inspect(game: Game, index: number) {
  const played = game.history[index]
  const pos = played?.pos ?? game.pos
  const state = facts(pos)
  const legal: string[] = []
  const mates = []
  if (!state.outcome) {
    for (const move of moves(pos)) {
      const next = pos.clone()
      const san = makeSanAndPlay(next, move)
      legal.push(san)
      if (san.endsWith('#')) mates.push({ san, checkers: matingChecks(next) })
    }
  }
  return {
    ...state,
    index,
    legal,
    playedNext: played?.san,
    checkers: [...pos.ctx().checkers].map(makeSquare),
    mateInOne: mates.map((m) => m.san),
    matingChecks: mates,
    castlingRights: state.fen.split(' ')[2],
    legalCastles: legal.filter((s) => s.startsWith('O-O')),
  }
}

// Treat consecutive captures and promotions as a single material change.
// A pawn taken and immediately recaptured is not a lasting one-pawn swing.
function exchanges(game: Game) {
  const rows = new Map<number, { afterIndex: number; whiteMinusBlackBefore: number; whiteMinusBlackAfter: number }>()
  const changes = (index: number) => /[x=]/.test(game.history[index].san)
  const balance = (index: number) => {
    const count = material(game.history[index]?.pos ?? game.pos)
    return count.white - count.black
  }
  for (let index = 0; index < game.history.length; ) {
    if (!changes(index)) {
      index++
      continue
    }
    const first = index
    while (index < game.history.length && changes(index)) index++
    rows.set(first, { afterIndex: index, whiteMinusBlackBefore: balance(first), whiteMinusBlackAfter: balance(index) })
  }
  return rows
}

// At most one layer of legal moves per position, including the final position.
// Prioritize mating opportunities, promotions and larger changes in material.
function overview(game: Game) {
  const windows = exchanges(game)
  const events = []
  for (let index = 0; index <= game.history.length; index++) {
    const played = game.history[index]
    const pos = played?.pos ?? game.pos
    if (pos.isEnd()) continue
    const mateInOne: string[] = []
    for (const move of moves(pos)) {
      const next = pos.clone()
      next.play(move)
      if (next.isCheckmate()) mateInOne.push(makeSan(pos, move))
    }
    const san = played?.san
    const exchange = windows.get(index)
    const change = exchange ? Math.abs(exchange.whiteMinusBlackAfter - exchange.whiteMinusBlackBefore) : 0
    const givesCheck = san?.endsWith('+') || san?.endsWith('#')
    const castle = san?.startsWith('O-O')
    const promotion = played?.move.promotion
    const priority = [mateInOne.length, promotion, change >= 3, givesCheck, castle, change, exchange].findIndex(Boolean)
    if (priority === -1) continue
    events.push({
      priority,
      moment: {
        index,
        turn: pos.turn,
        previous: game.history[index - 1]?.san,
        playedNext: san,
        check: pos.isCheck() || undefined,
        givesCheck: givesCheck || undefined,
        mateInOne: mateInOne.length ? mateInOne : undefined,
        capture: san?.includes('x') ? (pos.board.getRole(played.move.to) ?? 'pawn') : undefined,
        castle: castle || undefined,
        promotion,
        exchange,
      },
    })
  }
  const moments = events
    .sort((a, b) => a.priority - b.priority || b.moment.index - a.moment.index)
    .slice(0, 6)
    .map((e) => e.moment)
    .sort((a, b) => a.index - b.index)
  return { ...facts(game.pos), plies: game.history.length, moments }
}

export function reviewGame(request: z.infer<typeof inputSchema>) {
  const input = inputSchema.safeParse(request)
  if (!input.success) return { error: 'Invalid review request' }
  const { startFen, record, index } = input.data
  if (index > record.length) return { error: 'Index exceeds the record' }
  const parsed = parseFen(startFen).chain((setup) => Chess.fromSetup(setup))
  if (parsed.isErr || parsed.value.board.occupied.size() > 32) return { error: 'Invalid starting position' }
  const game = new Game()
  game.pos = parsed.value
  // Verify the whole score before exposing any position, even an earlier one.
  for (const [i, san] of record.entries()) {
    const move = parseSan(game.pos, san)
    if (!move || !('from' in move) || game.pos.isEnd() || !game.play(move, true))
      return { error: 'Illegal move', index: i }
    const canonical = game.history[i].san
    if (canonical !== san && canonical.replace(/[+#]$/, '') !== san) return { error: 'Invalid SAN', index: i }
  }
  return index === -1 ? overview(game) : inspect(game, index)
}

export default defineTool({
  description:
    'Review a local or finished game from startFen and up to 80 SAN moves. Use index -1 for up to six moments or 0 through record.length for the position after that many half-moves, before playedNext. mateInOne lists legal mates for the side to move. Exchange balances count material in pawn units, not winning chances.',
  inputSchema,
  execute: reviewGame,
})
