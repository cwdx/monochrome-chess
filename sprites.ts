import type { Role } from 'chessops/types'
import { Surface, K, P, MID, DARK, LIGHT, HATCH } from './ink.ts'

// Original cels, drawn from the boots up. All register on (40,100).
// Front and back are separate from livery so either army can face the viewer.
export interface Pose {
  black: boolean
  back: boolean
  step: number
  strike: number
}

function plume(s: Surface, x: number, y: number, c: number) {
  s.shape(
    c,
    x,
    y,
    x - 4,
    y - 5,
    x - 4,
    y - 10,
    x - 1,
    y - 14,
    x + 5,
    y - 16,
    x + 10,
    y - 15,
    x + 14,
    y - 11,
    x + 15,
    y - 5,
    x + 12,
    y - 8,
    x + 12,
    y - 4,
    x + 9,
    y - 9,
    x + 6,
    y - 10,
    x + 3,
    y - 8,
    x + 3,
    y,
  )
  s.line(1 - c, x, y - 2, x - 1, y - 8, x + 1, y - 12, x + 5, y - 14, x + 8, y - 14)
  s.line(1 - c, x + 2, y - 9, x + 6, y - 12, x + 9, y - 11, x + 11, y - 9)
  s.rect(x - 2, y - 2, 6, 3, K)
  s.rect(x - 1, y - 1, 3, 1, P)
}

function helm(s: Surface, x: number, y: number, back: boolean, c: number) {
  s.oval(x, y, 9, 10, c, K)
  s.poly(MID, x + 4, y - 8, x + 8, y - 3, x + 8, y + 3, x + 4, y + 7, x + 1, y + 7, x + 4, y + 1)
  s.line(P, x - 7, y, x - 6, y - 4, x - 3, y - 7, x + 1, y - 8)
  s.line(K, x - 8, y + 3, x - 4, y + 5, x + 5, y + 5, x + 8, y + 3)
  if (back) {
    s.line(K, x - 7, y + 6, x - 5, y + 9, x + 5, y + 9, x + 7, y + 6)
    s.line(1 - c, x - 1, y - 8, x - 2, y + 2)
    for (const i of [-5, 0, 5]) s.dot(x + i, y + 7, 1 - c)
  } else {
    s.shape(K, x - 9, y - 1, x - 6, y - 3, x + 6, y - 3, x + 8, y - 1, x + 6, y + 7, x, y + 11, x - 6, y + 7)
    s.line(P, x - 8, y - 1, x - 2, y - 2, x + 4, y - 2, x + 7, y - 1)
    for (let i = -5; i <= 5; i += 2) s.line(P, x + i, y + 2, x + i, y + 7 - Math.abs(i) * 0.5)
    s.line(P, x - 5, y + 6, x, y + 9, x + 4, y + 7)
    s.oval(x + 7, y, 1, 1, P)
  }
}

