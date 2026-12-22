import { Chess, equalsIgnoreMoves, normalizeMove } from 'chessops/chess'
import { makeSanAndPlay } from 'chessops/san'
import type { NormalMove, Role, Square } from 'chessops/types'
import { kingCastlesTo, squareFile, squareRank } from 'chessops/util'

export const promotions = ['queen', 'rook', 'bishop', 'knight'] as const

export function promotes(pos: Chess, from: Square, to: Square) {
  return pos.board.pawn.has(from) && (to < 8 || to >= 56)
}

// chessops represents castling as king to rook. Accept the final king square
// too, without accidentally treating a click on another friendly piece as castling.
export function targets(pos: Chess, from: Square): Square[] {
  const dests = pos.dests(from)
  const result = [...dests]
  if (pos.board.king.has(from)) {
    for (const rook of dests.intersect(pos.board[pos.turn])) {
      result.push(kingCastlesTo(pos.turn, rook < from ? 'a' : 'h'))
    }
  }
  return result
}

export function moves(pos: Chess): NormalMove[] {
  const result: NormalMove[] = []
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      if (promotes(pos, from, to)) {
        for (const promotion of promotions) result.push({ from, to, promotion })
      } else result.push({ from, to })
    }
  }
  return result
}

const values: Record<Role, number> = { pawn: 100, knight: 320, bishop: 330, rook: 500, queen: 900, king: 0 }

export function evaluate(pos: Chess) {
  let score = 0
  for (const [square, piece] of pos.board) {
    if (piece.role === 'king') continue
    const center = 7 - Math.abs(squareFile(square) - 3.5) - Math.abs(squareRank(square) - 3.5)
    score += (piece.color === pos.turn ? 1 : -1) * (values[piece.role] + center * 4)
  }
  return score
}

// Negamax with alpha-beta pruning. Scores are relative to the side to move.
function search(pos: Chess, depth: number, alpha: number, beta: number): number {
  const outcome = pos.outcome()
  if (outcome) return outcome.winner ? -100000 : 0
  if (depth <= 0) return evaluate(pos)
  for (const move of moves(pos)) {
    const next = pos.clone()
    next.play(move)
    alpha = Math.max(alpha, -search(next, depth - 1, -beta, -alpha))
    if (alpha >= beta) break
  }
  return alpha
}

export function computer(pos: Chess, depth: number): NormalMove | undefined {
  if (pos.isEnd()) return
  let best: NormalMove | undefined
  let score = -Infinity
  for (const move of moves(pos)) {
    const next = pos.clone()
    next.play(move)
    const value = -search(next, depth - 1, -Infinity, -score)
    if (value > score) {
      best = move
      score = value
    }
  }
  return best
}

export class Game {
  pos = Chess.default()
  history: { pos: Chess; move: NormalMove; san: string }[] = []
  cursor: Square = 12
  selected?: Square
  promotion?: NormalMove
  premove?: NormalMove
  mode: 'CPU' | '2P' | 'FICS' = 'CPU'
  cpuSide: 'white' | 'black' = 'black'
  depth = 2
  flip = false
  flat = false
  battle = true

  repetition() {
    return 1 + this.history.filter((entry) => equalsIgnoreMoves(this.pos, entry.pos)).length
  }

  status() {
    const outcome = this.pos.outcome()
    if (outcome) return outcome.winner ? outcome.winner.toUpperCase() + ' WINS' : 'DRAW'
    if (this.repetition() >= 3) return 'DRAW · REPETITION'
    if (this.pos.halfmoves >= 100) return 'DRAW · 50 MOVES'
  }

  destinations(from: Square) {
    return targets(this.pos, from)
  }

  canPick(square: Square) {
    return this.pos.board[this.pos.turn].has(square)
  }

  isCapture(from: Square, to: Square) {
    const piece = this.pos.board.get(from)
    if (!piece) return false
    const target = this.pos.board.get(to)
    return piece.role === 'pawn' ? squareFile(from) !== squareFile(to) : !!target && target.color !== piece.color
  }

  canSelect() {
    return !this.status()
  }

  clearInput() {
    this.selected = this.promotion = this.premove = undefined
  }

  promote(role: (typeof promotions)[number]) {
    if (!this.promotion) return
    const move = { ...this.promotion, promotion: role }
    this.promotion = undefined
    this.play(move)
  }

  result(): { title: string; detail: string } | undefined {
    const outcome = this.pos.outcome()
    if (outcome?.winner) return { title: outcome.winner === 'white' ? 'White wins' : 'Black wins', detail: 'Checkmate' }
    if (outcome) return { title: 'Draw', detail: this.pos.isStalemate() ? 'Stalemate' : 'Insufficient material' }
    if (this.repetition() >= 3) return { title: 'Draw', detail: 'Threefold repetition' }
    if (this.pos.halfmoves >= 100) return { title: 'Draw', detail: 'Fifty-move rule' }
  }

  play(input: NormalMove, server = false) {
    if ((!server && this.status()) || !targets(this.pos, input.from).includes(input.to) || !this.pos.isLegal(input)) return false
    const move = normalizeMove(this.pos, input) as NormalMove
    const pos = this.pos.clone()
    const san = makeSanAndPlay(this.pos, move)
    this.history.push({ pos, move, san })
    this.selected = this.promotion = undefined
    return true
  }

  choose(to: Square) {
    if (this.status() || this.promotion) return
    this.cursor = to
    const from = this.selected
    if (from !== undefined) {
      if (promotes(this.pos, from, to) && this.pos.isLegal({ from, to, promotion: 'queen' })) {
        this.promotion = { from, to }
        return
      }
      if (this.play({ from, to })) return
    }
    if (this.pos.board[this.pos.turn].has(to)) this.selected = from === to ? undefined : to
  }

  undo() {
    const count = this.mode === 'CPU' && this.pos.turn !== this.cpuSide ? 2 : 1
    for (let i = 0; i < count; i++) {
      const entry = this.history.pop()
      if (!entry) break
      this.pos = entry.pos
      this.cursor = entry.move.from
    }
    this.selected = this.promotion = undefined
  }

  reset() {
    this.pos = Chess.default()
    this.history = []
    this.cursor = 12
    this.clearInput()
  }
}
