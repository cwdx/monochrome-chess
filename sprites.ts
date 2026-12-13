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
    s.rect(x - 5, y - 1, 11, 2, K)
    s.oval(x, 82, 4, 4, c, K)
    s.line(P, x - 2, 81, x, 79, x + 1, 79)
    s.line(LIGHT, x - 4, 76, x + 4, 76)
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
    s.line(K, 40, 49, 40, 60)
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
    s.line(P, x - 4, 48, x - 1, 44, x + 2, 44)
    for (let i = 0; i < 2; i++) s.line(black ? P : K, x - 5, 50 + 3 * i, x, 52 + 3 * i, x + 5, 50 + 3 * i)
  }
  s.oval(40, 44, 11, 5, c, K)
  s.line(trim, 32, 44, 37, 47, 44, 47, 48, 44)
  plume(s, 40, 27, trim)
  helm(s, 40, 34, back, c)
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
  // Guard's lance dips during the charge.
  const x = 58 + strike * 32,
    y = 11 + strike * 28 - step
  for (let i = -1; i <= 1; i++) s.line(i === 0 ? P : K, 58 + i - strike * 17, 91 - strike * 27, x + i, y)
  s.shape(P, x - 4, y + 3, x + strike * 8, y - 9 + strike * 4, x + 4, y + 3, x, y + 7)
  s.poly(K, x + strike * 8, y - 8 + strike * 4, x + 3, y + 3, x, y + 6)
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
    s.oval(x, 55, 3, 4, K)
    s.rect(x - 3, 55, 7, 9)
    s.line(P, x - 3, 54, x - 3, 63, x + 3, 63)
  }
  s.oval(40, 81, 7, 9, K)
  s.rect(33, 81, 15, 13)
  s.line(P, 33, 93, 33, 79, 36, 74, 40, 72, 44, 74, 47, 79, 47, 93)
  for (let i = -4; i <= 4; i += 4) s.rect(40 + i, 77, 1, 14, HATCH)
  s.oval(40, 37, 20, 6, K)
  s.oval(40, 35, 21, 6, c, K)
  s.oval(40, 32, 22, 6, K)
  s.oval(40, 30, 22, 6, c, K)
  s.oval(40, 29, 17, 4, K)
  for (const d of [-2, -1, 0, 1, 2]) {
    const x = 40 + 9 * d,
      y = 34 - d * d - strike * 4
    s.shape(c, x - 4, y - 9, x + 3, y - 9, x + 3, y, x - 4, y)
    s.rect(x - 3, y - 8, 5, 2, P)
    s.rect(x - 3, y - 6, 1, 5, P)
    s.rect(x + 1, y - 7, 2, 7, HATCH)
  }
}

