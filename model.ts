import { K, P, Surface } from './ink.ts'

// Retain values only on the acetate. Screen each pixel at its final size:
// reducing an already stippled cel breaks thin highlights and causes moiré.
export function tone(value: number) {
  return value <= 0 ? K : value >= 1 ? P : 8 + Math.round(240 * value)
}

export const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

export function stipple(ink: number, x: number, y: number) {
  if (ink <= P) return ink
  return ink - 8 > 15 * (bayer[(y & 3) * 4 + (x & 3)] + 0.5) ? P : K
}

// A lamp above the left shoulder lights plate, silk and polished stone.
// Reserve paper for the lit face on white, and a narrow glint on black.
function enamel(u: number, v: number, black: boolean) {
  const z = Math.sqrt(Math.max(0, 1 - u * u - v * v))
  const light = 0.71 * z - 0.52 * u - 0.47 * v
  if (z < 0.39 && light < 0.15) return black ? tone(0.38) : tone(0.84)
  if (black) return light > 0.94 ? P : tone((light - 0.42) * 1.14)
  return tone(0.61 + 1.16 * light)
}

export function orb(s: Surface, x: number, y: number, rx: number, ry: number, black: boolean, edge = true) {
  for (let j = -ry; j <= ry; j++) {
    const v = j / (ry + 0.45)
    const span = Math.floor((rx + 0.45) * Math.sqrt(1 - v * v))
    for (let i = -span; i <= span; i++) {
      const rim = edge && (i / (rx - 0.5)) ** 2 + (j / (ry - 0.5)) ** 2 >= 1
      s.dot(x + i, y + j, rim ? K : enamel(i / (rx + 0.45), v, black))
    }
  }
}

export function limb(
  s: Surface,
  ax: number,
  ay: number,
  a: number,
  bx: number,
  by: number,
  b: number,
  black: boolean,
) {
  const dx = bx - ax,
    dy = by - ay
  const len = dx * dx + dy * dy || 1
  for (let y = Math.floor(Math.min(ay - a, by - b)); y <= Math.max(ay + a, by + b); y++) {
    for (let x = Math.floor(Math.min(ax - a, bx - b)); x <= Math.max(ax + a, bx + b); x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len))
      const r = a + t * (b - a) + 0.35
      const u = x - ax - t * dx,
        v = y - ay - t * dy
      const d = u * u + v * v
      if (d <= r * r) s.dot(x, y, d > (r - 1) ** 2 ? K : enamel(u / r, v / r, black))
    }
  }
}
