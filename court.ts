import { Surface, K, P, MID, DARK, LIGHT, HATCH } from './ink.ts'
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
  // Heraldic lily.
  s.poly(P, x, 43, x + 4, 50, x, 62, x - 4, 50)
  for (const d of [-1, 1]) {
    s.poly(
      P,
      x + d,
      62,
      x + 5 * d,
      53,
      x + 8 * d,
      52,
      x + 10 * d,
      54,
      x + 10 * d,
      57,
      x + 7 * d,
      59,
      x + 7 * d,
      56,
      x + 5 * d,
      57,
      x + 3 * d,
      62,
    )
    s.line(P, x + 3 * d, 65, x + 4 * d, 67, x + 6 * d, 67)
  }
  s.rect(x - 5, 63, 11, 2, P)
  s.poly(P, x - 2, 67, x, 65, x + 2, 67, x, 72)
  s.oval(x, 78, 1, 1, P)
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
  for (let j = -1; j <= 16; j++) for (let i = -5; i < 21; i++) floor(s, i / 2, j / 2, 0.5, (i + j) % 2 ? LIGHT : P)
  for (const [n, c] of [
    [0.115, K],
    [0.085, P],
    [0.052, K],
    [0, P],
  ])
    floor(s, -n, -n, 8 + 2 * n, c)
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      const dark = (i + j) & 1
      floor(s, i, j, 1, dark ? HATCH : P)
      if (dark) {
        // Break the engraved lines into short tapered burin strokes.
        const a = project(i, j),
          b = project(i + 1, j + 1)
        for (let y = Math.ceil(a.y) + 1; y < b.y; y++) {
          const dy = (y - a.y) / (b.y - a.y)
          const left = a.x + (project(i, j + 1).x - a.x) * dy
          const right = b.x + (project(i + 1, j).x - b.x) * (1 - dy)
          for (let x = Math.ceil(left) + 1; x < right - 1; x++) {
            if ((x + y) % 4 === 0 && ((x + 1300 - y * 3) % 13 < 3 || (x + y) % 16 === 0)) s.dot(x, y)
          }
        }
      }
    }
  }
  return s
}