function rider(s: Surface, { black, step, strike }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  // Horse in three-quarter profile. Near and far pairs break stride in turn.
  for (const [x, d] of [
    [22, -1],
    [54, 1],
    [28, 1],
    [48, -1],
  ]) {
    const dx = step * d * 6,
      y = 98 - Math.max(0, -step * d) * 6 - (x > 30 ? strike * 12 : 0)
    s.shape(
      c,
      x - 4,
      64,
      x + 5,
      64,
      x + 2 + dx,
      81,
      x + 3 + dx,
      y - 5,
      x + 7 + dx,
      y,
      x - 1 + dx,
      y,
      x - 2 + dx,
      84,
      x - 6,
      76,
    )
    s.line(t, x - 2, 78, x + dx, 83, x + dx + 1, y - 5)
    s.poly(K, x + dx - 1, y - 4, x + dx + 4, y - 4, x + dx + 7, y + 1, x + dx - 2, y + 1)
    s.rect(x + dx, y - 3, 3, 1, P)
  }
  s.shape(K, 26, 48, 17, 46, 12, 49, 9, 55, 7, 70, 2, 79, 9, 76, 8, 80, 15, 72, 16, 62, 25, 55)
  s.line(P, 19, 49, 15, 53, 11, 68, 9, 72)
  s.oval(35, 60, 21, 15, c, K)
  s.oval(25, 61, 11, 13, c, K)
  s.poly(MID, 18, 68, 31, 73, 43, 71, 51, 65, 46, 74, 29, 76)
  s.shape(c, 18, 50, 32, 44, 47, 44, 50, 60, 44, 74, 32, 68, 23, 71, 25, 52)
  s.line(t, 26, 53, 25, 68, 32, 66, 43, 72, 47, 61)
  // Mane and chamfron.
  s.shape(
    c,
    42,
    49,
    47,
    37,
    57,
    29,
    61,
    28,
    62,
    21,
    65,
    27,
    70,
    24,
    68,
    32,
    70,
    39,
    76,
    48,
    75,
    53,
    70,
    55,
    61,
    50,
    58,
    44,
    57,
    59,
    53,
    70,
    43,
    73,
    37,
    64,
  )
  s.poly(K, 41, 52, 39, 42, 43, 44, 42, 36, 45, 38, 49, 31, 55, 27, 61, 28, 56, 31, 51, 39, 48, 54)
  for (let i = 0; i < 4; i++) s.line(P, 46 + i, 43 - i * 2, 49 + i, 37 - i * 2, 54 + i, 33 - i)
  s.line(t, 65, 29, 62, 32, 60, 37, 58, 39, 54, 55, 51, 61)
  s.line(t, 61, 34, 68, 37, 67, 41, 62, 40, 61, 34)
  s.rect(64, 37, 3, 2, K)
  s.dot(65, 37, P)
  s.line(t, 66, 34, 73, 48, 75, 49)
  s.line(t, 66, 51, 72, 44)
  s.oval(72, 50, 1, 1, t)
  s.line(K, 70, 54, 60, 56, 50, 54, 44, 49)
  s.line(P, 68, 54, 61, 55, 51, 53, 45, 48)
  s.shape(K, 30, 36, 41, 38, 44, 52, 39, 57, 41, 69, 46, 72, 45, 75, 36, 75, 34, 60, 28, 54)
  s.line(P, 35, 60, 38, 70, 42, 72)
  s.oval(38, 59, 4, 4, c, K)
  s.shape(c, 28, 27, 36, 24, 43, 31, 41, 45, 28, 50, 25, 34)
  s.oval(41, 36, 6, 7, c, K)
  s.oval(46, 43, 4, 4, c, K)
  s.line(P, 40, 34, 43, 36, 47, 42)
  plume(s, 33, 17, t)
  helm(s, 34, 23, false, c)
  // Heater shield.
  s.shape(t, 20, 39, 31, 35, 42, 39, 42, 52, 38, 58, 31, 63, 24, 58, 20, 52)
  s.shape(K, 22, 40, 31, 37, 40, 40, 40, 51, 37, 56, 31, 61, 25, 56, 22, 51)
  s.rect(30, 38, 3, 21, P)
  s.rect(23, 44, 17, 3, P)
  s.line(K, 46, 45, 54 + 36 * strike, 7 + 32 * strike)
  s.line(P, 47, 45, 55 + 36 * strike, 7 + 32 * strike)
  s.line(K, 48, 45, 56 + 36 * strike, 7 + 32 * strike)
  s.line(K, 43, 35, 52, 37)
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
  if (back) return
  s.shape(P, 33, 27, 34, 24, 42, 21, 47, 25, 47, 33, 43, 39, 39, 40, 34, 36)
  s.line(K, 34, 28, 37, 28, 38, 29)
  s.line(K, 42, 29, 43, 28, 46, 28)
  s.rect(36, 30, 2, 2, K)
  s.rect(43, 30, 2, 2, K)
  s.line(K, 40, 30, 39, 33, 41, 33)
  s.line(K, 38, 36, 41, 36, 42, 35)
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
      for (const x of [22, 29, 51, 58]) s.line(t, (x + 40) / 2, 49, x, 91)
    }
    s.shape(P, 18, 41, 23, 33, 32, 30, 48, 30, 57, 33, 62, 41, 58, 48, 51, 46, 40, 51, 29, 46, 22, 48)
    for (const d of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = 40 + d * (11 + i * 2)
        s.line(K, x, 35 + (i % 2) * 6, x + 1, 37 + (i % 2) * 6)
      }
    }
    s.shape(P, 15, 89, 25, 93, 38, 95, 52, 94, 65, 89, 66, 94, 58, 98, 44, 100, 34, 100, 22, 98, 14, 94)
    for (let x = 18; x <= 62; x += 5) s.rect(x, 96 - Math.round(((x - 40) / 11) ** 2), 1, 2, K)
  } else {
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
    s.line(K, 38, 65, 40, 62, 42, 65)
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
  s.rect(39, 63, 2, 12, c)
  s.rect(36, 66, 8, 2, c)
  face(s, back, true)
  s.shape(c, 29, 27, 27, 19, 30, 11, 40, 2, 50, 11, 53, 19, 51, 27)
  s.line(t, 30, 21, 30, 17, 32, 12, 40, 5, 48, 12, 50, 17, 50, 21)
  s.rect(39, 10, 3, 12, t)
  s.rect(35, 14, 11, 2, t)
  s.rect(30, 23, 21, 2, t)
  if (back) {
    for (const x of [34, 43]) s.shape(P, x, 27, x + 5, 27, x + 4, 55, x + 2, 52, x - 1, 55)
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
