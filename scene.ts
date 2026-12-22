import { stipple } from './model.ts'
import type { Piece, Square, Role } from 'chessops/types'
import { Surface, K, P, CLEAR } from './ink.ts'
import { file, row, orient, project, center, H, W, classic, type Extent } from './projection.ts'
import { sprite, crozier, crown, portrait } from './sprites.ts'
import { brackets, type DragPreview } from './board-input.ts'
import { drawFlat } from './flat.ts'
import { courtyard } from './court.ts'
import type { Game } from './game.ts'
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
  awake: number
  spin: number
  active: boolean
  profile: boolean
  bare?: boolean
  parapet?: number
}

function cel({ piece, back, step, strike, awake, profile, bare }: Figure) {
  const key = [piece.color, piece.role, back, step, strike, awake, profile, bare].join('/')
  let s = cache.get(key)
  if (!s) {
    s = sprite(piece.role, { black: piece.color === 'black', back, step, strike, awake, profile, bare })
    cache.set(key, s)
  }
  return s
}

// Keep the feet on the file's center line even when the ranks are spread
// slightly in depth. Use the same coordinates for both ends of a walk.
function stance(square: Square, piece: Piece) {
  const v = row(square)
  const u = file(square) + 0.5
  const spread = v < 4 ? 0.22 : 0.17
  if (v === 0 || v === 7) return { u, v: v + 0.5 + (v === 0 ? -spread : spread) }
  if (piece.role === 'pawn' && (v === 1 || v === 6)) return { u, v: v + 0.5 + (v === 1 ? spread : -spread) }
  return { u, v: v + 0.5 }
}

function stand(sq: Square, piece: Piece, flip: boolean, area: Extent): Figure {
  const { u, v } = stance(orient(sq, flip), piece)
  const { x, y, size } = project(u, v, area)
  const back = (piece.color === 'white') !== flip
  const sign = piece.role === 'knight' ? (x < area.width / 2 ? 1 : -1) : back ? 1 : -1
  // Leave the court portraits at full width so neither eye drops out.
  const portrait = ['king', 'queen', 'bishop'].includes(piece.role)
  const scale = portrait ? 1 : (0.64 + (0.36 * size) / 74) * (piece.role === 'pawn' ? 0.88 : 1)
  return {
    sq,
    piece,
    x,
    y,
    scale,
    back,
    sign,
    step: 0,
    strike: 0,
    lift: 0,
    fall: 0,
    spin: 0,
    awake: 0,
    active: false,
    profile: false,
  }
}

function march(f: Figure, to: Square, flip: boolean, m: Motion, area: Extent) {
  const start = stance(orient(f.sq, flip), f.piece)
  const end = stance(orient(to, flip), f.piece)
  const at = project(start.u + (end.u - start.u) * m.progress, start.v + (end.v - start.v) * m.progress, area)
  const dest = stand(to, f.piece, flip, area)
  f.x = at.x
  f.y = at.y
  f.scale += (dest.scale - f.scale) * m.progress
  f.active = true
  f.step = m.step
  if (f.piece.role === 'rook') f.awake = m.awake
  f.lift = m.leap * 37 + (f.piece.role === 'rook' ? 0 : Math.abs(m.step) * 2)
  if (f.piece.role === 'knight' && end.u !== start.u) f.sign = Math.sign(end.u - start.u)
}