function soldier(s: Surface, { black, back, step, strike }: Pose) {
  const c = black ? K : P,
    trim = 1 - c
  for (const d of [-1, 1]) {
    const x = 40 + 7 * d,
      y = 99 - Math.max(0, step * d) * 6
    s.shape(K, x - 5, 65, x + 5, 65, x + 4, 81, x + 2, 88, x - 3, 88, x - 5, 80)
    s.shape(c, x - 4, 81, x + 4, 81, x + 2, y - 5, x + 5, y - 2, x + 5, y, x - 5, y, x - 5, y - 2, x - 2, y - 5)
    s.line(trim, x - 2, 83, x - 1, y - 5, x - 3, y - 3)
    s.rect(x - 4, y - 2, 8, 1, MID)
    // Raised heel and pointed, articulated sabatons.
    s.shape(
      K,
      x - 3,
      y - 7,
      x + 3,
      y - 7,
      x + 6 * d,
      y - 4,
      x + 8 * d,
      y - 2,
      x + 8 * d,
      y,
      x - 4 * d,
      y,
      x - 4 * d,
      y - 4,
    )
    s.line(P, x - 2 * d, y - 5, x + 2 * d, y - 5, x + 5 * d, y - 2, x + 6 * d, y - 2)
    s.line(P, x - 3 * d, y - 2, x + 1 * d, y - 2)
    s.oval(x, 82, 4, 4, c, K)
    s.line(P, x - 2, 81, x, 79, x + 1, 79)
    s.line(LIGHT, x - 4, 76, x + 4, 76)
    s.line(trim, x + 3, 81, x + 2, 85, x - 2, 85)
    s.rect(x + 1, 87, 2, Math.max(1, y - 94), black ? P : MID)
  }
  s.shape(c, 29, 57, 51, 57, 54, 72, 47, 75, 33, 75, 26, 72)
  s.line(trim, 28, 70, 34, 73, 46, 73, 52, 70)
  for (let i = 0; i < 3; i++) s.line(K, 28, 65 + i * 3, 35, 67 + i * 3, 45, 67 + i * 3, 52, 65 + i * 3)
  s.shape(c, 34, 41, 46, 41, 54, 46, 50, 62, 44, 65, 36, 65, 30, 62, 26, 46)
  s.poly(black ? HATCH : LIGHT, 47, 45, 52, 47, 48, 61, 38, 62, 45, 57)
  s.line(P, 32, 47, 34, 56, 36, 58)
  s.poly(K, 29, 59, 36, 61, 44, 61, 51, 59, 50, 64, 43, 66, 37, 66, 30, 64)
  s.rect(37, 62, 6, 3, P)
  s.rect(38, 63, 3, 1, K)
  if (back) {
    s.poly(black ? DARK : MID, 31, 50, 37, 56, 45, 57, 49, 51, 48, 58, 40, 62, 33, 59)
    s.poly(trim, 39, 49, 41, 49, 40, 59)
    s.line(trim, 32, 56, 38, 59, 42, 59, 48, 56)
    s.line(K, 32, 50, 36, 54, 40, 55, 44, 54, 48, 50)
  } else {
    s.line(P, 32, 51, 35, 55, 40, 58, 45, 55, 48, 51)
    s.rect(39, 52, 2, 5, trim)
    s.rect(37, 53, 6, 1, trim)
  }
  // Elbow cops and articulated pauldrons.
  for (const d of [-1, 1]) {
    const x = 40 + 13 * d,
      y = d === 1 ? 62 - strike * 8 : 65 + step * 3
    const hand = x + 3 * d
    s.shape(c, x - 4, 47, x + 4, 47, hand + 3, y, hand - 3, y)
    s.oval(hand, y - 5, 4, 4, MID, K)
    s.oval(hand, y, 4, 5, c, K)
    s.rect(hand - 3, y - 1, 6, 2, MID)
    s.oval(x, 49, 6, 7, c, K)
    s.poly(MID, x + 2, 44, x + 5, 46, x + 5, 51, x, 54, x + 3, 49)
    s.line(P, x - 4, 48, x - 1, 44, x + 2, 44)
    s.line(trim, x - 4, 47, x - 2, 45, x + 2, 45)
    for (let i = 0; i < 2; i++) s.line(black ? P : K, x - 5, 50 + 3 * i, x, 52 + 3 * i, x + 5, 50 + 3 * i)
  }
  s.oval(40, 44, 11, 5, c, K)
  s.line(trim, 32, 44, 37, 47, 44, 47, 48, 44)
  const head = 40 + (back ? 2 : 0)
  plume(s, head, 27, trim)
  helm(s, head, 34, back, c)
  if (back) {
    s.line(trim, head - 8, 36, head - 5, 38, head + 4, 38, head + 8, 36)
    s.line(trim, head - 8, 40, head - 5, 42, head + 4, 42, head + 7, 40)
    s.poly(MID, head + 1, 26, head + 6, 29, head + 7, 34, head + 4, 37, head + 1, 37)
    s.line(P, head - 6, 32, head - 3, 29, head + 2, 28)
  }
  if (black) {
    s.poly(MID, 31, 49, 36, 52, 45, 52, 49, 49, 47, 56, 40, 59, 33, 56)
    s.line(P, 30, 53, 32, 57, 37, 59, 43, 59, 48, 57, 50, 53)
    s.line(P, 34, 63, 46, 63)
    s.line(P, 35, 28, 41, 26, 44, 27)
    s.line(P, 33, 33, 36, 32, 45, 32, 48, 34)
    s.line(P, 33, 38, 39, 42, 45, 40)
    s.rect(37, 51, 7, 2, P)
    s.rect(39, 49, 2, 7, P)
    s.line(P, 27, 68, 32, 70, 47, 70, 53, 68)
    for (const x of [33, 47]) {
      s.line(P, x - 4, 76, x + 4, 76)
      s.line(P, x - 3, 82, x - 3, 84, x + 2, 84)
      s.rect(x - 2, 87, 4, 2, MID)
      s.line(P, x - 2, 89, x - 2, 94, x - 4, 96, x, 96)
    }
    s.line(P, 32, 42, 37, 45, 43, 45, 48, 42)
    s.line(P, 32, 33, 35, 28, 41, 26, 44, 27)
    s.line(P, 32, 50, 35, 48, 45, 48, 48, 50)
  }
  // A small heater shield on the guard's left arm.
  const panel = (y: number) => y + Math.round(step * 2 - strike * 5)
  s.shape(
    K,
    16,
    panel(55),
    24,
    panel(51),
    32,
    panel(53),
    32,
    panel(66),
    29,
    panel(72),
    24,
    panel(76),
    18,
    panel(71),
    16,
    panel(65),
  )
  s.poly(
    c,
    18,
    panel(56),
    24,
    panel(53),
    30,
    panel(55),
    30,
    panel(66),
    28,
    panel(70),
    24,
    panel(73),
    20,
    panel(69),
    18,
    panel(64),
  )
  s.line(P, 18, panel(56), 24, panel(53), 30, panel(55), 30, panel(65))
  s.line(P, 19, panel(67), 24, panel(73), 28, panel(69))
  s.poly(trim, 18, panel(62), 24, panel(57), 30, panel(62), 30, panel(66), 24, panel(61), 18, panel(66))
  s.oval(24, panel(67), 1, 1, trim)
  // Guard's lance dips during the charge.
  const x = 58 + strike * 28,
    y = 11 + strike * 37 - step
  for (let i = -1; i <= 1; i++) s.line(i === 0 ? P : K, 58 + i - strike * 17, 91 - strike * 27, x + i, y)
  s.shape(P, x - 4, y + 3, x + strike * 6, y - 9 + strike * 4, x + 4, y + 3, x, y + 7)
  s.poly(K, x + strike * 6, y - 8 + strike * 4, x + 3, y + 3, x, y + 6)
  s.oval(57, 62 - strike * 8, 3, 3, c, K)
  s.line(trim, 55, 61 - strike * 8, 58, 61 - strike * 8)
}

