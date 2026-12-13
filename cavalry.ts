import type { Pose } from './sprites.ts'
import { K, P, type Surface } from './ink.ts'
import { tone, orb, limb } from './model.ts'

function offset(x: number, y: number) {
  return (...points: number[]) => points.map((n, i) => n + (i % 2 ? y : x))
}

// The far pair steps between the near pair. The two near hooves straddle x=40.
function legs(s: Surface, { black, back, step, strike }: Pose, near: boolean) {
  // The knees tuck before the forelegs extend to full reach.
  const front = near !== back
  const rear = front ? strike : 0
  const heel = near ? 40 : back ? 52 : 24
  const kick = Math.max(0, 2 * rear - 1)
  for (const d of [-1, 1]) {
    const stride = step * d * (front ? 1 : -1)
    const lift = Math.max(0, stride)
    const x = heel + d * (near ? 10 : 6)
    const y = near ? 100 : 90 + 10 * Math.min(1, 3 * strike)
    const hip = x + (front ? 0 : 3) + 4 * rear
    const knee = x + (front ? 1 : -5) + 4 * stride + 17 * rear
    const hock = y - 22 - 6 * lift - (d > 0 ? 30 : 23) * rear
    const foot = x + 5 * stride + 12 * rear + 22 * kick
    const floor = y - 10 * lift - (d > 0 ? 29 : 18) * rear - 11 * kick
    const ankle = foot - 2 + 2 * kick
    limb(s, hip, near ? 57 - rear * 17 : 52, 7, knee, hock, 3.5, black)
    limb(s, knee, hock, 3, ankle, floor - 8, 2.5, black)
    orb(s, knee, hock, 3, 4, black, false)
    orb(s, ankle, floor - 7, 3, 3, black)
    if (black) {
      s.line(P, knee - 2, hock - 4, knee - 2, hock, ankle - 1, floor - 11)
      s.line(P, ankle - 2, floor - 7, ankle, floor - 8)
      s.line(P, hip + 3, near ? 66 - rear * 18 : 66, knee + 1, hock - 4)
    }
    const at = offset(foot, floor)
    s.poly(K, ...at(-4, -7, 1, -7, 4, -1, 4, 0, -4, 0))
    s.line(P, ...at(-3, -5, 1, -5, 2, -2))
  }
}

function tail(s: Surface, { back, step, strike }: Pose) {
  const x = back ? 38 : 21,
    y = back ? 57 : 48
  const tip = offset(x - (back ? 17 : 10) - step * (back ? 5 : 2) - strike * 2, y + 34 - strike * 6)
  const root = offset(x, y)
  s.poly(
    K,
    ...root(6, 4, 5, 10, 2, 17, -5, 22),
    ...tip(2, -6, 3, -2, 7, 0, 1, 0, -4, -3, -6, -9, 0, -14),
    ...root(-5, 13, -6, 7, -5, 2, 0, -1),
  )
  s.line(P, ...root(-4, 6, -3, 12, -5, 17), ...tip(-3, -9, -3, -5))
  s.line(P, ...root(-2, 2, 0, 6, 0, 13, -3, 18), ...tip(0, -7, 0, -3, 2, -2))
  s.line(P, ...root(4, 6, 3, 13, -1, 19))
}