function duel(actor: Figure, victim: Figure, m: Motion, flip: boolean, destination: Figure, width: number) {
  const sign =
    victim.x < 80 ? -1 : victim.x > width - 80 ? 1 : orient(actor.sq, flip) % 8 <= orient(victim.sq, flip) % 8 ? 1 : -1
  const distance = actor.piece.role === 'knight' ? 63 : actor.piece.role === 'rook' ? 59 : 51
  // The two silhouettes hold beside one another until the defender yields.
  const weight = m.progress * (1 - m.settle)
  actor.x += (victim.x - destination.x - sign * distance) * weight
  actor.y += (victim.y - destination.y) * weight
  actor.strike = Math.round(m.strike * 4) / 4
  if (m.t >= 0 && m.settle < 0.5) actor.back = false
  // Ease into the flourish, then turn back onto the destination file.
  const windup = m.phase === 'windup' ? Math.sin((Math.PI * m.t) / 220) : 0
  actor.x += sign * (m.strike * 8 - windup * 5)
  if (actor.piece.role === 'rook') actor.lift = Math.round(6 * Math.sin(Math.PI * m.strike))
  if (actor.piece.role === 'queen') actor.lift = m.strike * 14
  actor.profile = actor.piece.role === 'pawn' && m.progress > 0.66 && m.settle < 0.32
  victim.profile = victim.piece.role === 'pawn' && m.progress > 0.44
  if (actor.profile || (actor.piece.role !== 'pawn' && m.settle < 0.5)) actor.sign = sign
  if (m.progress > 0.44) victim.sign = -sign
  victim.active = true
  if (m.progress > 0.44) victim.back = false
  const role = actor.piece.role
  const defender = victim.piece.role
  // A last, usually futile, attempt to parry. Use the existing quarter-step
  // poses so a scrub through a battle cannot fill the cache with new cels.
  const flinch = Math.round(4 * Math.sin(Math.PI * Math.max(0, Math.min(1, (m.t - 120) / 380)))) / 4
  if (defender === 'knight') victim.strike = flinch
  if (defender === 'pawn' || defender === 'bishop') victim.strike = flinch / 2
  if (defender === 'queen') victim.strike = flinch * 0.75
  if (defender === 'rook' && role !== 'queen') victim.awake = flinch

  victim.fall = m.fall
  if (!m.fall) return
  const arc = 4 * m.fall * (1 - m.fall)
  if (role === 'queen' && defender === 'knight') {
    // The horse has seen this trick before. It bolts before the flock arrives.
    victim.sign = sign
    victim.strike = 0
    victim.step = Math.round(2 * Math.sin(m.fall * 3 * Math.PI)) / 2
    victim.x += sign * 52 * m.fall
    victim.lift = 19 * arc
    victim.fall = m.fall ** 3
    return
  }
  if (role === 'queen' && defender === 'rook') {
    // The first birds prise up the parapet, then the whole tower takes wing.
    victim.parapet = Math.min(22, Math.round(m.fall * 44))
    victim.fall = m.fall ** 2
    return
  }
  victim.bare = role === 'pawn' && defender === 'queen'
  if (role === 'bishop' || role === 'king' || role === 'queen') {
    victim.lift = m.fall * (role === 'queen' ? 28 : 9)
    victim.x += role === 'bishop' ? 3 * Math.sin(m.t * 0.15) : 0
  } else {
    // Rotate about the waist. As the figure lands, its weight transfers
    // from the heels to the shoulder. Leave room at the edge of the board.
    const flight = role === 'knight' ? 37 : role === 'rook' ? 24 : 8
    const tilt = (Math.min(1, m.fall * 1.25) * Math.PI) / 2
    victim.spin = sign * tilt
    victim.lift = arc * flight - 23 * (1 - Math.cos(tilt))
    victim.x = Math.max(56, Math.min(width - 56, victim.x + sign * 30 * m.fall))
    victim.step = 1
  }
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

const coronet = new Surface(96, 27)
crown(coronet, false, false)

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
    } else if (role === 'knight') {
      for (const j of [0, 4, 8]) s.line(K, x - 16 * d, y - 44 + j, x - 42 * d, y - 39 + j)
    }
  }
  if (m.t >= 340 && m.t < 550 && a.piece.role !== 'queen') {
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
  if (!m.fall || m.t >= 910) return
  const dt = (m.t - 410) / 500
  if (b.bare) {
    // The pawn wins a crown. It bounces once, independently of its owner.
    const flight = Math.min(1, dt / 0.76)
    const bounce = Math.max(0, (dt - 0.76) / 0.24)
    const lift = 79 * (1 - flight) + 64 * 4 * flight * (1 - flight) + 54 * bounce * (1 - bounce)
    const x = Math.max(23, Math.min(s.width - 23, rx - d * (30 * flight + 7 * bounce)))
    portrait(s, coronet, x, Math.max(45, b.y - lift - 4), 1, false, d * Math.sin(dt * 9) * 0.38, 21)
  }
  if (a.piece.role === 'queen') {
    // The enchanted piece scatters into a flock of swifts.
    for (let i = 0; i < 6; i++) {
      const t = (dt - i * 0.05) / 0.75
      if (t < 0 || t >= 1) continue
      const tower = b.piece.role === 'rook'
      const x = rx + (i % 2 ? 1 : -1) * ((tower ? 4 : 12) + t * (24 + i * 8))
      const y = b.y - (tower ? 43 + i * 4 : 15 + i * 11) - 56 * t * t
      const wing = 9 * Math.sin(t * 13 + i)
      const w = 10 - 5 * t
      for (const k of [1, 0]) {
        const tip = y + wing - k
        s.poly(
          k ? P : K,
          x - w - k,
          tip,
          x - 3,
          y - 4 - k,
          x,
          y - 1 - k,
          x + 3,
          y - 4 - k,
          x + w + k,
          tip,
          x + 3,
          y - 1 + k,
          x,
          y + 4 + k,
          x - 3,
          y - 1 + k,
        )
      }
    }
  } else if (a.piece.role === 'bishop' || a.piece.role === 'king') {
    for (let i = 0; i < 8; i++) {
      const t = (dt - i * 0.04) / 0.72
      if (t >= 0 && t < 1)
        star(s, rx + Math.sin(i * 2.7 + t * 3) * 26, b.y - 12 - i * 9 - 36 * t, Math.round(5 * Math.sin(t * Math.PI)))
    }
  } else if (dt > 0.36) dust(s, rx, b.y, (dt - 0.36) / 0.64)
}