function tower(s: Surface, { black, strike }: Pose) {
  const c = black ? DARK : LIGHT
  s.oval(40, 94, 24, 6, K)
  s.oval(40, 92, 24, 6, c, K)
  s.oval(40, 89, 22, 5, c, K)
  for (let i = 0; i < 9; i++) {
    const r = 16 + Math.max(0, i - 5),
      y = 39 + i * 6
    const curve = (dx: number) => y + Math.round(4 * (1 - (dx / r) ** 2))
    for (let dx = -r; dx <= r; dx++) {
      const top = curve(dx),
        x = 40 + dx
      const joint = (dx + 28 + (i % 2) * 5) % 10 === 0
      s.rect(x, top, 1, 7, K)
      if (Math.abs(dx) === r || joint) continue
      const tone = dx > r - 5 ? K : dx > 4 ? (black ? HATCH : MID) : dx < -3 ? (black ? LIGHT : P) : c
      s.rect(x, top + 1, 1, 5, tone)
      s.dot(x, top + 1, dx < 7 ? P : c)
      if (dx > 1) s.dot(x, top + 5, K)
    }
  }
  for (const x of [32, 47]) {
    s.line(P, x - 4, 54, x - 2, 51, x + 1, 50, x + 4, 53)
    s.oval(x, 55, 3, 4, K)
    s.rect(x - 3, 55, 7, 9)
    s.line(P, x - 3, 54, x - 3, 63, x + 3, 63)
  }
  // The arch is built from voussoirs. The gate lifts when the rook strikes.
  s.oval(40, 81, 11, 13, K)
  s.oval(40, 81, 10, 12, c)
  s.rect(30, 81, 21, 12, c)
  for (let i = 0; i <= 8; i++) {
    const a = (i * Math.PI) / 8
    s.line(K, 40 + 7 * Math.cos(a), 81 - 9 * Math.sin(a), 40 + 11 * Math.cos(a), 81 - 13 * Math.sin(a))
  }
  s.rect(29, 81, 1, 12)
  s.rect(50, 81, 1, 12)
  for (const y of [85, 90]) {
    s.rect(30, y, 4, 1, K)
    s.rect(47, y, 4, 1, K)
  }
  s.oval(40, 81, 7, 9, K)
  s.rect(33, 81, 15, 13)
  s.line(P, 33, 93, 33, 79, 36, 74, 40, 72, 44, 74, 47, 79, 47, 93)
  const gate = 89 - Math.round(10 * strike)
  for (let i = -4; i <= 4; i += 4) {
    s.rect(40 + i, 77, 1, gate - 76, P)
    s.line(P, 39 + i, gate, 40 + i, gate + 2, 41 + i, gate)
  }
  for (let y = gate - 3; y >= 77; y -= 5) s.rect(35, y, 11, 1, P)
  s.line(P, 25, 91, 34, 95, 48, 95, 55, 92)
  // The far merlons show above the inside of the parapet.
  for (let i = -2; i <= 2; i++) {
    const x = 40 + 8 * i,
      y = 15 + Math.round(i * i * 1.6) - strike * 3
    s.shape(black ? K : MID, x - 3, y, x + 2, y, x + 2, 29, x - 3, 29)
    s.rect(x - 2, y + 1, 4, 1, P)
  }
  s.oval(40, 37, 20, 6, K)
  s.oval(40, 35, 21, 6, c, K)
  s.oval(40, 32, 22, 6, K)
  s.oval(40, 30, 22, 6, c, K)
  s.oval(40, 29, 17, 4, K)
  for (const d of [-2, -1, 0, 1, 2]) {
    const x = 40 + 9 * d,
      y = 34 - d * d - strike * 4
    s.shape(c, x - 4, y - 9, x + 3, y - 9, x + 3, y, x - 4, y)
    s.rect(x - 3, y - 8, 5, black ? 1 : 2, P)
    s.rect(x - 3, y - 6, 1, 5, P)
    s.rect(x + 1, y - 7, 2, 7, HATCH)
    s.line(black ? P : K, x - 3, y - 1, x - 2, y - 1)
  }
}

