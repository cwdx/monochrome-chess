import { Surface, K, P, MID, DARK, LIGHT, HATCH, TWILL } from './ink.ts'
import { W, H, project } from './projection.ts'

// Ink the coursed limestone once. Offsets and chips are repeatable across frames.
function wall(s: Surface) {
  let seed = 32
  const roll = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  s.bits.fill(P)
  for (let y = 18; y < 130; y += 13) {
    for (let x = -roll(26); x < W;) {
      const w = 24 + roll(19)
      s.rect(x, y, w, 13, MID)
      s.rect(x + 1, y, w - 1, 12, P)
      s.rect(x + 2, y + 1, 1 + roll(3), 9, LIGHT)
      s.poly(LIGHT, x + 4, y + 1, x + w - 6, y + 1, x + 4, y + 5)
      s.line(P, x + 1, y + 1, x + w - 3, y + 1)
      for (let j = 0; j < 2; j++) s.dot(x + 3 + roll(w - 7), y + 3 + roll(8))
      s.line(K, x + w - 1, y + 10, x + w - 3, y + 12)
      x += w
    }
  }
  s.rect(0, 22, W, 6, K)
  s.rect(0, 23, W, 3, P)
  s.rect(0, 26, W, 1, MID)
  for (let i = 0; i < 3; i++) {
    const y = 79 + i * 8
    s.rect(0, y, W, 8, K)
    s.rect(0, y, W, 6, P)
    s.rect(0, y + 3, W, 3, i === 2 ? MID : LIGHT)
    for (let x = (i % 2) * 30; x < W; x += 61) s.line(K, x, y, x - 2, y + 5)
  }
}

function turret(s: Surface, x: number) {
  // Engaged columns, capitals, and the shadow cast by the lintel.
  for (const dx of [-21, 21]) {
    const l = x + dx
    s.rect(l - 7, 24, 16, 75, K)
    s.rect(l - 6, 24, 11, 72, P)
    s.rect(l - 4, 24, 4, 72, LIGHT)
    s.rect(l + 2, 24, 3, 72, MID)
    for (let y = 35; y < 93; y += 16) s.line(K, l - 6, y, l + 4, y)
    for (const y of [24, 89, 96]) {
      s.rect(l - 10, y, 21, 7, K)
      s.rect(l - 9, y + 1, 19, 4, P)
      s.rect(l - 9, y + 3, 19, 2, MID)
    }
  }
  s.rect(x - 13, 24, 27, 66, K)
  s.rect(x - 12, 25, 24, 62, HATCH)
  s.shape(K, x - 9, 83, x - 9, 44, x - 6, 37, x, 31, x + 6, 37, x + 9, 44, x + 9, 83)
  // Leaded glass and tracery. The same sun and moon overlook the flat board.
  for (let i = -7; i <= 7; i++)
    for (let y = 48; y <= 81; y++) {
      if ((i + y) % 9 === 0 || (i - y) % 9 === 0) s.dot(x + i, y, P)
    }
  s.rect(x - 1, 43, 3, 40)
  s.rect(x, 47, 1, 36, P)
  s.oval(x, 44, 7, 8, K)
  s.oval(x, 44, 5, 6, P)
  s.oval(x, 44, 4, 5, K)
  if (x < W / 2) {
    s.oval(x, 44, 2, 2, P)
    for (const d of [-1, 1]) {
      s.dot(x, 44 + d * 4, P)
      s.dot(x + d * 3, 44, P)
    }
  } else {
    s.oval(x, 44, 3, 3, P)
    s.oval(x - 2, 43, 3, 3, K)
  }
  for (const d of [-1, 1]) s.line(P, x, 29, x + 7 * d, 37, x + 10 * d, 44, x + 10 * d, 83)
}