// A low rolling cloud splits at the point of impact. Join the outlines
// before filling each bank, then flick a few chips above the leading edge.
function dust(s: Surface, x: number, y: number, t: number) {
  const swell = Math.sin(Math.PI * t)
  for (const d of [-1, 1]) {
    const cx = x + d * (13 + 24 * t)
    const cy = y - 5 - 10 * t - (d === 1 ? 4 * t : 0)
    const r = Math.round((10 + d) * swell)
    if (!r) continue
    for (const k of [1, 0]) {
      const c = k ? K : P
      s.oval(cx, cy, r + 3 + k, r + k, c)
      s.oval(cx + d * r, cy + 2, Math.ceil(0.7 * r) + k, Math.ceil(0.65 * r) + k, c)
      s.oval(cx - d * r, cy + 4, r + 3 + k, Math.ceil(0.55 * r) + k, c)
    }
    if (r > 5) {
      s.line(K, cx - 4 * d, cy - 2, cx - 2 * d, cy - 5, cx + 2 * d, cy - 5)
      s.line(K, cx + d * r, cy + 5, cx + d * (r + 3), cy + 3)
    }
    for (const j of [0, 1, 2]) {
      const u = cx + d * (10 + j * 7) * t
      const v = y - 3 - (19 + 9 * j) * swell
      s.shape(P, u - 2, v, u, v - 3, u + 2, v - 2, u, v + 1)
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
      const p = project(file(sq) + u, row(sq) + v, s)
      return [p.x, p.y]
    })
    s.line(j === 1 ? P : K, ...points)
  }
}

export function projectedCorners(sq: Square, inset = 0.075, area: Extent = classic) {
  const far = 1 - inset
  return [[inset, inset], [far, inset], [far, far], [inset, far]]
    .map(([u, v]) => project(file(sq) + u, row(sq) + v, area))
}

export class Scene extends Surface {
  ids: Int16Array
  private ground?: Surface
  constructor(width = W, height = H) {
    super(width, height)
    this.ids = new Int16Array(width * height)
  }

  // Save a second buffer for picking. A click on a plume can be two ranks
  // above the soldier's feet. The white keyline is outside its hit area.
  private draw(f: Figure, pickable = true) {
    if (f.fall === 1) return
    const art = cel(f)
    const width = art.width,
      pixels = art.bits
    if (f.spin) {
      this.tumble(f, art)
      return
    }
    // Preserve the full height of a cel, including single-pixel features
    // like eyes. Perspective squeezes its width with distance.
    const top = baseline(f)
    const left = Math.round(f.x)
    const dx = (i: number) => Math.round(i / f.scale)
    for (let j = -101; j < 3; j++) {
      const offset = (100 + j) * width + 40
      const above = (99 + j) * width + 40
      const below = (101 + j) * width + 40
      for (let i = Math.ceil(-39 * f.scale); i < 54 * f.scale; i++) {
        const col = dx(i),
          x = left + i * f.sign,
          y = top + j - (j < -60 ? f.parapet ?? 0 : 0)
        if (x < 0 || x >= this.width || y < 22 || y >= this.height) continue
        // Enchantment eats away at the sprite from the ground up.
        if (f.fall && -j + ((x * 7 + y * 3) & 15) < f.fall * 116) continue
        const color = pixels[offset + col] ?? CLEAR,
          dest = y * this.width + x
        const l = pixels[offset + dx(i - 1)] ?? CLEAR,
          r = pixels[offset + dx(i + 1)] ?? CLEAR
        const a = pixels[above + col] ?? CLEAR,
          b = pixels[below + col] ?? CLEAR
        if (color !== CLEAR) {
          this.bits[dest] = l === CLEAR || r === CLEAR || a === CLEAR || b === CLEAR ? K : stipple(color, i, j)
          if (pickable) this.ids[dest] = f.sq
        } else if (
          l !== CLEAR || r !== CLEAR || a !== CLEAR || b !== CLEAR ||
          pixels[above + dx(i - 1)] < CLEAR || pixels[above + dx(i + 1)] < CLEAR ||
          pixels[below + dx(i - 1)] < CLEAR || pixels[below + dx(i + 1)] < CLEAR
        ) this.bits[dest] = P
      }
    }
  }