// The hock and knee bend opposite ways. Near and far legs take alternate
// strides, and the foremost hoof paws the air during the charge.
function steedLeg(s: Surface, c: number, front: boolean, near: boolean, step: number, strike: number) {
  const gait = near === front ? step : -step
  const lift = Math.max(0, gait * 7) + strike * (near ? 21 : 15)
  const hip = (front ? 51 : 20) + (near ? -2 : 4)
  const top = 61 - strike * 10
  const knee = hip + (front ? 1 + lift * 0.9 : -4) + gait * 5
  const y = 80 - Math.round(lift * 0.69)
  const rest = front ? (near ? -2 : 4) : near ? -6 : 3
  const foot = hip + rest + gait * 8 + strike * (near ? 14 : 19)
  const h = 99 - (near ? 0 : 3) - lift
  const coat = near ? c : K
  s.shape(coat, hip - 6, top, hip + 5, top, knee + 3, y - 2, knee + 2, y + 2, knee - 3, y + 2, hip - 5, top + 6)
  s.shape(coat, knee - 3, y, knee + 3, y, foot + 2, h - 6, foot + 3, h - 3, foot - 3, h - 3, foot - 2, h - 7)
  s.oval(knee, y, 2, 2, coat)
  s.line(1 - coat, hip, top + 10, knee - 1, y - 1)
  if (near) s.line(1 - c, knee, y + 3, foot, h - 7)
  s.shape(K, foot - 2, h - 5, foot + 3, h - 5, foot + 5, h - 1, foot + 5, h, foot - 3, h)
  s.line(P, foot - 1, h - 4, foot + 2, h - 4, foot + 3, h - 3)
}

