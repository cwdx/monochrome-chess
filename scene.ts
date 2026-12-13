import { stipple } from './model.ts'
import type { Piece, Square, Role } from 'chessops/types'
import { Surface, K, P, MID, CLEAR } from './ink.ts'
import { file, row, orient, project, center, H, W } from './projection.ts'
import { sprite, crozier } from './sprites.ts'
import { drawFlat } from './flat.ts'
import { courtyard } from './court.ts'
import { type Game, targets } from './game.ts'
import { sample, type Sequence, type Motion } from './animation.ts'

const ground = courtyard()
const cache = new Map<string, Surface>()

type Figure = {
  sq: Square
  piece: Piece
  x: number
  y: number
  scale: number
  back: boolean
  sign: number
  step: number
  strike: number
  lift: number
  fall: number
  active: boolean
}

function cel({ piece, back, step, strike }: Figure) {
  const key = [piece.color, piece.role, back, step, strike].join('/')
  let s = cache.get(key)
  if (!s) {
    s = sprite(piece.role, { black: piece.color === 'black', back, step, strike })
    cache.set(key, s)
  }
  return s
}

// Keep the feet on the file's center line even when the ranks are spread
// slightly in depth. Use the same coordinates for both ends of a walk.
function stance(square: Square, piece: Piece) {
  const v = row(square)
  const u = file(square) + 0.5
  const spread = v < 4 ? 0.15 : 0.12
  if (v === 0 || v === 7) return { u, v: v + 0.5 + (v === 0 ? -spread : spread) }
  if (piece.role === 'pawn' && (v === 1 || v === 6)) return { u, v: v + 0.5 + (v === 1 ? spread : -spread) }
  return { u, v: v + 0.5 }
}

function stand(sq: Square, piece: Piece, flip: boolean): Figure {
  const { u, v } = stance(orient(sq, flip), piece)
  const { x, y, size } = project(u, v)
  const back = (piece.color === 'white') !== flip
  const sign = piece.role === 'knight' ? (x < W / 2 ? 1 : -1) : back ? 1 : -1
  const scale = (0.56 + (0.44 * size) / 74) * (piece.role === 'pawn' ? 0.96 : 1)
  return { sq, piece, x, y, scale, back, sign, step: 0, strike: 0, lift: 0, fall: 0, active: false }
}

function march(f: Figure, to: Square, flip: boolean, m: Motion) {
  const start = stance(orient(f.sq, flip), f.piece)
  const end = stance(orient(to, flip), f.piece)
  const at = project(start.u + (end.u - start.u) * m.progress, start.v + (end.v - start.v) * m.progress)
  const dest = stand(to, f.piece, flip)
  f.x = at.x
  f.y = at.y
  f.scale += (dest.scale - f.scale) * m.progress
  f.active = true
  f.step = m.step
  f.lift = m.leap * 37 + (f.piece.role === 'rook' ? 0 : Math.abs(m.step) * 2)
  if (f.piece.role === 'knight' && end.u !== start.u) f.sign = Math.sign(end.u - start.u)
}

function duel(actor: Figure, victim: Figure, m: Motion, flip: boolean, destination: Figure) {
  const sign =
    victim.x < 80 ? -1 : victim.x > W - 80 ? 1 : orient(actor.sq, flip) % 8 <= orient(victim.sq, flip) % 8 ? 1 : -1
  const distance = actor.piece.role === 'knight' ? 63 : 51
  // The two silhouettes hold beside one another until the defender yields.
  const weight = m.progress * (1 - m.settle)
  actor.x += (victim.x - destination.x - sign * distance) * weight
  actor.y += (victim.y - destination.y) * weight
  actor.sign = sign
  actor.strike = Math.round(m.strike * 4) / 4
  if (m.t >= 0 && m.settle === 0) actor.back = false
  // Ease into the flourish, then turn back onto the destination file.
  const windup = m.phase === 'windup' ? Math.sin((Math.PI * m.t) / 220) : 0
  actor.x += sign * (m.strike * 8 - windup * 5)
  if (actor.piece.role === 'rook') actor.lift = Math.round(21 * Math.sin(Math.PI * m.strike))
  if (actor.piece.role === 'queen') actor.lift = m.strike * 14
  victim.sign = -sign
  victim.active = true
  if (m.t >= 0) victim.back = false
  victim.lift = m.phase === 'impact' ? Math.max(0, 7 * Math.sin((Math.PI * (m.t - 390)) / 270)) : 0
  victim.fall = m.fall
  victim.x += sign * (m.fall * 11 + (m.phase === 'impact' ? 6 : 0))
}