  private tumble(f: Figure, art: Surface) {
    const cos = Math.cos(f.spin),
      sin = Math.sin(f.spin)
    const cx = Math.round(f.x),
      cy = Math.round(f.y - 45 - f.lift)
    const ink = (i: number, j: number) => {
      const u = 40 + Math.round((f.sign * (cos * i + sin * j)) / f.scale)
      const v = 55 + Math.round(cos * j - sin * i)
      return u < 0 || u >= art.width || v < 0 || v >= art.height ? CLEAR : art.bits[u + art.width * v]
    }
    for (let j = -67; j <= 67; j++) {
      const y = cy + j
      if (y < 22 || y >= this.height) continue
      for (let i = -67; i <= 67; i++) {
        const x = cx + i
        if (x < 0 || x >= this.width) continue
        const pixel = ink(i, j)
        if (pixel !== CLEAR) {
          this.dot(x, y, stipple(pixel, i, j))
          this.ids[y * this.width + x] = f.sq
        } else if (
          ink(i - 1, j) !== CLEAR ||
          ink(i + 1, j) !== CLEAR ||
          ink(i, j - 1) !== CLEAR ||
          ink(i, j + 1) !== CLEAR
        )
          this.dot(x, y, P)
      }
    }
  }

  paint(game: Game, cursor = false, seq?: Sequence, elapsed = 0, drag?: DragPreview) {
    this.ids.fill(-1)
    if (game.flat) {
      drawFlat(this, game, cursor, seq, elapsed, drag)
      return this
    }
    this.ground ??= this.width === W && this.height === H ? ground : courtyard(this.width, this.height)
    this.bits.set(this.ground.bits)
    const m = seq && sample(seq, elapsed)
    const moving = seq && m && m.phase !== 'done'
    const board = moving ? game.history.at(-1)!.pos.board : game.pos.board
    const men = Array.from(board, ([sq, piece]) => stand(sq, piece, game.flip, this))
    let actor: Figure | undefined, victim: Figure | undefined
    if (moving) {
      const find = (sq: Square) => men.find((f) => f.sq === sq)!
      actor = find(seq.actor.from)
      march(actor, seq.actor.to, game.flip, m, this)
      if (seq.rook) march(find(seq.rook.from), seq.rook.to, game.flip, m, this)
      if (seq.duel) {
        victim = find(seq.victim!)
        duel(actor, victim, m, game.flip, stand(seq.actor.to, actor.piece, game.flip, this), this.width)
      }
    }
    // Keep the striking hand visible as it crosses the defender.
    const layer = (f: Figure) => (f === actor && f.strike ? 2 : Number(f.active))
    men.sort((a, b) => layer(a) - layer(b) || a.y - b.y)
    for (const f of men) {
      if (f.sq === drag?.from) continue
      // A short contact shadow and a foreshortened cast of the moving figure.
      if (f.fall === 1) continue
      const r = Math.round((f.piece.role === 'pawn' ? 15 : 22) * f.scale)
      if (f.lift < 5)
        for (let j = -3; j <= 3; j++)
          for (let i = -r; i <= r; i++) {
            if ((i * i) / (r * r) + (j * j) / 10 < 1 && (j + i + 48) % 3 !== 1) this.dot(f.x + i, f.y + j)
          }
      if (f.fall) continue
      const celArt = cel(f)
      // Pull the cast inward, particularly under the broad horse.
      const castScale = f.scale * (f.piece.role === 'knight' ? 0.64 : 0.86)
      for (let j = 0; j < 3; j++) {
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
    const options = selected === undefined ? [] : game.destinations(selected)
    if (game.premove) {
      for (const sq of [game.premove.from, game.premove.to]) highlight(this, orient(sq, game.flip), 0.23)
    }
    if (selected !== undefined) highlight(this, orient(selected, game.flip), 0.03)
    if (cursor && !moving) highlight(this, orient(game.cursor, game.flip), 0.13)
    for (const f of men) if (f.sq !== drag?.from) this.draw(f)
    if (actor && victim && m) effect(this, actor, victim, m)
    if (game.premove) {
      for (const sq of [game.premove.from, game.premove.to])
        brackets(this, projectedCorners(orient(sq, game.flip), undefined, this), sq === game.premove.to ? 0.42 : 0.22)
    }
    for (const sq of options) {
      const screenSquare = orient(sq, game.flip)
      if (selected !== undefined && game.isCapture(selected, sq)) {
        brackets(this, projectedCorners(screenSquare, undefined, this), drag?.target === sq ? 0.42 : 0.26)
      } else {
        const { x, y, size } = center(screenSquare, this)
        const r = Math.round(size / 9)
        this.oval(x, y, r + 2, r + 1, P, K)
        this.oval(x, y, r - 1, r - 2, K)
      }
    }
    if (drag) {
      const lifted = men.find((f) => f.sq === drag.from)
      if (lifted) this.draw({ ...lifted, x: lifted.x + drag.dx, y: lifted.y + drag.dy }, false)
    }
    return this
  }
}