// A dark headstall frames the blaze. Long ears, a deep cheek and a low bit
// give the horse a separate silhouette even behind the rider's shoulder.
function head(s: Surface, { black, back, step, strike }: Pose) {
  const x = (back ? 54 : 52) + 6 * strike
  const y = (back ? 24 : 31) + step * 2 - strike * 12
  const h = offset(x, y)
  const c = black ? K : P,
    t = 1 - c
  const base = (back ? 53 : 62) - 17 * strike
  const mane = h(-20, 21, -16, 9, -18, 12, -15, 2, -12, -3, -8, -6, -1, -4, -7, 17)
  s.poly(K, 31, base, ...mane, 41, base + 1)
  s.line(P, ...h(-15, 10, -12, 1, -9, -2, -5, -3))
  s.line(P, ...h(-13, 17, -10, 3, -8, 0))
  const neck = h(-12, 13, -9, 4, -6, 0, 4, 3, 5, 15, 2, 17, 0, 23)
  s.shape(c, 31, base - 2, ...neck, 53, base + 1, 49, base + 5, 40, base + 6)
  s.poly(tone(black ? 0.18 : 0.8), ...h(-5, 11, 2, 16, 1, 21), 47, base + 4, 51, base - 2)
  s.line(t, ...h(-10, 13, -6, 19, -3, 20))
  if (black) s.line(P, ...h(-8, 17, -5, 22, -1, 24))
  s.line(t, 31, base - 5, 42, base, 50, base, 54, base - 3)
  s.line(t, 31, base - 2, 42, base + 3, 49, base + 3, 54, base)
  orb(s, 46, base + 2, 3, 3, !black)
  // Brow, ears, cheek and tapered nose.
  const ears = h(-7, 3, -7, -10, -4, -8, -2, -4, 3, -4, 8, -10, 7, -4, 8, 0)
  const nose = h(10, 3, 10, 7, 17, 17, 17, 21, 14, 24, 10, 23, 3, 16, -2, 15, -6, 12, -7, 7)
  s.shape(c, ...ears, ...nose)
  s.poly(tone(black ? 0.2 : 0.84), ...h(-6, 4, -1, 10, 3, 12, 3, 15, -2, 14, -6, 10))
  s.line(t, ...h(-5, -6, -5, -3, -4, -2))
  s.line(t, ...h(-5, 1, 1, -1, 7, 0))
  s.line(t, ...h(-4, 1, 0, 9, 7, 19))
  s.poly(K, ...h(-1, 4, 4, 2, 6, 3, 5, 6, 2, 7, 1, 6))
  s.line(P, ...h(1, 4, 3, 3, 5, 3))
  s.rect(x + 2, y + 5, 2, 1, P)
  s.line(t, ...h(7, 4, 9, 9, 13, 14))
  if (black) {
    s.line(P, ...h(-5, 8, -4, 11, -1, 13, 3, 13))
    s.line(P, ...h(-2, -2, 4, -3, 5, -2))
    s.line(P, ...h(4, 8, 7, 11))
  }
  s.line(t, ...h(6, 16, 13, 12))
  s.line(t, ...h(7, 18, 14, 14))
  s.line(t, ...h(14, 17, 13, 19, 15, 18))
  s.line(t, ...h(10, 21, 14, 21, 15, 20))
  s.line(K, 35, base - 18, 45, base - 9, ...h(7, 19))
  s.line(P, 35, base - 17, 45, base - 8, ...h(7, 20))
  orb(s, x + 7, y + 19, 2, 2, false)
}

function armour(s: Surface, { black, back, step, strike }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  const x = (back ? 36 : 31) + strike * 2,
    y = 21 - strike * 2 - step
  const path = offset(x, y)

  // Plume, turned helm and shoulders.
  const plume = path(4, -9, -2, -12, -10, -10, -17, -1, -17, -5, -24, 1)
  s.shape(t, ...plume, ...path(-23, -8, -18, -13, -12, -16, -5, -17, 1, -15, 5, -11))
  s.line(c, ...path(-22, -5, -15, -12, -9, -14, -5, -14, 0, -13))
  s.line(c, ...path(-17, -6, -12, -11, -9, -12))
  orb(s, x + 3, y - 10, 3, 3, false)
  orb(s, x, y + 18, 11, 14, black)
  orb(s, x - 10, y + 15, 7, 7, black)
  s.line(t, ...path(-15, 15, -13, 17, -8, 18, -5, 17))
  if (black) s.line(P, ...path(-15, 11, -12, 9, -9, 9))

  orb(s, x, y + 9, 10, 4, !black)
  orb(s, x, y, 9, 10, black)
  if (back) {
    s.line(t, ...path(-8, 4, -4, 6, 4, 6, 8, 4))
    s.line(t, ...path(-8, 1, -3, 3, 4, 3, 9, 1))
    s.line(t, ...path(1, -8, 0, -4, 0, 1))
    if (black) s.line(P, ...path(-6, -5, -3, -8, 1, -8))
  } else {
    s.shape(K, ...path(-6, -1, 8, -3, 12, 2, 8, 9, 5, 11, -2, 9))
    s.line(P, ...path(-5, 1, 2, -1, 8, -1, 10, 1))
    s.line(P, ...path(-4, 3, 3, 2, 10, 3))
    for (let i = -1; i <= 7; i += 3) s.line(P, ...path(i, 4, i, 7))
    orb(s, x - 6, y, 2, 2, false)
    if (black) {
      s.line(P, ...path(-6, -4, -4, -6, 0, -8, 4, -8))
      s.line(P, ...path(-1, -5, 6, -6))
      s.line(P, ...path(1, 9, 5, 10, 9, 7))
    }
  }
  const arm = back ? 48 : 42
  limb(s, arm, 34, 6, arm + 5, 43, 4, black)
  orb(s, arm, 34, 7, 6, black)
  s.line(t, arm - 5, 35, arm - 2, 37, arm + 3, 37, arm + 5, 35)
  orb(s, arm + 5, 44, 4, 5, black)
  s.line(t, arm + 3, 43, arm + 7, 43)
  if (black) {
    s.line(P, arm - 3, 30, arm, 29, arm + 4, 31)
    s.line(P, arm + 4, 39, arm + 7, 41)
  }
}