function star(s: Surface, x: number, y: number, r: number) {
  for (const d of [1, 0]) {
    const a = r + d * 2,
      b = 1 + d
    s.poly(d ? K : P, x - a, y, x - b, y - b, x, y - a, x + b, y - b, x + a, y, x + b, y + b, x, y + a, x - b, y + b)
  }
}

// Keep the tallest plume clear of the menu, even at the top of a leap.
function baseline(f: Figure) {
  return Math.max(22 + 101, Math.round(f.y - f.lift))
}

function effect(s: Surface, a: Figure, b: Figure, m: Motion) {
  const { x, sign: d } = a
  const y = baseline(a)
  const rx = b.x,
    ry = baseline(b) - 48
  if (m.strike > 0) {
    const role: Role = a.piece.role
    if (role === 'bishop') {
      const staff = crozier(a.strike)
      const bolt = [
        x + d * (staff.x - 45) * a.scale,
        y - 100 + staff.y,
        rx - 7 * d,
        ry - 41,
        rx - 14 * d,
        ry - 36,
        rx + 2 * d,
        ry - 26,
        rx - 7 * d,
        ry - 20,
        rx,
        ry,
      ]
      for (const offset of [-1, 1, 0]) s.line(offset ? K : P, ...bolt.map((v, i) => (i % 2 ? v : v + offset)))
    } else if (role === 'queen') {
      star(s, x + d * (10 + 22 * a.strike) * a.scale, y - 53 - 25 * a.strike, 6)
      for (let i = 0; i < 7; i++) {
        const angle = (i * Math.PI * 2) / 7 + m.t / 120
        star(s, rx + Math.cos(angle) * 31, ry + Math.sin(angle) * 39, 4 + (i % 3))
      }
    } else if (role === 'king') {
      const orbX = x + d * (5 + 28 * a.strike) * a.scale,
        orbY = y - 58 - 18 * a.strike
      for (const j of [-9, 0, 9]) {
        const to = rx + d * j
        s.line(K, orbX, orbY, to, ry)
        s.line(P, orbX + d, orbY, to + d, ry)
      }
      star(s, orbX, orbY, 7)
    } else if (role === 'rook') {
      for (let i = 0; i < 6; i++) {
        const p = ((i + 1) * m.strike) / 6
        const xx = x + (rx - x) * p,
          yy = y - 58 - 33 * Math.sin(Math.PI * p)
        s.oval(xx, yy, 5, 4, MID, K)
      }
    } else if (role === 'knight') {
      for (const j of [0, 4, 8]) s.line(K, x - 16 * d, y - 44 + j, x - 42 * d, y - 39 + j)
    }
  }
  if (m.t >= 340 && m.t < 550) {
    const p = (m.t - 340) / 210
    star(s, rx, ry, Math.round(16 * Math.sin(p * Math.PI)))
    for (let j = 0; j < 6; j++) {
      const angle = (j * Math.PI) / 3 + 0.26
      const r = 9 + p * 27
      const dx = Math.cos(angle),
        dy = Math.sin(angle)
      const x = rx + r * dx,
        y = ry + r * dy
      s.line(K, x, y, x + dx * 7, y + dy * 7)
      s.line(P, x, y - 1, x + dx * 6, y + dy * 6 - 1)
    }
  }
  if (m.fall > 0 && m.t < 860) {
    for (let i = -3; i <= 3; i++) {
      const r = Math.round((1 - (m.t - 410) / 450) * 7)
      s.oval(rx + i * 10 * m.fall, b.y - 4 - ((i * i) % 5) * 4, r + 1, r + 1, i % 2 ? P : MID, K)
    }
  }
}

function highlight(s: Surface, sq: Square, inset: number) {
  for (let j = 0; j < 3; j++) {
    const d = inset + j * 0.04
    const points = [
      [d, d],
      [1 - d, d],
      [1 - d, 1 - d],
      [d, 1 - d],
      [d, d],
    ].flatMap(([u, v]) => {
      const p = project(file(sq) + u, row(sq) + v)
      return [p.x, p.y]
    })
    s.line(j === 1 ? P : K, ...points)
  }
}

export class Scene extends Surface {
  ids = new Int16Array(W * H)
  constructor() {
    super(W, H)
  }

