import { Surface, K, P, MID, LIGHT, TWILL } from './ink.ts'
import { W, H, project } from './projection.ts'

// Shallow courses of ashlar. The long horizontal lines leave the silhouette
// of each distant figure intact, with just the step below it in heavy shade.
function wall(s: Surface) {
  s.bits.fill(P)
  for (let j = 0; j < 4; j++) {
    const y = 25 + j * 15
    s.rect(0, y, W, 1, MID)
    s.rect(0, y + 1, W, 1, LIGHT)
    for (let x = j % 2 ? 46 : 0; x < W; x += 92) {
      s.line(MID, x, y + 2, x, y + 14)
      s.line(K, x - 1, y + 13, x - 2, y + 14)
    }
  }
  for (const y of [84, 94, 104]) {
    s.rect(0, y, W, 1)
    s.rect(0, y + 4, W, 2, LIGHT)
    s.rect(0, y + 6, W, 2, MID)
    s.rect(0, y + 8, W, 1)
  }
}

function floor(s: Surface, u: number, v: number, span: number, c: number) {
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
  // Inlay around the playing field shares the board's vanishing point.
  for (let j = -1; j <= 16; j++) {
    for (let i = -5; i <= 20; i++) {
      if (i >= 0 && i < 16 && j >= 0 && j < 16) continue
      floor(s, i / 2, j / 2, 0.5, (i + j) % 2 ? LIGHT : P)
    }
  }
  for (const [n, color] of [
    [0.09, K],
    [0.045, P],
  ])
    floor(s, -n, -n, 8 + 2 * n, color)
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) floor(s, i, j, 1, (i + j) & 1 ? TWILL : P)
  return s
}
