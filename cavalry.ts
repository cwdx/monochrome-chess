import type { Pose } from './sprites.ts'
import { K, P, type Surface } from './ink.ts'
import { tone, orb, limb } from './model.ts'

function offset(x: number, y: number) {
  return (...points: number[]) => points.map((n, i) => n + (i % 2 ? y : x))
}

// The long axis of the horse runs obliquely across the board. The two
// hooves nearest the viewer always straddle x=40, even when seen from behind.
function legs(s: Surface, { black, back, step, strike }: Pose, near: boolean) {
  const front = near !== back
  for (const d of [-1, 1]) {
    const stride = (front ? d : -d) * step
    const rear = front ? strike : 0
    const x = (near ? 40 : back ? 50 : 28) + d * (near ? 10 : 7)
    const floor = near ? 100 : 90 + 10 * strike
    const hip = x + (front ? -2 : 3) + rear * 5
    // Bend the forelegs as the horse rears. Extend only on the second beat.
    const jointX = x + (front ? 1 : -4) + stride * 4 + 18 * rear
    const jointY = floor - 19 - Math.max(0, stride * 6) - (d > 0 ? 32 : 20) * rear
    const kick = Math.max(0, rear * 2 - 1)
    const hoof = x + stride * 6 + rear * 18 + kick * 17
    const y = floor - Math.max(0, stride * 9) - rear * (d > 0 ? 28 : 16) - kick * 13
    const dark = black
    limb(s, hip, near ? 59 - 16 * rear : 58, 7, jointX, jointY, 3, dark)
    limb(s, jointX, jointY, 3, hoof, y - 5, 2, dark)
    orb(s, jointX, jointY, 3, 3, dark, false)
    s.line(dark ? P : K, jointX - 2, jointY - 3, jointX, jointY - 2, jointX + 2, jointY - 3)
    s.line(dark ? P : K, jointX - 2, jointY + 1, jointX, jointY + 2, jointX + 2, jointY + 1)
    if (kick) {
      s.poly(K, hoof - 5, y - 8, hoof + 1, y - 8, hoof + 4, y - 2, hoof + 2, y, hoof - 3, y - 1)
      s.line(P, hoof - 3, y - 6, hoof - 1, y - 6, hoof + 2, y - 2)
    } else {
      s.poly(K, hoof - 3, y - 6, hoof + 2, y - 6, hoof + 4, y - 1, hoof + 4, y, hoof - 4, y)
      s.line(P, hoof - 2, y - 5, hoof + 1, y - 5, hoof + 2, y - 4)
    }
  }
}

function tail(s: Surface, { back, step, strike }: Pose) {
  const x = back ? 37 : 22,
    y = back ? 59 : 51
  const end = x - (back ? 16 : 9) - step * 4 - strike * 4,
    drop = y + 28 - strike * 8
  const tip = offset(end, drop)
  const root = offset(x, y)
  const locks = tip(8, -4, 2, -2, 5, -6, -1, -3, -2, 0, -3, -9, 0, -14)
  s.poly(K, ...root(6, 5, 4, 14), ...locks, ...root(-6, 7, -3, 0, 1, -1))
  s.line(P, ...root(1, 2, -1, 8), ...tip(1, -12, -1, -7))
  s.line(P, ...root(-2, 3, -5, 9), ...tip(-1, -14))
  s.line(P, ...root(4, 4, 2, 12), ...tip(5, -9))
}

// Swept mane, chamfron, bit and reins. Bob the muzzle independently.
function neck(s: Surface, { black, step, strike, back }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  const x = 55 + strike * 3,
    y = 29 - (back ? 7 : 0) - strike * 12 + step * 2
  const base = 59 - 13 * strike
  const path = offset(x, y)
  s.poly(K, 29, base, ...path(-18, 5, -14, 6, -10, -2, -6, -5, 4, -6, 0, 5, -5, 21), 36, base + 5)
  for (let i = 0; i < 3; i++) s.line(P, ...path(-9 - i * 3, 9 + i * 3, -6 - i * 3, 3 + i * 3, -1 - i * 3, -2 + i * 3))
  limb(s, 43, base - 1, 12, x - 2, y + 7, 8, black)
  orb(s, 43, base, 13, 11, black, false)
  s.line(t, 34, base - 8, 42, base - 4, 51, base - 4, 55, base - 7)
  s.line(t, 34, base - 5, 42, base - 1, 51, base - 1, 55, base - 4)
  s.oval(47, base - 2, 3, 3, t, c)
  s.dot(47, base - 2, c)
  const ears = path(-6, 1, -7, -11, -4, -9, -1, -5, 3, -5, 8, -10, 7, -3)
  const muzzle = path(9, 1, 9, 6, 15, 16, 15, 19, 13, 22, 9, 22, 3, 19, -1, 14, -6, 12, -8, 7)
  s.shape(c, ...ears, ...muzzle)
  s.poly(tone(black ? 0.21 : 0.9), ...path(-5, 0, -4, 4, -1, 7, 1, 13, 8, 20, -2, 13, -6, 12, -7, 7))
  s.line(t, ...path(-5, -7, -4, 0, -5, 3, -5, 7, -2, 10))
  s.line(t, ...path(-4, 0, 1, -3, 6, -2, 7, 0))
  s.line(t, ...path(6, 1, 7, 6, 11, 12))
  s.line(t, ...path(-6, -7, -3, -3, 0, -5))
  s.poly(K, ...path(-3, 1, 7, 2, 8, 5, 4, 8, 0, 7))
  s.line(P, ...path(-1, 2, 3, 3, 6, 3))
  s.rect(x + 3, y + 5, 2, 2, P)
  s.line(t, ...path(-5, 4, -3, 8, 2, 12, 6, 15, 11, 12))
  s.line(t, ...path(5, 17, 12, 12))
  s.oval(x + 12, y + 16, 1, 1, t)
  s.line(t, ...path(10, 19, 13, 19))
  s.line(K, 32, base - 19, 43, base - 11, x + 1, y + 21, x + 5, y + 17)
  s.line(P, 32, base - 18, 43, base - 10, x + 1, y + 22, x + 5, y + 18)
  s.oval(x + 5, y + 17, 2, 2, P, K)
}