  // Save a second buffer for picking. A click on a plume can be two ranks
  // above the soldier's feet. The white keyline is outside its hit area.
  private draw(f: Figure) {
    if (f.fall === 1) return
    const art = cel(f)
    const width = art.width,
      pixels = art.bits
    // Preserve the full height of a cel, including single-pixel features
    // like eyes. Perspective squeezes its width with distance.
    const sy = 1 - 0.65 * f.fall
    const top = baseline(f)
    const dx = (i: number) => Math.round(i / f.scale)
    for (let j = Math.ceil(-101 * sy); j < 3 * sy; j++) {
      const offset = (100 + Math.round(j / sy)) * width + 40
      const above = (100 + Math.round((j - 1) / sy)) * width + 40
      const below = (100 + Math.round((j + 1) / sy)) * width + 40
      const left = Math.round(f.x + j * f.fall * f.sign)
      for (let i = Math.ceil(-39 * f.scale); i < 54 * f.scale; i++) {
        const col = dx(i),
          x = left + i * f.sign,
          y = top + j
        if (x < 0 || x >= W || y < 22 || y >= H) continue
        const color = pixels[offset + col] ?? CLEAR,
          dest = y * W + x
        const l = pixels[offset + dx(i - 1)] ?? CLEAR,
          r = pixels[offset + dx(i + 1)] ?? CLEAR
        const a = pixels[above + col] ?? CLEAR,
          b = pixels[below + col] ?? CLEAR
        if (color !== CLEAR) {
          this.bits[dest] = l === CLEAR || r === CLEAR || a === CLEAR || b === CLEAR ? K : stipple(color, i, j)
          this.ids[dest] = f.sq
        } else if (l !== CLEAR || r !== CLEAR || a !== CLEAR || b !== CLEAR) this.bits[dest] = P
      }
    }
  }

  paint(game: Game, cursor = false, seq?: Sequence, elapsed = 0) {
    this.ids.fill(-1)
    if (game.flat) {
      drawFlat(this, game, cursor, seq, elapsed)
      return this
    }
    this.bits.set(ground.bits)
    const m = seq && sample(seq, elapsed)
    const moving = seq && m && m.phase !== 'done'
    const board = moving ? game.history.at(-1)!.pos.board : game.pos.board
    const men = Array.from(board, ([sq, piece]) => stand(sq, piece, game.flip))
    let actor: Figure | undefined, victim: Figure | undefined
    if (moving) {
      const find = (sq: Square) => men.find((f) => f.sq === sq)!
      actor = find(seq.actor.from)
      march(actor, seq.actor.to, game.flip, m)
      if (seq.rook) march(find(seq.rook.from), seq.rook.to, game.flip, m)
      if (seq.duel) {
        victim = find(seq.victim!)
        duel(actor, victim, m, game.flip, stand(seq.actor.to, actor.piece, game.flip))
      }
    }
    men.sort((a, b) => Number(a.active) - Number(b.active) || a.y - b.y)
    for (const f of men) {
      // A short contact shadow and a foreshortened cast of the moving figure.
      if (f.fall === 1) continue
      const r = Math.round((f.piece.role === 'pawn' ? 15 : 22) * f.scale)
      if (f.lift < 5)
        for (let j = -3; j <= 3; j++)
          for (let i = -r; i <= r; i++) {
            if ((i * i) / (r * r) + (j * j) / 10 < 1 && (j + i + 48) % 3 !== 1) this.dot(f.x + i, f.y + j)
          }
      const celArt = cel(f)
      // Pull the cast inward, particularly under the broad horse.
      const castScale = f.scale * (f.piece.role === 'knight' ? 0.64 : 0.86)
      for (let j = 0; j < 8; j++) {
        const y = Math.round(f.y + (j * 0.75 + f.lift / 6) * f.scale)
        const left = Math.round(f.x + (j + f.lift / 3) * f.scale)
        for (let dx = -39; dx < 52; dx++) {
          if (celArt.bits[(99 - j * 12) * celArt.width + 40 + dx] === CLEAR) continue
          const x = left + Math.round(dx * castScale) * f.sign
          if ((x + y) % 2 === 1) this.dot(x, y)
        }
      }
    }
    const selected = game.selected
    const options = selected === undefined ? [] : targets(game.pos, selected)
    if (selected !== undefined) highlight(this, orient(selected, game.flip), 0.03)
    if (cursor && !moving) highlight(this, orient(game.cursor, game.flip), 0.13)
    for (const f of men) this.draw(f)
    if (actor && victim && m) effect(this, actor, victim, m)
    for (const sq of options) {
      const { x, y, size } = center(orient(sq, game.flip))
      const r = Math.round(size / 9)
      this.oval(x, y, r + 2, r + 1, P, K)
      this.oval(x, y, r - 1, r - 2, K)
      if (board.occupied.has(sq)) this.rect(x - 2, y - 1, 5, 2, P)
    }
    return this
  }
}
