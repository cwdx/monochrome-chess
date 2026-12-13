import { K, P, type Surface } from './ink.ts'
import { tone } from './model.ts'
import type { Pose } from './sprites.ts'

export function tower(s: Surface, { black, strike }: Pose) {
  const stone = black ? tone(0.1) : P
  const bevel = black ? tone(0.69) : P
  const shade = black ? tone(0.06) : tone(0.69)
  const joint = black ? tone(0.6) : K
  const drop = Math.round(strike * 6)

  // Each course tapers towards the parapet. The right wall recedes into shade.
  for (let i = 0; i < 8; i++) {
    const y = 44 + i * 7
    const left = 22 - Math.floor(i * 0.75)
    const corner = 49 + Math.floor(i * 0.5)
    const rear = 58 + Math.floor(i * 0.75)
    s.shape(shade, corner, y, rear, y - 4, rear, y + 3, corner, y + 7)
    s.line(black ? tone(0.36) : K, corner, y, rear, y - 4)
    s.rect(corner + 1, y + 1, 1, 6, bevel)
    s.rect(left, y, corner - left + 1, 8)
    s.rect(left + 1, y + 1, corner - left - 1, 6, stone)
    s.rect(left + 1, y + 1, corner - left - 1, 1, bevel)
    s.rect(left + 1, y + 1, 1, 6, P)
    if (!black) s.rect(corner - 2, y + 1, 2, 6, tone(0.68))
    for (let x = left + 6 + (i % 2) * 6; x < corner - 2; x += 12) {
      s.rect(x, y + 1, 1, 6, K)
      if (black) s.rect(x + 1, y + 1, 1, 5, tone(0.51))
    }
  }

  // Paired lancets under one hood mould.
  s.shape(joint, 27, 64, 27, 55, 31, 51, 35, 49, 39, 51, 43, 55, 43, 64)
  s.shape(bevel, 28, 62, 28, 56, 31, 52, 35, 50, 39, 52, 42, 56, 42, 62)
  s.oval(35, 53, 1, 1, K)
  for (const x of [32, 38]) {
    s.oval(x, 57, 2, 2, K)
    s.rect(x - 2, 57, 5, 6, K)
    s.line(P, x + 2, 56, x + 2, 61)
  }
  s.rect(26, 63, 19, 2, K)
  s.rect(26, 63, 18, 1, P)
  s.rect(52, 52, 4, 9, K)
  s.line(bevel, 55, 52, 55, 59, 52, 60)

  // Arch cut into the stone. The portcullis pulls up as the tower lands.
  s.oval(35, 81, 13, 15, K)
  s.oval(35, 81, 11, 13, bevel)
  s.rect(22, 81, 27, 19, K)
  s.rect(24, 81, 23, 18, bevel)
  for (let i = 1; i < 8; i++) {
    const a = (i * Math.PI) / 8
    s.line(K, 35 + 7 * Math.cos(a), 81 - 9 * Math.sin(a), 35 + 12 * Math.cos(a), 81 - 14 * Math.sin(a))
  }
  for (const y of [81, 87, 93]) s.rect(23, y, 25, 1, K)
  s.shape(P, 32, 66, 38, 66, 37, 75, 33, 75)
  s.oval(35, 81, 8, 9, K)
  s.rect(27, 81, 17, 19)
  s.line(P, 44, 98, 44, 81, 43, 77, 40, 74)
  if (black) s.line(P, 26, 98, 26, 81, 28, 76, 31, 73)
  const gate = 95 - drop * 3
  // These four bars survive sampling at every rank.
  for (const x of [29, 33, 38, 42]) {
    s.rect(x, 77, 1, gate - 76, P)
    s.line(P, x - 1, gate, x, gate + 2, x + 1, gate)
  }
  for (let y = gate - 3; y > 76; y -= 6) s.rect(29, y, 14, 1, P)

  // Overhanging parapet and corbels. Compress them under the impact.
  const y = 33 + Math.round(drop / 2)
  s.shape(black ? K : tone(0.25), 18, y + 1, 61, y - 4, 57, 41, 48, 48, 22, 48)
  for (const x of [19, 29, 39, 48]) {
    s.shape(bevel, x, y + 6, x + 6, y + 6, x + 5, 46, x + 2, 46)
    s.line(P, x + 1, y + 8, x + 2, 45)
  }
  const merlon = (x: number, t: number, c: number) => {
    s.shape(shade, x + 7, t, x + 10, t - 3, x + 10, t + 7, x + 7, t + 10)
    s.shape(P, x, t, x + 3, t - 3, x + 10, t - 3, x + 7, t)
    s.shape(c, x, t, x + 7, t, x + 7, t + 10, x, t + 10)
    s.line(P, x + 1, t + 9, x + 1, t + 1, x + 6, t + 1)
    s.rect(x + 6, t + 1, 1, 9, shade)
    s.rect(x + 2, t - 2, 6, 2, P)
  }
  s.shape(shade, 17, y - 1, 26, y - 7, 60, y - 7, 60, y - 2, 52, y + 6, 17, y + 6)
  for (const x of [23, 37, 51]) merlon(x, y - 18, shade)
  s.shape(black ? K : tone(0.44), 20, y - 2, 27, y - 8, 58, y - 8, 50, y)
  s.line(P, 19, y - 1, 26, y - 7, 57, y - 7)
  s.shape(shade, 51, y, 61, y - 8, 61, y, 51, y + 8)
  s.rect(17, y, 35, 9)
  s.rect(18, y + 1, 33, 5, stone)
  s.rect(18, y + 1, 33, 1, P)
  for (const x of [24, 37, 49]) s.rect(x, y + 1, 1, 5, K)
  for (const x of [17, 30, 44]) merlon(x, y - 10, stone)
  s.line(P, 17, y + 6, 51, y + 6, 60, y - 1)
}