function armour(s: Surface, { black, back, step, strike }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  const x = 35 + strike * 3,
    y = 21 - strike * 2 - step
  const path = offset(x, y)
  // High plume and burnished close helm.
  const crest = path(-1, -7, -6, -11, -11, -10, -17, -2, -17, -7, -24, -1)
  s.shape(
    black ? P : tone(0.42),
    ...crest,
    ...path(-23, -8, -20, -13, -15, -16, -10, -17, -6, -17, -1, -14, 1, -10, 2, -7),
  )
  s.line(c, ...path(-21, -6, -17, -12, -12, -14, -7, -14, -3, -12))
  s.line(c, ...path(-17, -8, -14, -11, -11, -12))
  orb(s, x, y - 10, 3, 2, false)
  orb(s, x, y + 17, 12, 14, black)
  orb(s, x - 10, y + 13, 7, 6, black)
  orb(s, x, y, 9, 10, black)
  s.poly(c, ...path(-8, 3, 0, 4, 9, 1, 9, 6, 3, 9, -4, 9, -8, 6))
  s.line(t, ...path(-8, 3, -2, 5, 4, 4, 9, 1))
  s.line(t, ...path(-8, 6, -2, 8, 4, 7, 9, 4))
  if (!back) {
    s.shape(K, ...path(-6, -2, 8, -3, 12, 2, 10, 7, 5, 11, -3, 9))
    s.line(P, ...path(-4, -1, 6, -1, 10, 1))
    if (black) s.line(P, ...path(-6, -3, -2, -5, 5, -5, 8, -4))
    for (let i = -2; i <= 7; i += 3) s.line(P, ...path(i, 4, i, 7))
    s.oval(x - 6, y, 1, 1, P)
  }
  // A curved heater shield with a counterchanged cross.
  const shieldX = x + (back ? 4 : 0)
  const shield = offset(shieldX, y)
  s.shape(t, ...shield(-20, 18, -10, 14, 0, 17, 0, 27, -2, 33, -9, 39, -17, 34, -20, 28))
  s.shape(c, ...shield(-18, 19, -10, 16, -2, 18, -2, 27, -4, 32, -9, 37, -15, 33, -18, 27))
  s.rect(shieldX - 11, y + 17, 3, 18, t)
  s.rect(shieldX - 17, y + 23, 15, 3, t)

  const hand = 49 + strike * 7,
    h = 38 + strike * 4
  limb(s, x + 9, y + 11, 5, hand, h, 4, black)
  orb(s, hand, h, 4, 4, black)
  s.line(t, hand - 3, h, hand + 2, h - 1)
  orb(s, x + 9, y + 11, 6, 6, black)
  s.line(t, x + 5, y + 13, x + 10, y + 14, x + 14, y + 12)
}

export function rider(s: Surface, p: Pose) {
  const { black, back, strike } = p
  legs(s, p, false)
  if (!back) tail(s, p)
  limb(s, back ? 49 : 28, 59, 13, 40, 60 - strike * 13, 15, black)
  legs(s, p, true)
  if (back) neck(s, p)
  orb(s, 40, 60 - strike * 13, 16, 14, black, false)
  if (back) {
    s.line(black ? P : K, 24, 60, 29, 65, 38, 68, 45, 67, 51, 64, 56, 58)
    s.line(black ? P : K, 24, 63, 29, 68, 38, 71, 45, 70, 51, 67, 56, 61)
    tail(s, p)
  }
  // Saddle, greave and stirrup.
  s.shape(black ? K : tone(0.72), 20, 43, 36, 47, 42, 53, 35, 62, 25, 59, 20, 53)
  s.line(P, 22, 50, 26, 56, 34, 59, 39, 54)
  limb(s, 24, 52, 5, 21, 66, 3, black)
  orb(s, 24, 53, 5, 5, black)
  s.oval(23, 67, 5, 3, K)
  s.line(P, 19, 65, 20, 68, 26, 68)
  armour(s, p)
  if (!back) neck(s, p)
}
