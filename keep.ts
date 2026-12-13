import { K, P, type Surface } from './ink.ts'
import { tone, orb, limb } from './model.ts'
import type { Pose } from './sprites.ts'

function offset(x: number, y: number, d = 1) {
  return (...xy: number[]) => xy.map((n, i) => (i % 2 ? y + n : x + d * n))
}

// The lion knocker on the reverse opens its eyes and comes to life.
function lion(s: Surface, black: boolean, awake: number, rise: number) {
  const x = 35 + Math.round(6 * awake),
    y = 63 - Math.round(10 * awake) - rise
  const mane = black ? K : tone(0.62)
  const r = 11 + Math.round(awake * 4)
  const half = (d: number) => offset(x, y, d)
  s.oval(x, y, r + 3, r + 3, mane, K)
  for (const d of [-1, 1]) {
    const at = half(d)
    for (let j = 0; j < 3; j++) {
      s.shape(mane, ...at(5, -8 + j * 5, r + 3, -8 + j * 6, r, 2 + j * 5, 6, 4 + j * 4))
      s.line(P, ...at(8, -6 + j * 5, r, -5 + j * 6, r - 1, -2 + j * 6))
    }
    orb(s, x + d * 10, y - 8, 4, 4, false)
    s.oval(x + d * 10, y - 8, 2, 2, K)
  }
  s.oval(x, y - 2, 10, 10, black ? tone(0.66) : P, K)
  s.line(K, x - 5, y - 9, x, y - 7, x + 5, y - 9)
  for (const d of [-1, 1]) {
    const at = half(d)
    s.poly(K, ...at(2, -3, 10, -7, 8, -2, 5, -1, 2, -1))
    s.line(P, ...at(4, -3, 7, -4))
    if (awake) s.line(P, ...at(3, -2, 7, -3))
    s.dot(x + d * 5, y - 3, K)
    s.line(K, ...at(1, -4, 5, -6, 7, -6))
    s.line(K, ...at(8, 0, 6, 2, 6, 5))
  }
  s.oval(x, y + 5, 8, 6 + Math.round(5 * awake), K)
  if (awake) {
    const lower = y + 10 + Math.round(6 * awake)
    for (const i of [-5, 5]) s.poly(P, x + i - 1, y + 6, x + i + 2, y + 6, x + i, lower - 3)
    s.line(P, x - 4, lower - 2, x, lower - 3, x + 4, lower - 2)
    s.line(P, x - 6, lower - 2, x - 4, lower, x + 4, lower, x + 6, lower - 2)
  } else {
    for (const [rad, ink] of [
      [7, K],
      [6, P],
      [4, K],
    ])
      s.oval(x, y + 10, rad, rad, ink)
  }
  for (const d of [-1, 1]) {
    s.oval(x + 4 * d, y + 3, 4, 3, P, K)
    s.dot(x + 6 * d, y + 3, K)
  }
  s.oval(x, y + 1, 3, 2, K)
  s.line(P, x - 1, y, x + 1, y)
  s.line(K, x, y + 3, x, y + 5)
}

// A bevel at the top, a shadow along the side and a chamfer on each corner.
function block(s: Surface, x: number, y: number, r: number, h: number, black: boolean) {
  const at = offset(x, y)
  s.shape(black ? K : P, ...at(-r, 3 - h, 3 - r, -h, r - 2, -h, r, 3 - h, r, h - 3, r - 3, h, 2 - r, h, -r, h - 2))
  s.poly(
    black ? tone(0.19) : tone(0.49),
    ...at(r - 4, 4 - h, r - 1, 3 - h, r - 1, h - 3, r - 3, h - 1, 3 - r, h - 1, 5 - r, h - 4, r - 4, h - 4),
  )
  s.line(P, ...at(1 - r, h - 3, 1 - r, 3 - h, 4 - r, 1 - h, r - 3, 1 - h))
  s.line(black ? tone(0.55) : K, ...at(3 - r, 4 - h, r - 4, 4 - h, r - 1, 2 - h))
}

function limbs(s: Surface, { black, step, strike }: Pose, a: number, rise: number) {
  const trim = black ? P : K
  for (const d of [-1, 1]) {
    const walk = step * d * a
    const knee = 40 + d * (10 + 3 * a) + walk * 2
    const x = knee + 4 * walk + 5 * d * strike
    const y = 100 - Math.round(Math.max(0, walk) * 10 * a)
    const hip = 99 - 27 * a - rise
    limb(s, 40 + d * 9, hip - 3, 9, knee, y - 14, 8, black)
    block(s, knee, y - 16, 8, 7, black)
    s.line(trim, knee - 4, y - 16, knee, y - 13, knee + 4, y - 16)
    block(s, x, y - 6, 10, 6, black)
    s.line(trim, x - 7, y - 3, x + 7, y - 3)
    const hit = d === 1 ? strike : 0
    const arm = 40 + d * (13 + 11 * a),
      shoulder = 55 - rise
    const elbow = arm + d * 4 + 8 * hit,
      bend = shoulder + 16 - 18 * hit
    const fist = arm + step * 5 * (1 - hit) + 18 * hit
    const z = bend + 11 - 6 * hit - 30 * Math.sin(Math.PI * hit) - Math.max(0, -walk) * 10
    limb(s, arm, shoulder, 7, elbow, bend, 6, true)
    block(s, arm, shoulder, 9, 9, black)
    orb(s, arm + 2 * d, shoulder, 3, 3, black)
    limb(s, elbow, bend, 7, fist, z, 8, black)
    block(s, fist, z, 9, 8, black)
    for (let i = -5; i <= 3; i += 4) s.line(trim, fist + i, z - 2, fist + i, z + 4)
    orb(s, fist - 6 * d, z - 2, 3, 4, black)
  }
}

export function tower(s: Surface, p: Pose) {
  const { black, back, awake = 0, step, strike } = p
  const stone = black ? tone(0.1) : P
  const bevel = black ? tone(0.69) : P
  const shade = black ? tone(0.06) : tone(0.69)
  const joint = black ? tone(0.6) : K
  // The lower courses separate into legs as the parapet heaves up.
  const rows = 8 - Math.round(4 * awake)
  const rise = Math.round(awake * (8 - 3 * strike - 2 * Math.abs(step)))
  if (awake) limbs(s, p, awake, rise)

  // Each course tapers towards the parapet. The right wall recedes into shade.
  for (let i = 0; i < rows; i++) {
    const y = 44 - rise + i * 7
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

  if (!back && !awake) entrance(s, bevel, joint, black)
  // Overhanging parapet and corbels. Compress them under the impact.
  const y = 33 - rise
  s.shape(black ? K : tone(0.25), 18, y + 1, 61, y - 4, 57, y + 8, 48, y + 15, 22, y + 15)
  for (const x of [19, 29, 39, 48]) {
    s.shape(bevel, x, y + 6, x + 6, y + 6, x + 5, y + 13, x + 2, y + 13)
    s.line(P, x + 1, y + 8, x + 2, y + 12)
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
  if (back || awake) lion(s, black, awake, rise)
}

function entrance(s: Surface, bevel: number, joint: number, black: boolean) {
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

  // Arch over the portcullis.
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
  const gate = 95
  // These four bars survive sampling at every rank.
  for (const x of [29, 33, 38, 42]) {
    s.rect(x, 77, 1, gate - 76, P)
    s.line(P, x - 1, gate, x, gate + 2, x + 1, gate)
  }
  for (let y = gate - 3; y > 76; y -= 6) s.rect(29, y, 14, 1, P)
}