function pennon(s: Surface, x: number) {
  s.line(K, x - 22, 31, x + 20, 31)
  s.line(K, x - 22, 32, x + 20, 32)
  for (const dx of [-21, 21]) s.oval(x + dx, 31, 2, 2, P, K)
  s.poly(K, x - 14, 31, x + 16, 31, x + 16, 77, x + 1, 92, x - 14, 77)
  s.line(P, x - 12, 32, x - 12, 75, x, 87, x + 12, 75, x + 12, 32)
  s.rect(x - 9, 34, 3, 41, HATCH)
  s.rect(x + 8, 34, 2, 41, DARK)
  s.line(P, x - 12, 38, x + 12, 38)
  for (let i = -9; i < 12; i += 6) s.rect(x + i, 32, 2, 4, P)
  // A crown over an arched keep, embroidered on the pennon.
  s.poly(P, x - 9, 46, x - 4, 50, x, 43, x + 4, 50, x + 9, 46, x + 6, 54, x - 6, 54)
  s.rect(x - 6, 56, 13, 1, P)
  for (let i = -1; i <= 1; i++) s.oval(x + 9 * i, i === 0 ? 43 : 45, 1, 1, P)
  s.rect(x - 7, 59, 15, 5, P)
  s.rect(x - 4, 59, 3, 3)
  s.rect(x + 2, 59, 3, 3)
  s.rect(x - 5, 65, 11, 7, P)
  s.rect(x - 7, 71, 15, 2, P)
  s.oval(x, 70, 2, 2, K)
  s.rect(x - 2, 70, 5, 3)
  s.line(P, x - 5, 77, x, 81, x + 5, 77)
  s.dot(x, 77, P)
}

function pavement(s: Surface) {
  let seed = 820
  const roll = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  for (let j = -1; j <= 16; j++) {
    for (let i = -5; i <= 20; i++) {
      const u = i / 2,
        v = j / 2
      if (i >= 0 && i < 16 && j >= 0 && j < 16) continue
      const a = project(u, v),
        b = project(u + 0.5, v + 0.5)
      const p = project(u, v + 0.5),
        q = project(u + 0.5, v)
      const c = (i + j) % 2 ? LIGHT : P
      floor(s, u, v, 0.5, c)
      // A chipped bevel along the shaded edge of each flagstone.
      s.line(MID, a.x + 1, a.y + 1, q.x - 2, q.y + 1)
      s.line(MID, a.x + 1, a.y + 1, p.x + 1, p.y - 1)
      s.line(P, p.x + 2, p.y - 1, b.x - 2, b.y - 1)
      s.line(P, q.x - 1, q.y + 2, b.x - 1, b.y - 2)
      const chip = roll(4)
      s.poly(MID, p.x, p.y - chip, p.x, p.y, p.x + chip + 2, p.y)
      for (let i = 0; i < 2; i++) {
        const spot = project(u + 0.1 + roll(30) / 100, v + 0.1 + roll(30) / 100)
        s.dot(spot.x, spot.y)
      }
    }
  }
  // Drop edge. Keep all courses on the same vanishing point.
  for (const d of [-1, 1]) {
    const x = 4 + d * 4.15
    const a = project(x, -0.15),
      b = project(x, 8.15)
    s.poly(MID, a.x, a.y, b.x, b.y, b.x + 7, b.y + 6, a.x + 4, a.y + 3)
    s.poly(K, a.x, a.y, b.x, b.y, b.x, b.y + 5, a.x, a.y + 3)
  }
  const a = project(-0.15, 8.15),
    b = project(8.15, 8.15)
  s.rect(a.x, a.y, b.x - a.x, 8, MID)
  s.rect(a.x, a.y, b.x - a.x, 6, K)
  for (let x = a.x + 1; x < b.x - 1; x += 4) s.line(P, x, a.y + 2, x + 1, a.y + 3)
}

export function floor(s: Surface, u: number, v: number, span: number, c: number) {
  const points = [
    [u, v],
    [u + span, v],
    [u + span, v + span],
    [u, v + span],
  ].flatMap(([a, b]) => {
    const { x, y } = project(a, b)
    return [Math.round(x), Math.round(y)]
  })
  s.shape(c, ...points)
}

export function courtyard() {
  const s = new Surface(W, H)
  wall(s)
  for (const x of [34, W - 35]) turret(s, x)
  for (const x of [78, W - 79]) pennon(s, x)
  pavement(s)
  for (const [n, c] of [
    [0.15, K],
    [0.115, P],
    [0.09, K],
    [0.07, P],
    [0.043, K],
    [0, P],
  ])
    floor(s, -n, -n, 8 + 2 * n, c)
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      floor(s, i, j, 1, (i + j) & 1 ? TWILL : P)
    }
  }
  return s
}