function rider(s: Surface, { black, step, strike }: Pose) {
  const c = black ? K : P,
    t = 1 - c,
    shade = black ? DARK : MID
  const rise = Math.round(9 * strike)
  const lift = (dy: number, ...points: number[]) => points.map((v, i) => (i % 2 ? v - dy : v))
  for (const near of [false, true]) {
    steedLeg(s, c, false, near, step, 0)
    steedLeg(s, c, true, near, step, strike)
  }
  // Streaming tail and the caparison over the haunches.
  const swing = step * 4 - rise
  s.shape(K, 19, 49, 12, 47, 7, 49, 4, 54, ...lift(-swing, 4, 68, 1, 76, 6, 72, 5, 78, 10, 71), 12, 54, 20, 54)
  s.line(P, 5, 66 + swing, 6, 55, 9, 51, 12, 50)
  s.line(P, 7, 70 + swing, 9, 63 + swing, 9, 57)
  const chest = lift(rise, 53, 42, 58, 50, 58, 62, 52, 70)
  s.shape(c, 10, 57, 13, 51, 19, 47, 27, 46, 38, 47, ...chest, 42, 74, 32, 75, 25, 72, 18, 77, 11, 69)
  s.poly(shade, 11, 62, 12, 56, 16, 52, 18, 52, 15, 58, 15, 64, 18, 70, 14, 67)
  s.line(t, 11, 63, 18, 72, 25, 67, 32, 71, 43, 70, 49, 66 - rise)
  s.line(t, 12, 67, 18, 75, 25, 70, 32, 73, 41, 72)
  s.line(t, 17, 55, 19, 52, 22, 51)
  s.line(t, 23, 58, 24, 63, 28, 66)
  // Arched neck and layered mane.
  const neck = lift(rise, 43, 42, 51, 30, 59, 27, 66, 29, 61, 39, 59, 54, 61, 60, 58, 66, 53, 70)
  s.shape(c, 37, 55, ...neck, 44, 70, 39, 65)
  const mane = lift(rise, 38, 40, 42, 42, 42, 34, 45, 36, 48, 29, 52, 26, 61, 25, 65, 29, 57, 32, 51, 38, 48, 49)
  s.poly(K, 38, 53, ...mane, 42, 56)
  for (let i = 0; i < 3; i++) s.line(P, 43 + i, 46 - rise - 4 * i, 49 + i, 35 - rise - 2 * i, 56 + i, 30 - rise - i)
  s.poly(shade, 49, 61, 54, 50 - rise, 58, 44 - rise, 56, 57 - rise, 58, 61 - rise, 54, 67 - rise, 48, 68)
  s.line(t, 46, 53 - rise, 51, 58 - rise, 58, 57 - rise)
  s.line(t, 46, 56 - rise, 51, 61 - rise, 58, 60 - rise)
  s.oval(52, 60 - rise, 2, 2, t, K)
  // Ears, eye, cheek plate, bridle and muzzle.
  const r = rise - step
  const ears = lift(r, 54, 35, 58, 29, 58, 21, 63, 27, 68, 22, 67, 30)
  s.shape(c, ...ears, ...lift(r, 71, 33, 71, 36, 78, 45, 77, 50, 72, 52, 62, 45, 57, 44, 54, 40))
  s.line(t, 60, 26 - r, 62, 30 - r, 67, 32 - r, 75, 44 - r)
  s.line(t, 57, 36 - r, 60, 32 - r, 63, 31 - r)
  s.shape(c, 56, 36 - r, 61, 34 - r, 65, 39 - r, 63, 44 - r, 58, 43 - r, 56, 40 - r)
  s.line(t, 58, 39 - r, 59, 41 - r, 62, 42 - r)
  s.poly(P, 62, 32 - r, 68, 33 - r, 69, 36 - r, 65, 38 - r)
  s.poly(K, 62, 33 - r, 67, 34 - r, 69, 36 - r, 65, 37 - r)
  s.rect(65, 35 - r, 2, 1, P)
  s.line(t, 61, 39 - r, 68, 45 - r, 73, 42 - r)
  s.line(t, 67, 48 - r, 74, 42 - r)
  s.oval(74, 46 - r, 1, 1, t)
  s.line(t, 72, 48 - r, 74, 49 - r, 77, 48 - r)
  s.line(K, 70, 49 - r, 64, 53 - r, 55, 54 - r, 44, 47)
  s.line(P, 70, 48 - r, 64, 52 - r, 55, 53 - r, 44, 46)
  s.oval(69, 48 - r, 2, 2, P, K)
  // Greave, sabaton and stirrup.
  s.shape(K, 28, 45, 39, 48, 45, 55, 41, 67, 46, 70, 45, 73, 35, 73, 35, 68, 37, 58, 30, 53)
  s.line(P, 39, 59, 37, 67, 39, 70, 44, 71)
  s.oval(41, 55, 4, 4, c, K)
  s.line(t, 38, 55, 41, 53, 43, 53)
  s.line(P, 36, 71, 36, 74, 43, 74, 43, 72)
  // The blade pivots about the extended gauntlet.
  const angle = strike * 1.67 + 0.15
  const x = 46 + 5 * strike,
    y = 39 + 4 * strike
  const dx = Math.sin(angle),
    dy = -Math.cos(angle)
  const tip = x + 43 * dx,
    top = y + 38 * dy
  const u = tip - 4 * dx,
    v = top - 4 * dy
  s.shape(P, x - 2 * dy, y + 2 * dx, u - dy, v + dx, tip, top, u + dy, v - dx, x + 2 * dy, y - 2 * dx)
  s.line(K, x + 5 * dx - 6 * dy, y + 5 * dy + 6 * dx, x + 5 * dx + 6 * dy, y + 5 * dy - 6 * dx)
  // Gorget, overlapping pauldrons and gauntlet.
  s.shape(c, 24, 32, 30, 26, 38, 26, 43, 32, 43, 43, 35, 48, 25, 45)
  s.oval(39, 33, 6, 6, c, K)
  s.line(t, 36, 29, 40, 29, 43, 32)
  s.line(t, 39, 35, 43, 34)
  s.shape(c, 38, 38, 43, 33, x + 1, y - 4, x - 2, y + 4, 41, 44)
  s.oval(x, y, 4, 4, c, K)
  s.line(t, x - 2, y - 2, x + 2, y - 2)
  s.line(t, x - 1, y, x + 3, y)
  // Swept plume and pointed visor in profile.
  s.shape(t, 30, 16, 27, 10, 23, 9, 19, 12, 15, 21, 14, 16, 9, 20, 11, 10, 17, 4, 22, 2, 28, 3, 33, 8, 34, 16)
  s.line(c, 12, 14, 16, 8, 22, 5, 27, 6, 31, 10)
  s.line(c, 16, 14, 19, 9, 23, 7)
  s.oval(32, 21, 8, 9, c, K)
  s.poly(shade, 25, 24, 26, 18, 29, 15, 31, 15, 29, 21, 29, 25, 33, 28)
  s.line(P, 29, 17, 32, 14, 35, 14, 38, 17)
  s.rect(32, 15, 2, 2, P)
  s.shape(K, 31, 19, 40, 19, 44, 24, 40, 29, 36, 31, 29, 27)
  s.line(P, 32, 20, 38, 20, 40, 21)
  for (let i = 0; i < 4; i++) s.line(P, 32 + i * 2, 23, 32 + i * 2, 26 + (i % 2))
  s.oval(30, 22, 1, 1, P)
  // Heater shield with counterchanged cross.
  s.shape(t, 19, 36, 29, 32, 39, 36, 39, 48, 36, 54, 29, 60, 22, 54, 19, 48)
  s.shape(c, 21, 37, 29, 34, 37, 37, 37, 47, 34, 53, 29, 57, 24, 53, 21, 47)
  s.rect(28, 35, 3, 21, t)
  s.rect(22, 41, 15, 3, t)
}

