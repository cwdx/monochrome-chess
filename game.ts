import { Chess, equalsIgnoreMoves, normalizeMove } from 'chessops/chess'
import { makeSanAndPlay } from 'chessops/san'
import type { NormalMove, Role, Square } from 'chessops/types'
import { kingCastlesTo, makeUci, parseUci, squareFile, squareRank } from 'chessops/util'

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

export function moves(pos: Chess, destinations: Iterable<[Square, Iterable<Square>]> = pos.allDests()): NormalMove[] {
  const result: NormalMove[] = []
  for (const [from, dests] of destinations) {
    for (const to of dests) {
      if (promotes(pos, from, to)) {
        for (const promotion of promotions) result.push({ from, to, promotion })
      } else result.push({ from, to })
    }
  }
  return result
}

// Hints stop at the first mate. Puzzles and game review can examine every one.
export function* matingMoves(pos: Chess) {
  for (const move of moves(pos)) {
    const next = pos.clone()
    next.play(move)
    if (next.isCheckmate()) yield { move, next }
  }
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

export type ClockSnapshot = {
  control: string
  white: number
  black: number
  running?: number
}

export function formatClock(ms: number) {
  const tenths = Math.max(0, Math.ceil(ms / 100))
  if (tenths < 100) return '0:0' + (tenths / 10).toFixed(1)
  const seconds = Math.ceil(tenths / 10)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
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

  private claimed?: { reason: string; intended?: string }
  private timer?: {
    control: string
    increment: number
    white: number
    black: number
    since?: number
    snapshots: { white: number; black: number }[]
  }

  get timeControl() {
    return this.timer?.control
  }

  setClock(control?: string) {
    if (this.mode === 'FICS') return
    if (!control) {
      this.timer = undefined
      return
    }
    if (!/^(?:[1-9]|[1-9]\d)\+(?:0|[1-9]\d?)$/.test(control)) return
    const [minutes, bonus] = control.split('+').map(Number)
    this.timer = {
      control,
      increment: bonus * 1000,
      white: minutes * 60000,
      black: minutes * 60000,
      snapshots: [],
    }
  }

  // Start on the first completed move. Elapsed time is independent of
  // redraws, keyboard repeat and background-tab throttling.
  private remaining(side: 'white' | 'black', now = performance.now()) {
    const timer = this.timer!
    const elapsed = side === this.pos.turn && timer.since !== undefined ? Math.max(0, now - timer.since) : 0
    return Math.max(0, timer[side] - elapsed)
  }

  clocks(now = performance.now()) {
    if (!this.timer) return
    return {
      white: formatClock(this.remaining('white', now)),
      black: formatClock(this.remaining('black', now)),
      turn: this.pos.turn,
      ticking: this.timer.since !== undefined && this.remaining(this.pos.turn, now) > 0,
    }
  }

  saveClock(): ClockSnapshot | undefined {
    const t = this.timer
    if (!t) return
    return {
      control: t.control,
      white: this.remaining('white'),
      black: this.remaining('black'),
      running: t.since === undefined ? undefined : Date.now(),
    }
  }

  restoreClock(value?: ClockSnapshot) {
    if (
      !value ||
      this.mode === 'FICS' ||
      typeof value.control !== 'string' ||
      ![value.white, value.black].every((n) => Number.isFinite(n) && n >= 0 && n < 86400000) ||
      (value.running !== undefined && !Number.isFinite(value.running))
    )
      return
    this.setClock(value.control)
    if (!this.timer) return
    this.timer.white = value.white
    this.timer.black = value.black
    if (value.running !== undefined) {
      this.timer.since = performance.now() - Math.max(0, Date.now() - value.running)
    }
  }

  claimReason(intended?: NormalMove) {
    if (this.mode === 'FICS' || this.status()) return
    let after = this.pos
    if (intended) {
      if (!after.isLegal(intended)) return
      after = after.clone()
      after.play(intended)
    }
    if (this.repetition(after) >= 3) return 'Threefold repetition'
    if (after.halfmoves >= 100) return 'Fifty-move rule'
  }

  get claim() {
    return this.claimed?.intended ?? this.claimed?.reason
  }

  restoreClaim(value?: string) {
    if (typeof value !== 'string') return
    // The announced move is evidence for the claim. It is never played.
    const move = parseUci(value)
    if (move && 'from' in move) this.claimDraw(move)
    else if (value === this.claimReason()) this.claimDraw()
  }

  claimDraw(intended?: NormalMove) {
    const reason = this.claimReason(intended)
    if (!reason) return false
    this.claimed = { reason, intended: intended && makeUci(intended) }
    if (this.timer) {
      this.timer[this.pos.turn] = this.remaining(this.pos.turn)
      this.timer.since = undefined
    }
    this.clearInput()
    return true
  }

  repetition(position = this.pos) {
    let count = 1
    // An irreversible move rules out every earlier position.
    const first = Math.max(0, this.history.length - position.halfmoves)
    for (let i = this.history.length - 1; i >= first; i--) {
      if (equalsIgnoreMoves(position, this.history[i].pos)) count++
    }
    return count
  }

  status() {
    return this.result()?.title.toUpperCase()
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
    if (this.claimed) return { title: 'Draw', detail: this.claimed.reason }
    if (this.repetition() >= 5) return { title: 'Draw', detail: 'Fivefold repetition' }
    if (this.pos.halfmoves >= 150) return { title: 'Draw', detail: 'Seventy-five-move rule' }
    if (this.timer && !this.remaining(this.pos.turn)) {
      const winner = this.pos.turn === 'white' ? 'black' : 'white'
      return this.pos.hasInsufficientMaterial(winner)
        ? { title: 'Draw', detail: 'Time expired. Insufficient material.' }
        : { title: winner === 'white' ? 'White wins' : 'Black wins', detail: 'Time expired' }
    }
  }

  play(input: NormalMove, server = false) {
    if ((!server && this.status()) || !targets(this.pos, input.from).includes(input.to) || !this.pos.isLegal(input))
      return false
    const move = normalizeMove(this.pos, input) as NormalMove
    const pos = this.pos.clone()
    if (this.timer && !server) {
      const now = performance.now()
      const timer = this.timer
      const left = this.remaining(pos.turn, now)
      if (left <= 0) return false
      timer[pos.turn] = left
      timer.snapshots.push({ white: timer.white, black: timer.black })
      timer[pos.turn] += timer.increment
      timer.since = now
    }
    const san = makeSanAndPlay(this.pos, move)
    this.history.push({ pos, move, san })
    if (this.timer && this.status()) this.timer.since = undefined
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
    this.claimed = undefined
    const count = this.mode === 'CPU' && this.pos.turn !== this.cpuSide ? 2 : 1
    for (let i = 0; i < count; i++) {
      const entry = this.history.pop()
      if (!entry) break
      this.pos = entry.pos
      if (this.timer) {
        const times = this.timer.snapshots.pop()
        if (times) Object.assign(this.timer, times)
        this.timer.since = this.history.length ? performance.now() : undefined
      }
      this.cursor = entry.move.from
    }
    this.selected = this.promotion = undefined
  }

  reset() {
    this.claimed = undefined
    this.setClock(this.timeControl)
    this.pos = Chess.default()
    this.history = []
    this.cursor = 12
    this.clearInput()
  }
}
