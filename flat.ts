import type { Square } from 'chessops/types'
import { Surface, K, P, MID } from './ink.ts'
import { label, width } from './font.ts'
import { cell, flatCenter, orient, W, H, framedWidth } from './projection.ts'
import type { Game } from './game.ts'
import { sample, type Sequence } from './animation.ts'
import { landscape } from './landscape.ts'
import { stamp } from './staunton.ts'
import { brackets, type DragPreview } from './board-input.ts'

const half = cell / 2
const first = flatCenter(56)
const top = first.y - half
const size = cell * 8

function board(width: number) {
  const s = new Surface(width, H)
  const left = (width - size) / 2
  const margin = (width - framedWidth) / 2
  s.bits.fill(P)
  if (margin > 1) {
    for (const night of [false, true]) {
      if (margin >= 54) landscape(s, margin - 1, night)
      else s.rect(night ? width - margin + 1 : 0, 22, margin-1, H-22, MID)
    }
  }
  s.rect(margin, top - 13, framedWidth, size + 26, K)
  s.rect(left - 2, top - 2, size + 4, size + 4, P)
  s.rect(left - 1, top - 1, size + 2, size + 2, K)
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) s.rect(left + i * cell, top + j * cell, cell, cell, (i + j) & 1 ? MID : P)
  return s
}
let paper = board(W)

function border(s: Surface, x: number, y: number, r: number, c: number) {
  s.line(c, x - r, y - r, x + r - 1, y - r, x + r - 1, y + r - 1, x - r, y + r - 1, x - r, y - r)
}

export function flatCorners(square: Square, inset = 3, width = W) {
  const { x, y } = flatCenter(square, width)
  const r = half - inset
  return [{ x: x - r, y: y - r }, { x: x + r - 1, y: y - r },
    { x: x + r - 1, y: y + r - 1 }, { x: x - r, y: y + r - 1 }]
}

export function drawFlat(s: Surface, g: Game, cursor: boolean, seq?: Sequence, elapsed = 0, drag?: DragPreview) {
  if (paper.width !== s.width) paper = board(s.width)
  s.bits.set(paper.bits)
  const left = (s.width - size) / 2
  const at = (sq: Square) => flatCenter(orient(sq, g.flip), s.width)
  for (let i = 0; i < 8; i++) {
    const { x, y } = at(i * 9)
    const file = 'ABCDEFGH'[i]
    label(s, x - (width(file) >> 1), top + size + 2, file, P)
    label(s, x - (width(file) >> 1), top - 13, file, P)
    label(s, left - 13, y - 5, String(i + 1), P)
    label(s, left + size + 6, y - 5, String(i + 1), P)
  }
  const move = seq && sample(seq, elapsed)
  const sliding = seq && move && move.phase !== 'done'
  const position = sliding ? g.history.at(-1)!.pos : g.pos
  for (const [sq, piece] of position.board) {
    if (sq === drag?.from || (sliding && (sq === seq.actor.from || sq === seq.rook?.from))) continue
    const { x, y } = at(sq)
    stamp(s, piece, x, y)
  }
  if (sliding) {
    const p = move.progress
    const t = p * p * (3 - 2 * p)
    for (const leg of [seq.rook, seq.actor]) {
      if (!leg) continue
      const a = at(leg.from),
        b = at(leg.to)
      stamp(s, leg.piece, a.x + t * (b.x - a.x), a.y + t * (b.y - a.y))
    }
    return
  }
  if (g.premove) {
    for (const sq of [g.premove.from, g.premove.to]) {
      brackets(s, flatCorners(orient(sq, g.flip), undefined, s.width), sq === g.premove.to ? 0.40 : 0.22)
    }
  }
  if (g.selected !== undefined) {
    const p = at(g.selected)
    for (let i = 0; i < 4; i++) border(s, p.x, p.y, half - i, i === 2 ? P : K)
    for (const sq of g.destinations(g.selected)) {
      const { x, y } = at(sq)
      if (g.isCapture(g.selected, sq)) {
        brackets(s, flatCorners(orient(sq, g.flip), undefined, s.width), drag?.target === sq ? 0.42 : 0.26)
      } else {
        s.oval(x, y, 7, 7, P, K)
        s.oval(x, y, 5, 5, K)
      }
    }
  }
  if (drag) {
    const piece = position.board.get(drag.from)
    if (piece) {
      const { x, y } = at(drag.from)
      stamp(s, piece, x + drag.dx, y + drag.dy)
    }
  }
  if (cursor) {
    const p = at(g.cursor)
    for (let i = 0; i < 3; i++) border(s, p.x, p.y, half - 4 - i, i === 1 ? P : K)
  }
}