function face(s: Surface, back: boolean, beard: boolean) {
  s.oval(40, 32, 11, 12, K)
  for (const d of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const x = 40 + d * (8 + (j % 2))
      s.oval(x, 31 + j * 4, 3, 3, K)
      s.line(P, x - 1, 31 + j * 4, x + 1, 30 + j * 4)
    }
  }
  if (back) {
    // Shining locks curl around the collar.
    for (let j = 0; j < 5; j++) {
      const x = 32 + j * 4,
        y = 37 - (j % 2) * 3
      s.line(P, x - 1, y - 7, x + 1, y - 5, x, y - 1, x + 2, y)
      s.line(P, x - 1, y + 1, x, y + 3, x + 2, y + 3)
    }
    return
  }
  s.shape(P, 33, 27, 34, 24, 42, 21, 47, 25, 47, 33, 43, 39, 39, 40, 34, 36)
  s.line(K, 34, 28, 37, 28, 38, 29)
  s.line(K, 42, 29, 43, 28, 46, 28)
  s.rect(36, 30, 2, 2, K)
  s.rect(43, 30, 2, 2, K)
  s.line(K, 40, 30, 39, 33, 41, 33)
  s.line(K, 38, 36, 41, 36, 42, 35)
  if (!beard) {
    for (const x of [31, 49]) {
      s.oval(x, 37, 2, 3, P, K)
      s.dot(x, 38)
    }
    s.line(K, 34, 29, 37, 29, 38, 30)
    s.line(K, 42, 30, 43, 29, 46, 29)
    s.line(K, 38, 36, 42, 36)
    s.line(MID, 35, 33, 37, 34)
  }
  if (beard) {
    s.shape(P, 32, 31, 37, 35, 40, 34, 43, 35, 48, 31, 47, 42, 44, 46, 40, 50, 36, 46, 33, 41)
    s.line(K, 35, 38, 39, 36, 40, 37, 41, 36, 45, 38)
    s.line(K, 38, 39, 42, 39)
    s.line(K, 34, 39, 36, 43, 37, 44)
    s.line(K, 40, 42, 40, 47)
    s.line(K, 45, 39, 44, 42)
  }
}

function crown(s: Surface, king: boolean) {
  if (king) {
    s.oval(40, 16, 14, 9, K)
    s.line(P, 29, 18, 28, 14, 32, 10, 37, 9)
    s.line(P, 36, 18, 34, 13, 38, 9)
    s.line(P, 44, 18, 46, 13, 42, 9)
    s.line(P, 51, 18, 52, 14, 48, 10, 43, 9)
    s.rect(39, 0, 3, 11, K)
    s.rect(36, 3, 9, 3, K)
    s.oval(40, 8, 2, 2, P, K)
  }
  s.shape(P, 29, 25, 25, 13, 32, 19, 33, 11, 37, 18, 40, 9, 43, 18, 47, 11, 48, 19, 55, 13, 51, 25)
  for (const [x, y] of [
    [25, 13],
    [33, 11],
    [40, 9],
    [47, 11],
    [55, 13],
  ])
    s.oval(x, y, 2, 2, K)
  s.rect(29, 20, 23, 6, K)
  s.rect(30, 24, 21, 1, P)
  for (let i = -2; i <= 2; i++) s.oval(40 + i * 5, 22, i === 0 ? 2 : 1, 1, P)
}

function robe(s: Surface, c: number, spread: number, step: number) {
  const l = 40 - spread + step,
    r = 40 + spread + step
  s.shape(c, 31, 43, 49, 43, r - 4, 83, r, 93, r - 3, 96, 48, 99, 34, 99, l + 4, 97, l, 94, l + 4, 84)
  s.poly(c === K ? DARK : LIGHT, 46, 51, r - 1, 93, 41, 97, 48, 92)
  for (const d of [-1, 1]) {
    const hem = 40 + d * (spread - 5) + step
    s.poly(1 - c, 40 + d * 6, 60, hem, 92, hem - 3 * d, 94)
    s.line(1 - c, 40 + 3 * d, 68, 40 + d * 6 + step, 94)
  }
  s.line(1 - c, l + 2, 92, 34, 96, 47, 96, r - 2, 92)
}

