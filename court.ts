import { Surface, K, P, MID, LIGHT, TWILL } from './ink.ts'
import { W, H, project } from './projection.ts'

// A narrow plinth below courses of dressed stone. The light pavements
// and stepped moulding keep the strongest blacks on the figures and board.
function wall(s: Surface) {
  const W = s.width
  s.bits.fill(P)
  for (let j = 0; j < 5; j++) {
    const y = 26 + j * 10
    s.rect(0, y, W, 1)
    s.rect(0, y + 1, W, 1, MID)
    s.rect(0, y + 2, W, 2, LIGHT)
    for (let x = 40 + (j % 2) * 70; x < W; x += 140) s.line(LIGHT, x, y + 3, x, y + 9)
  }
  for (const y of [74, 80]) {
    s.rect(0, y, W, 1)
    s.rect(0, y + 2, W, 3, LIGHT)
    s.rect(0, y + 5, W, 1, MID)
    s.rect(0, y + 6, W, 1)
  }
}

function floor(s: Surface, u: number, v: number, span: number, c: number) {
  const points = [
    [u, v],
    [u + span, v],
    [u + span, v + span],
    [u, v + span],
  ].flatMap(([a, b]) => {
    const { x, y } = project(a, b, s)
    return [Math.round(x), Math.round(y)]
  })
  s.shape(c, ...points)
}

export function courtyard(width = W, height = H) {
  const s = new Surface(width, height)
  wall(s)
  // A double black rule around the outer paving.
  for (const side of [-1, 1]) {
    const x = (v: number) => project(4 + side * 5.5, v, s).x
    const y = project(0, -1.5, s).y
    s.line(K, x(-1.5) - 4 * side, y - 4, x(8), height)
    s.line(K, x(-1.5) + 4 * side, y - 4, x(8) + 4 * side, height)
    s.line(K, x(-1.5) + 4 * side, y - 4, width / 2, y - 4)
  }
  // Inlay around the playing field shares the board's vanishing point.
  for (let j = -3; j <= 16; j++) {
    for (let i = -3; i <= 18; i++) {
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