function escutcheon(s: Surface, { black, back, step, strike }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  // The shield curves around the shoulder.
  const sx = (back ? 34 : 24) - strike
  const sy = (back ? 48 : 49) - step - strike * 6
  const shield = offset(sx, sy)
  s.shape(K, ...shield(-12, -9, -1, -13, 11, -10, 11, 0, 9, 7, 0, 14, -9, 8, -12, 1))
  s.line(P, ...shield(-11, -8, -1, -12, 10, -9, 10, 0, 8, 6, 0, 12, -8, 7, -11, 0, -11, -8))
  s.shape(c, ...shield(-10, -7, -1, -11, 9, -8, 9, 0, 7, 6, 0, 11, -7, 6, -10, 0))
  s.rect(sx - 2, sy - 10, 4, 20, t)
  s.rect(sx - 9, sy - 4, 18, 4, t)
}

// The cloth covers the croup and flares at the knee.
function cloth(s: Surface, { black, back, step }: Pose) {
  const c = black ? K : P,
    t = 1 - c
  const left = back ? 22 : 12,
    right = back ? 57 : 39
  const length = back ? 73 : 70
  const center = back ? 41 : 24
  const hip = offset(center, length)
  const top = [left, 50, left + 6, 44, right - 8, 43, right, 52]
  s.shape(c, ...top, right + step, length - 9, ...hip(6, -2, 0, 1, -9, -1), left + step, length - 7)
  s.line(t, left + step + 1, length - 12, ...hip(-8, -5, 0, -3, 6, -5), right + step - 1, length - 13)
  s.line(t, left + step + 1, length - 10, ...hip(-8, -3, 0, -1, 6, -3), right + step - 1, length - 11)
}

export function rider(s: Surface, p: Pose) {
  const { black, back, strike } = p
  if (!back) tail(s, p)
  legs(s, p, false)
  limb(s, back ? 51 : 24, 51, 12, 40, 56 - 15 * strike, 15, black)
  if (back) head(s, p)
  legs(s, p, true)
  orb(s, 40, 57 - 15 * strike, 16, 12, black, false)
  cloth(s, p)

  const knee = back ? 52 : 27,
    height = 52 - 7 * strike
  const boot = offset(back ? 52 : 26, height)
  limb(s, 34, 46 - 5 * strike, 6, knee, height, 4, black)
  limb(s, knee, height, 4, back ? 51 : 24, 63 - 7 * strike, 3, black)
  orb(s, knee, height, 5, 5, black)
  s.shape(K, ...boot(-4, 9, 1, 9, 5, 12, 5, 15, -5, 15))
  s.line(P, ...boot(-4, 13, 3, 13))
  if (black) {
    s.line(P, ...boot(-3, -3, -1, -4, 2, -3, 3, -1))
    s.line(P, ...boot(-4, 1, -3, 3, 2, 2))
    s.line(P, ...boot(-3, 5, -3, 9, 1, 10))
  }
  if (back) tail(s, p)
  armour(s, p)
  if (!back) head(s, p)
  escutcheon(s, p)
}