function monarch(s: Surface, { black, back, step, strike }: Pose, king: boolean) {
  const c = black ? K : P,
    t = 1 - c
  const spread = king ? 23 : 18
  robe(s, c, spread, step)
  for (const d of [-1, 1]) {
    const x = 40 + 16 * d,
      y = 61 - strike * 12
    s.shape(c, x - 5, 39, x + 5, 39, x + 7, 52, x + 5, y + 7, x - 5, y + 7, x - 7, 50)
    s.oval(x, 42, 7, 8, c, K)
    s.line(t, x - 5, 40, x - 3, 37, x + 2, 36)
    s.line(t, x - 6, 44, x - 2, 47, x + 2, 47, x + 6, 44)
    s.oval(x, y, 5, 6, P, K)
    for (let i = 0; i < 3; i++) s.line(K, x - 3, y + i * 2, x + 2, y + i * 2 + 1)
  }
  s.shape(c, 26, 39, 54, 39, 49, 55, 50, 59, 40, 63, 30, 59, 31, 55)
  s.line(t, 28, 43, 40, 55, 52, 43)
  s.line(t, 30, 57, 40, 60, 50, 57)
  if (king) {
    // Ermine mantle and train.
    if (back) {
      s.shape(c, 24, 38, 56, 38, 60, 79, 65, 93, 54, 97, 40, 99, 26, 97, 15, 93, 20, 79)
      s.poly(black ? HATCH : LIGHT, 48, 44, 55, 57, 62, 92, 55, 94)
      // Broad folds, with a contrasting embroidered rook on the train.
      for (const d of [-1, 1]) {
        s.poly(black ? HATCH : MID, 40 + 14 * d, 51, 40 + 23 * d, 92, 40 + 17 * d, 94)
        s.poly(t, 40 + 8 * d, 54, 40 + 16 * d, 94, 40 + 12 * d, 94)
        s.line(t, 40 + 7 * d, 58, 40 + 11 * d, 92)
        s.line(t, 40 + 5 * d, 79, 40 + 6 * d, 91)
        s.line(t, 40 + d, 81, 40 + 2 * d, 89)
      }
      s.line(t, 20, 88, 33, 92, 47, 92, 60, 88)
      s.poly(t, 30, 55, 40, 58, 50, 55, 49, 69, 45, 76, 40, 79, 35, 76, 31, 69)
      s.line(c, 32, 60, 33, 69, 36, 74, 40, 77, 44, 74, 47, 69, 48, 60)
      s.poly(
        c,
        34,
        61,
        36,
        61,
        36,
        64,
        39,
        64,
        39,
        61,
        41,
        61,
        41,
        64,
        44,
        64,
        44,
        61,
        46,
        61,
        46,
        66,
        44,
        67,
        44,
        71,
        45,
        72,
        35,
        72,
        36,
        71,
        36,
        67,
        34,
        66,
      )
      s.rect(39, 69, 3, 4, t)
      s.dot(40, 68, t)
      s.rect(34, 66, 13, 1, t)
    }
    s.shape(P, 18, 41, 23, 33, 32, 30, 48, 30, 57, 33, 62, 41, 58, 48, 51, 46, 40, 51, 29, 46, 22, 48)
    for (const d of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = 40 + d * (11 + i * 2)
        s.line(K, x, 35 + (i % 2) * 6, x + 1, 37 + (i % 2) * 6)
      }
    }
    for (const d of [-1, 1]) {
      s.line(K, 40 + 20 * d, 43, 40 + 16 * d, 46, 40 + 13 * d, 44, 40 + 6 * d, 47, 40 + 2 * d, 48)
      for (let j = 0; j < 3; j++) {
        const x = 40 + d * (10 + j * 4),
          y = 42 - j * 3
        s.rect(x, y, 1, 2)
        s.rect(x - 1, y + 2, 3, 1)
      }
    }
    s.shape(P, 15, 89, 25, 93, 38, 95, 52, 94, 65, 89, 66, 94, 58, 98, 44, 100, 34, 100, 22, 98, 14, 94)
    for (let x = 18; x <= 62; x += 5) s.rect(x, 96 - Math.round(((x - 40) / 11) ** 2), 1, 2, K)
  } else {
    // Brocade panels on either side of the queen's overskirt.
    for (const d of [-1, 1]) {
      const edge = 40 + step + 15 * d
      s.poly(black ? HATCH : LIGHT, 40 + d * 8, 60, edge, 91, 40 + step + 9 * d, 94, 40 + d * 5, 69)
      s.line(t, 40 + d * 6, 62, 40 + d * 10 + step, 93)
      for (let j = 0; j < 4; j++) {
        const x = 40 + d * (9 + j) + step,
          y = 70 + j * 6
        s.oval(x, y, 1, 2, t)
        s.dot(x, y, c)
      }
      s.line(t, 40 + d * 4, 79, 40 + d * 5 + step, 94)
    }
    s.line(t, 25 + step, 91, 33, 94, 47, 94, 55 + step, 91)
    s.shape(P, 20, 24, 31, 30, 40, 43, 49, 30, 60, 24, 54, 40, 40, 49, 26, 40)
    for (const d of [-1, 1])
      for (let j = 0; j < 4; j++) s.line(K, 40 + d * (17 - j * 2), 30 + j * 3, 40 + d * (12 - j * 2), 36 + j * 3)
    s.oval(40, 49, 3, 4, t, K)
    s.dot(39, 48, c)
  }
  face(s, back, king)
  if (!king && back) {
    for (let i = 0; i < 8; i++) {
      s.oval(39 + (i % 2) * 2, 39 + i * 3, 4 - i * 0.25, 3, K)
      s.line(P, 38, 39 + i * 3, 41, 38 + i * 3)
    }
    s.poly(K, 37, 60, 40, 64, 43, 60, 42, 66, 40, 68, 38, 66)
    s.line(P, 38, 61, 42, 61)
    for (const d of [-1, 1]) {
      s.line(t, 40 + d * 11, 46, 40 + d * 8, 54, 40 + d * 4, 57)
      s.line(t, 40 + d * 9, 60, 40 + d * 5, 62)
    }
  }
  crown(s, king)
  if (!back || strike) {
    const x = 57 + strike * 16,
      y = 31 - strike * 9
    for (let j = -1; j <= 1; j++) s.line(j ? K : P, x + j, y, 56 + j, 74 - strike * 11)
    s.oval(x, y, 5, 5, P, K)
    s.oval(x, y, 3, 3, K)
    s.dot(x - 1, y - 1, P)
    s.line(K, x - 4, y + 6, x + 4, y + 6)
  }
}

