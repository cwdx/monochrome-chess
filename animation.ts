import type { Piece, Square } from 'chessops/types'
import { kingCastlesTo, rookCastlesTo } from 'chessops/util'
import type { Game } from './game.ts'
import { file, row } from './projection.ts'

export type Leg = { from: Square; to: Square; piece: Piece }

export function sequence({ pos, move }: Game['history'][number], battles: boolean, flat = false) {
  const { from, to } = move
  const piece = pos.board.get(from)!
  const target = pos.board.get(to)
  const castle = target?.color === piece.color
  const side = to < from ? 'a' : 'h'
  const victim =
    piece.role === 'pawn' && to === pos.epSquare
      ? to + (piece.color === 'white' ? -8 : 8)
      : target && !castle
        ? to
        : undefined
  const actor: Leg = { from, to: castle ? kingCastlesTo(piece.color, side) : to, piece }
  const rook = castle ? { from: to, to: rookCastlesTo(piece.color, side), piece: target } : undefined
  const distance = Math.hypot(file(from) - file(actor.to), row(from) - row(actor.to))
  const unfold = !flat && (rook || piece.role === 'rook') ? 200 : 0
  const travel = flat ? 165 + Math.round(distance * 20) : 270 + Math.round(distance * 100) + 2 * unfold
  const duel = !flat && battles && victim !== undefined
  return { actor, rook, victim, flat, travel, unfold, duel, duration: travel + (duel ? 1050 : 0) }
}

export type Sequence = ReturnType<typeof sequence>

function part(t: number, length: number) {
  return Math.max(0, Math.min(1, t / length))
}

// All clocks are supplied by the caller. Seek to any instant without replaying
// earlier frames, including the moment a defending piece leaves the board.
export function sample(seq: Sequence, elapsed: number) {
  const t = elapsed - seq.travel
  // A capturing rook folds on the last step of the duel. A quiet move
  // (including castling) reserves that time at the end of the walk.
  const walking = seq.travel - (seq.duel ? 1 : 2) * seq.unfold
  const path = part(elapsed - seq.unfold, walking)
  const progress = seq.flat ? path : path * path * (3 - 2 * path)
  const awake = seq.unfold ? Math.round(4 * part(Math.min(elapsed, seq.duration - elapsed), seq.unfold)) / 4 : 0
  const phase =
    t < 0
      ? 'walk'
      : !seq.duel || t >= 1050
        ? 'done'
        : t < 220
          ? 'windup'
          : t < 390
            ? 'attack'
            : t < 770
              ? 'impact'
              : 'settle'
  const strike = seq.duel ? Math.min(part(t - 220, 140), 1 - part(t - 475, 180)) : 0
  const settle = part(t - 770, 280)
  const fall = seq.duel ? part(t - 410, 330) : 0
  const walk = phase === 'walk' || phase === 'settle'
  const strides = Math.max(1, Math.round(walking / 320))
  const beat = phase === 'settle' ? settle : path * strides
  const step = walk ? Math.round(2 * Math.sin(beat * 2 * Math.PI)) / 2 : 0
  const leap = seq.actor.piece.role === 'knight' ? Math.sin(progress * Math.PI) : 0
  return { progress, phase, strike, settle, step, leap, fall, t, awake }
}

export type Motion = ReturnType<typeof sample>