function prelate(s: Surface, { black, back, step, strike }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  robe(s, c, 17, step)
  for (const d of [-1, 1]) {
    const x = 40 + 13 * d
    s.shape(c, x - 5, 37, x + 5, 37, x + 8, 69, x, 75, x - 8, 69)
    s.line(t, x - 7, 66, x, 71, x + 7, 66)
    s.line(t, x - 5, 62, x, 66, x + 5, 62)
    s.line(t, x - 2, 43, x - 4, 57)
  }
  s.shape(c, 21, 43, 28, 35, 52, 35, 59, 43, 47, 60, 40, 65, 33, 60)
  s.shape(t, 26, 37, 40, 50, 54, 37, 53, 43, 43, 55, 43, 93, 37, 93, 37, 55, 27, 43)
  for (const d of [-1, 1]) {
    const x = 40 + 13 * d
    s.line(t, x, 45, x + 3 * d, 62, x + 6 * d, 60)
    s.poly(black ? HATCH : LIGHT, x, 53, x - 4 * d, 61, x, 64, x + 2 * d, 60)
    s.line(t, x - 4 * d, 55, x - 3 * d, 59, x, 62)
    s.line(t, 40 + 4 * d, 56, 40 + 4 * d, 90)
    s.line(t, 40 + 9 * d, 74, 40 + 12 * d, 91)
  }
  s.rect(39, 63, 2, 12, c)
  for (const y of [80, 87]) s.oval(40, y, 1, 2, c)
  s.rect(36, 66, 8, 2, c)
  face(s, back, true)
  s.shape(c, 29, 27, 27, 19, 30, 11, 40, 2, 50, 11, 53, 19, 51, 27)
  s.line(t, 30, 21, 30, 17, 32, 12, 40, 5, 48, 12, 50, 17, 50, 21)
  s.rect(39, 10, 3, 12, t)
  s.rect(35, 14, 11, 2, t)
  s.rect(30, 23, 21, 2, t)
  if (back) {
    for (const x of [33, 43]) {
      s.shape(P, x, 27, x + 5, 27, x + 5, 50, x + 3, 54, x + 2, 51, x - 1, 55)
      s.rect(x, 45, 5, 2, K)
      s.line(K, x + 2, 30, x + 2, 42)
    }
  }
  const x = 60 + strike * 17,
    y = 25 - strike * 9
  for (let i = -1; i <= 1; i++) s.line(i ? K : P, x + i, y, 59 + i, 98)
  s.oval(x - 5, y, 7, 7, K)
  s.oval(x - 5, y, 5, 5, P)
  s.oval(x - 5, y + 2, 3, 3, K)
  s.dot(x - 5, y + 1, P)
  s.oval(59, 58 - 8 * strike, 4, 5, P, K)
  for (let j = 0; j < 3; j++) s.line(K, 57, 56 + 2 * j - 8 * strike, 61, 57 + 2 * j - 8 * strike)
}

const cels = {
  pawn: soldier,
  rook: tower,
  knight: rider,
  bishop: prelate,
  queen: (s: Surface, p: Pose) => monarch(s, p, false),
  king: (s: Surface, p: Pose) => monarch(s, p, true),
}

export function sprite(role: Role, pose: Pose) {
  const s = new Surface(96, 104)
  cels[role](s, pose)
  return s
}
