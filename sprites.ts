import { tower } from './keep.ts'
import { rider } from './cavalry.ts'
import { tone, orb, limb, stipple } from './model.ts'
import type { Role } from 'chessops/types'
import { Surface, K, P, CLEAR } from './ink.ts'

// Original cels, drawn from the boots up. All register on (40,100).
// Front and back are separate from livery so either army can face the viewer.
export interface Pose {
  black: boolean
  back: boolean
  step: number
  strike: number
  awake?: number
  profile?: boolean
  // The title sequence uses the pawn's full stride and a separately moving crown.
  walk?: number
  bare?: boolean
}

// The pole turns in the hand. Its haft and leaf share a local coordinate system.
function pike(s: Surface, x: number, y: number, strike: number) {
  const a = strike * 1.35,
    sin = Math.sin(a),
    cos = Math.cos(a)
  const at = (length: number, width: number) => [x + length * sin + width * cos, y - length * cos + width * sin]
  const tip = 43 - 26 * strike
  for (const i of [-1, 1, 0]) s.line(i ? K : P, ...at(tip - 76, i), ...at(tip, i))
  s.shape(P, ...at(tip - 1, 0), ...at(tip + 3, -4), ...at(tip + 14, 0), ...at(tip + 3, 4))
  s.poly(K, ...at(tip - 1, 0), ...at(tip + 13, 0), ...at(tip + 3, 4))
  orb(s, x + sin * (tip - 2), y - cos * (tip - 2), 2, 2, false)
}

// The soldiers carry their weight on the rear leg. Shorter bodies leave
// the arms and faces of the court visible even before the first move.
function soldier(s: Surface, pose: Pose) {
  if (pose.profile || pose.strike) return guard(s, pose)
  const { black, back, step } = pose
  const c = black ? K : P,
    t = 1 - c
  const x = 39 + Math.round(step)
  const y = -5 - Math.abs(step)
  for (const d of [-1, 1]) {
    const stride = Math.max(0, d * step)
    const knee = 40 + 7 * d + 3 * step,
      shoe = 40 + 8 * d + 2 * step
    const z = 99 + d - 7 * stride
    limb(s, 40 + 5 * d, 73, 5, knee, 83 - 3 * stride, 4, true)
    limb(s, knee, 83 - 3 * stride, 4, shoe, z - 5, 3, false)
    if (back) {
      s.oval(knee, 82 - 3 * stride, 4, 3, K)
      s.line(P, knee - 2, 82 - 3 * stride, knee, 83 - 3 * stride, knee + 2, 82 - 3 * stride)
    } else orb(s, knee, 83 - 3 * stride, 4, 3, black)
    orb(s, shoe + d, z - 4, 5, 4, false)
    s.line(K, shoe + d - 4, z - 2, shoe + d + 4, z - 2)
    s.line(K, shoe - 3, z - 9, shoe, z - 8, shoe + 3, z - 9)
  }

  // Tassets, belt and a curved breastplate.
  s.shape(black ? tone(0.26) : P, x - 10, 62, x + 10, 62, x + 13, 74, x + 6, 77, x - 5, 77, x - 13, 74)
  s.line(t, x - 10, 73, x - 4, 75, x + 6, 75, x + 11, 73)
  s.poly(K, x - 11, 63, x + 11, 63, x + 11, 68, x + 4, 72, x - 6, 72, x - 11, 68)
  orb(s, x, y + 56, 12, 15, black)
  if (!black) s.poly(P, x - 10, 48, x + 10, 48, x + 9, 60, x + 5, 64, x - 5, 64, x - 9, 60)
  if (black) {
    s.poly(K, x - 11, 47, x + 11, 46, x + 10, 59, x + 5, 65, x - 7, 65, x - 11, 60)
    s.poly(tone(0.32), x - 10, 49, x - 4, 54, x + 3, 54, x + 9, 49, x + 6, 61, x, 64, x - 7, 61)
    s.line(P, x - 8, 58, x - 5, 61, x - 3, 61)
  }
  if (black) s.line(P, x - 10, 64, x - 5, 66, x + 5, 66, x + 9, 64)
  if (!back) {
    s.rect(x - 2, 67, 6, 4, P)
    s.rect(x - 1, 68, 4, 2, K)
  }
  // Crook of the free arm, knuckles curled against the hip.
  const hand = x - 16 - step
  limb(s, x - 13, 52 + y, 4, x - 19, 63 + y, 4, black)
  limb(s, x - 19, 63 + y, 4, hand, 66 + step, 3, black)
  orb(s, hand, 66 + step, 4, 4, black)
  s.line(t, hand - 2, 65 + step, hand + 1, 66 + step)
  const hx = 59,
    hy = 61 - step
  limb(s, x + 12, 50 + y, 4, x + 15, 61, 4, true)
  limb(s, x + 15, 61, 4, hx, hy, 4, black)
  for (const d of [-1, 1]) {
    const arm = x + 13 * d,
      base = 52 + y - d
    orb(s, arm, base + 2, 6, 5, false)
    orb(s, arm, base, 6, 5, black)
    if (black) {
      s.oval(arm, base, 5, 4, K)
      s.line(P, arm - 4, base - 1, arm, base - 3, arm + 2, base - 3)
    }
    s.line(t, arm - 4, base + 1, arm, base + 2, arm + 4, base + 1)
  }
  pike(s, hx, hy, 0)
  orb(s, hx, hy, 4, 5, black)
  for (const j of [-1, 1]) s.line(t, hx - 2, hy + j, hx + 2, hy + j - 1)
  // Rounded sallet, with a narrow sight slit and a fluted visor.
  const h = x
  orb(s, h, 49 + y, 12, 5, black)
  if (black) s.oval(h, 49 + y, 11, 5, K)
  orb(s, h, 47 + y, 10, 5, false)
  if (!black) s.line(K, h, 56 + y, h, 68 + y)
  orb(s, h, 41 + y, 9, 9, black)
  if (back) {
    s.line(t, h - 7, 44 + y, h - 3, 46 + y, h + 4, 46 + y, h + 8, 44 + y)
  } else {
    orb(s, h + 2, 44 + y, 8, 6, false)
    for (let i = -4; i <= 5; i += 3) s.line(K, h + i + 2, 43 + y, h + i + 2, 47 + y)
    s.line(K, h - 6, 41 + y, h + 8, 41 + y, h + 9, 43 + y)
    s.line(K, h - 6, 42 + y, h + 7, 42 + y)
  }
  orb(s, h, 38 + y, 10, 3, black)
  orb(s, h, 37 + y, 9, 7, black, false)
  if (black)
    s.poly(tone(0.52), h - 8, 36 + y, h - 5, 32 + y, h + 2, 31 + y, h + 7, 35 + y, h + 8, 37 + y, h - 7, 37 + y)
  if (black) s.line(P, h - 7, 37 + y, h, 37 + y, h + 7, 37 + y)
  s.line(t, h - 8, 38 + y, h - 1, 39 + y, h + 9, 38 + y)
  s.line(P, h - 6, 35 + y, h - 3, 32 + y, h - 1, 32 + y)
  // A swept brush crest catches the light along its spine.
  const tail = h - 8 - step * 2
  orb(s, h, 30 + y, 3, 2, false)
  s.shape(
    black ? tone(0.36) : P,
    h - 2,
    29 + y,
    tail + 4,
    22 + y,
    tail,
    24 + y,
    tail - 3,
    27 + y,
    tail - 2,
    20 + y,
    tail + 2,
    16 + y,
    h - 1,
    13 + y,
    h + 4,
    17 + y,
    h + 3,
    24 + y,
    h + 1,
    29 + y,
  )
  s.line(t, h, 27 + y, h, 21 + y, tail + 4, 19 + y, tail + 1, 21 + y)
  s.dot(h + 1, 24 + y, t)
}

// A separate three-quarter pose for the instant the soldiers face off.
// Bend the forward knee under the visor, and let the plume trail behind.
function guard(s: Surface, { black, step, strike: q, walk }: Pose) {
  const x = 39 + Math.round(q * 8),
    y = 32 + Math.round(q * 7)
  const c = black ? K : P,
    t = 1 - c
  for (const d of [-1, 1]) {
    let shoe = 40 + d * (11 + 5 * q) + step * 3
    let knee = shoe + 4
    let z = 99 + d - Math.max(0, 6 * step * d)
    if (walk !== undefined) {
      // Swing on the first half of the cycle. Plant the heel for the second.
      const beat = (walk + (d < 0 ? 1 : 0)) % 2
      const stride = beat < 1 ? beat * beat * (3 - 2 * beat) * 2 - 1 : 3 - beat * 2
      const lift = beat < 1 ? Math.sin(beat * Math.PI) : 0
      shoe = 39 + stride * 7.84 + d * 2
      knee = 41 + (shoe - 40) * 0.57 + 5 * lift
      z = 99 + d - 6 * lift
    }
    limb(s, 40 + d * 4, 71, 5, knee, 82, 4, true)
    limb(s, knee, 82, 4, shoe, z - 4, 4, false)
    orb(s, knee, 82, 5, 4, black)
    s.shape(P, shoe - 4, z - 5, shoe + 3, z - 7, shoe + 9, z - 3, shoe + 9, z, shoe - 4, z)
    s.line(K, shoe + 3, z - 5, shoe + 4, z - 2)
  }
  limb(s, x + 7, y + 19, 5, 56, 63, 4, true)
  s.shape(c, 29, 63, 49, 63, 55, 75, 38, 79, 24, 76)
  s.line(t, 26, 74, 38, 76, 52, 73)
  s.poly(K, 28, 63, 50, 63, 51, 69, 38, 72, 27, 69)
  s.rect(45, 67, 5, 3, P)
  limb(s, x, y + 18, 11, 40, 58, 9, black)
  s.line(t, x + 9, y + 20, 47, 63, 43, 65)
  const hx = 57 + q * 3,
    hy = 60 - q * 3 - step
  pike(s, hx, hy, q)
  orb(s, hx, hy, 4, 5, black)
  s.line(t, hx - 3, hy, hx + 2, hy)
  const elbow = x - 12 - 5 * q
  limb(s, x - 9, y + 20, 5, elbow, 63, 4, black)
  limb(s, elbow, 63, 4, x - 2, 65, 4, black)
  orb(s, x - 1, 65, 4, 4, false)
  orb(s, x - 8, y + 17, 9, 7, black)
  s.line(t, x - 16, y + 17, x - 11, y + 21, x - 4, y + 21)
  orb(s, x + 1, y, 10, 10, black)
  s.shape(P, x - 3, y + 1, x + 10, y - 1, x + 14, y + 6, x + 8, y + 13, x, y + 10)
  s.poly(K, x - 2, y + 2, x + 10, y, x + 11, y + 2, x + 1, y + 4)
  for (let i = 2; i <= 10; i += 3) s.line(K, x + i, y + 6, x + i + 1, y + 9)
  orb(s, x - 3, y + 3, 2, 2, false)
  s.line(t, x - 8, y, x - 6, y - 4, x - 2, y - 6, x + 4, y - 6)
  s.shape(
    c,
    x - 3,
    y - 9,
    x - 9,
    y - 15,
    x - 16,
    y - 14,
    x - 22,
    y - 9,
    x - 19,
    y - 18,
    x - 13,
    y - 22,
    x - 5,
    y - 21,
    x + 2,
    y - 16,
    x + 1,
    y - 9,
  )
  s.line(t, x - 1, y - 13, x - 7, y - 18, x - 13, y - 19, x - 17, y - 16)
  orb(s, x - 1, y - 10, 3, 2, false)
}

// A garment is turned around its spine with an elliptical hem. The folds
// spread with the cloth, so pleats stay continuous down to a moving train.
function drape(s: Surface, { black, step }: Pose, profile: number[][], folds: number) {
  for (let k = 1; k < profile.length; k++) {
    const [y0, r0] = profile[k - 1],
      [y1, r1] = profile[k]
    for (let y = y0; y < y1; y++) {
      const t = (y - y0) / (y1 - y0)
      const r = r0 + (r1 - r0) * t
      const sway = step * Math.max(0, (y - 55) / 11)
      for (let i = -Math.floor(r); i <= r; i++) {
        const u = i / r,
          z = Math.sqrt(1 - u * u)
        const pleat = Math.sin(folds * u * Math.PI + 0.06 * y)
        const light = 0.77 * z - 0.54 * u + (folds ? 0.38 * pleat : 0)
        const ink = black ? tone((light - 0.85) * 1.2) : tone(0.32 + light)
        s.dot(40 + i + sway, y + Math.round(4 * z), r - Math.abs(i) < 1 ? K : ink)
      }
    }
  }
}

// Rolled ermine border at the foot of the robe.
function hem(s: Surface, r: number, step: number, spotted: boolean) {
  const x = 40 + 4 * step
  orb(s, x, 94, r, 6, false)
  for (let i = -r + 2; i <= r - 2; i++) {
    const y = 90 + Math.round(5 * Math.sqrt(1 - (i / r) ** 2))
    s.dot(x + i, y, K)
    if (spotted && i % 6 === 0) s.line(K, x + i, y + 1, x + i + 1, y + 3)
  }
}

// Heads are inked at their displayed resolution. Leave a pixel of paper
// around an eye or a mouth so its expression survives the board pattern.
function kingFace(s: Surface) {
  s.oval(40, 29, 15, 14, K)
  for (const d of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const x = 40 + d * (12 + (i % 2)),
        y = 26 + i * 6
      orb(s, x, y, 5, 5, true)
      s.line(P, x - 2, y + 1, x, y + 2, x + 2, y, x + 1, y - 1)
    }
  s.shape(P, 31, 21, 49, 21, 51, 29, 49, 35, 42, 42, 33, 36, 30, 27)
  s.poly(tone(0.53), 31, 22, 35, 22, 33, 28, 35, 32, 31, 31)
  s.line(K, 33, 26, 36, 25, 41, 27, 43, 27, 47, 25, 49, 26)
  s.rect(37, 28, 2, 2)
  s.rect(46, 28, 2, 2)
  s.line(K, 42, 27, 45, 32, 43, 33, 40, 33)
  s.line(K, 33, 30, 36, 31, 37, 31)
  // Two curls of swept moustache and a forked beard.
  const beard = [29, 32, 35, 36, 41, 34, 48, 36, 52, 32, 51, 43, 47, 49, 45, 47, 41, 55, 35, 47, 34, 49, 30, 42]
  s.shape(P, ...beard)
  s.poly(tone(0.52), 30, 35, 34, 41, 39, 49, 35, 45, 34, 47, 31, 41)
  s.poly(K, 32, 38, 36, 38, 40, 34, 43, 34, 48, 37, 51, 36, 49, 39, 45, 38, 42, 36, 38, 39, 35, 40)
  s.line(K, 39, 40, 42, 39, 45, 40)
  s.line(K, 37, 42, 38, 46)
  s.line(K, 47, 41, 45, 44, 44, 46)
  s.line(K, 41, 44, 41, 49)
}

function queenFace(s: Surface, back: boolean, black: boolean) {
  // A fall of pale ringlets below the circlet.
  if (!black && back) {
    s.shape(P, 27, 20, 53, 20, 54, 33, 51, 40, 45, 44, 35, 44, 28, 39, 26, 33)
    for (let i = -2; i <= 2; i++) {
      const x = 40 + 5 * i
      s.line(K, x, 26, x - 2, 31, x + 1, 35, x - 1, 40, x - 3, 41)
      s.line(tone(0.4), x + 1, 31, x + 3, 36, x + 2, 38)
    }
    return
  }
  s.oval(40, 28, 13, 13, K)
  for (const d of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = 40 + d * (11 - (i % 2)),
        y = 25 + 5 * i
      s.oval(x, y, 4, 5, K)
      s.line(P, x - 2, y, x, y - 2, x + 2, y - 1)
    }
  }
  if (back) {
    for (let i = -2; i <= 2; i++) {
      const x = 40 + 4 * i
      s.line(P, x - 1, 26, x + 1, 28, x, 31, x - 2, 34)
      s.dot(x - 1, 35, P)
    }
    return
  }
  s.shape(P, 33, 23, 38, 24, 44, 21, 50, 25, 49, 32, 44, 39, 41, 40, 35, 36, 32, 31)
  s.line(K, 31, 29, 34, 27, 38, 27)
  s.line(K, 43, 27, 46, 26, 49, 27)
  // Arched brows and side glance.
  s.line(K, 34, 29, 36, 30, 39, 30)
  s.line(K, 44, 30, 47, 29, 48, 28)
  s.dot(38, 31)
  s.dot(46, 30)
  s.line(K, 42, 29, 43, 33, 41, 33)
  s.line(K, 39, 35, 42, 36, 45, 35)
  s.rect(41, 37, 2, 1)
  for (const x of [30, 52]) orb(s, x, 35, 2, 3, false)
}

// A long nose above a worried, clean-shaven chin and tiny round lenses.
function bishopFace(s: Surface) {
  s.oval(40, 31, 12, 14, K)
  s.shape(P, 31, 22, 49, 21, 50, 35, 47, 40, 44, 43, 38, 42, 34, 39, 32, 34)
  s.poly(tone(0.56), 31, 25, 35, 26, 35, 34, 40, 41, 36, 39, 33, 34)
  s.oval(30, 31, 3, 4, P, K)
  s.line(K, 33, 26, 35, 25, 38, 25)
  s.line(K, 44, 25, 47, 25, 49, 27)
  s.line(K, 29, 30, 49, 30)
  for (const x of [37, 47]) {
    s.oval(x, 30, 4, 4, K)
    s.oval(x, 30, 3, 3, P)
    s.rect(x, 29, 2, 2, K)
  }
  s.shape(P, 41, 29, 44, 33, 46, 35, 42, 36, 40, 35)
  s.line(K, 39, 39, 42, 38, 45, 38)
  s.line(K, 31, 32, 32, 34)
  s.line(P, 29, 27, 28, 31, 29, 35, 32, 36)
}

export function crown(s: Surface, king: boolean, silver: boolean) {
  if (king) {
    s.oval(40, 16, 16, 10, K)
    for (const d of [-1, 1]) {
      for (const w of [7, 14]) {
        const x = 40 + w * d
        s.line(P, 40 + 2 * d, 8, x - 3 * d, 10, x, 13, x, 16, x - 3 * d, 20)
        s.line(P, 40 + 3 * d, 8, x - 2 * d, 10, x + d, 13, x + d, 16, x - 2 * d, 20)
      }
    }
    if (silver) {
      for (const d of [-1, 1]) {
        s.line(P, 40 + 9 * d, 10, 40 + 11 * d, 13, 40 + 11 * d, 17, 40 + 10 * d, 18)
        s.line(P, 40 + 2 * d, 10, 40 + 3 * d, 13, 40 + 3 * d, 17)
      }
    }
    s.rect(38, 1, 4, 9)
    s.rect(35, 3, 10, 3)
    orb(s, 40, 9, 3, 3, false)
  } else {
    s.shape(P, 28, 23, 23, 9, 32, 17, 32, 7, 37, 14, 40, 3, 44, 14, 49, 7, 48, 17, 57, 9, 52, 23)
    for (const i of [-2, -1, 0, 1, 2]) orb(s, 40 + i * 8, 4 + Math.abs(i) * 3, 2, 2, true)
    s.oval(40, 14, 2, 3, K)
  }
  s.rect(28, 19, 25, 6)
  s.line(P, 29, 22, 34, 21, 46, 21, 51, 22)
  for (let i = -2; i <= 2; i++) s.oval(40 + i * 5, 22, i === 0 ? 3 : 2, i === 0 ? 3 : 2, P, K)
}

// The velvet mantle hangs in a single long sweep at the back. In front,
// two broad rolls of ermine frame the hands beneath the beard.
function king(s: Surface, p: Pose) {
  const { black, back, step, strike } = p
  const trim = black ? P : K
  hem(s, 24, step, true)
  for (const d of [-1, 1]) {
    const ex = 40 + (back ? 20 : 19) * d,
      ey = (back ? 60 : 57) + step * d - 7 * (d === 1 ? strike : 0)
    limb(s, 40 + 16 * d, 42, 8, ex, ey, 7, black)
    s.line(trim, ex + 4 * d, ey - 6, ex + 2 * d, ey - 3, ex + 3 * d, ey + 1)
    if (back) {
      orb(s, ex - d, ey + 4, 6, 5, false)
      s.line(K, ex - 5, ey + 1, ex, ey + 2, ex + 5, ey)
    }
  }
  drape(
    s,
    p,
    [
      [35, 13],
      [44, 22],
      [52, 22],
      [62, 17],
      [71, 15],
      [82, 16],
      [92, 21],
    ],
    0,
  )
  for (const d of [-1, 1]) {
    if (back) {
      const hemX = 40 + step * 4 + 17 * d
      // The cloak falls over the sleeves, then gathers at the waist.
      s.line(trim, 40 + 18 * d, 52, 40 + 16 * d, 56, 40 + 14 * d, 66, 40 + 14 * d, 72)
      s.line(black ? tone(0.36) : tone(0.48), 40 + 15 * d, 54, 40 + 11 * d, 66, 40 + 11 * d, 76, hemX, 91)
    } else {
      const bend = 40 + step * 4
      for (let i = 6; i >= 0; i--) {
        const r = d * i
        s.line(
          i === 0 || i === 6 ? K : P,
          40 + d * 10 + r,
          40,
          40 + r,
          58,
          40 + d * 2 + r,
          74,
          bend + 6 * d + r,
          86,
          bend + d * 12 + r,
          93,
        )
      }
    }
  }
  orb(s, 40, 38, 24, 10, false)
  for (let i = -4; i <= 4; i++) {
    const x = 40 + i * 5,
      y = 44 - Math.round((i * i) / 3)
    s.line(K, x, y - 1, x + 1, y + 1)
  }
  if (back) {
    s.oval(40, 28, 14, 11, K)
    for (let i = -2; i <= 2; i++) {
      const x = 40 + 5 * i
      s.line(P, x - 1, 28, x + 1, 31, x, 33, x - 2, 32)
    }
    s.shape(P, 17, 38, 21, 34, 30, 35, 40, 36, 54, 34, 61, 35, 64, 39, 60, 46, 52, 49, 41, 50, 28, 49, 20, 46)
    for (let i = -3; i <= 3; i++) {
      const x = 40 + i * 6,
        y = 44 - Math.round((i * i) / 2)
      s.poly(K, x - 1, y + 1, x, y - 2, x + 1, y + 1)
    }
  } else {
    kingFace(s)
    for (const d of [-1, 1]) {
      const reach = d === 1 ? strike : 0
      const x = 40 + d * (5 + 22 * reach),
        y = 55 + d - 18 * reach
      const elbow = 40 + 19 * d
      limb(s, elbow, 59 - reach * 9, 8, x, y, 6, black)
      orb(s, x + 6 * d * (1 - 2 * reach), y + 2 + 4 * reach, 5, 6, false)
      if (reach) {
        const top = x + 6 * reach
        for (const i of [-1, 1, 0]) s.line(i ? K : P, x - 4 + i, y + 10, top + i, y - 14)
        orb(s, top, y - 14, 6, 6, true)
        s.rect(top - 3, y - 15, 7, 2, P)
        s.rect(top - 1, y - 17, 2, 7, P)
      }
      orb(s, x, y, 4, 4, false)
      s.line(K, x - 2, y, x + 2, y + d)
    }
  }
  if (!p.bare) crown(s, true, !black)
}

function queen(s: Surface, p: Pose) {
  const { black, back, step, strike } = p
  const t = black ? P : K
  hem(s, 20, step, true)
  // Flared train of brocade and the long point of the bodice.
  drape(
    s,
    p,
    [
      [33, 9],
      [42, 13],
      [50, 10],
      [55, 8],
      [62, 13],
      [70, 13],
      [79, 11],
      [86, 13],
      [92, 18],
    ],
    3,
  )
  const swing = 4 * step
  for (const d of [-1, 1]) {
    s.line(t, 40 + d * 7, 58, 40 + d * 10, 66, 40 + d * 8 + swing, 79, 40 + d * 13 + swing, 91)
    s.line(t, 40, 60, 40 + d * 8, 56)
    const reach = d === 1 ? strike : 0
    const elbow = 40 + 19 * d + reach * 5,
      y = 54 + 4 * d + step * d - 12 * reach
    const hand = back ? 40 + d * 12 : 40 + d * (5 + 27 * reach)
    const hy = back ? 60 + 2 * d : 54 - d * 4 - 19 * reach
    limb(s, 40 + 13 * d, 42, 5, elbow, y, 4, black)
    orb(s, 40 + d * 14, 41, 7, 7, black)
    s.line(t, 40 + d * 10, 44, 40 + d * 14, 46, 40 + d * 18, 44)
    limb(s, elbow, y, 4, hand, hy, 3, black)
    orb(s, hand, hy, 4, 4, false)
    s.line(K, hand - 2, hy - 1, hand + 1, hy)
  }
  for (const d of [-1, 1]) {
    s.shape(P, 40, 44, 40 + 22 * d, 24, 40 + 19 * d, 35, 40 + 13 * d, 41, 40 + 4 * d, 46, 40, 48)
    for (let k = 0; k < 4; k++) s.line(K, 40 + d * (19 - k * 4), 29 + k * 4, 40 + d * (15 - k * 4), 37 + k * 3)
  }
  queenFace(s, back, black)
  if (back) {
    // The braid follows the hip with a lag, ending in a velvet bow.
    let x = 40
    for (let i = 0; i < 9; i++) {
      x = 39 + 2 * (i % 2) + 4 * Math.sin(i * 0.51 - step * 0.65)
      const y = 37 + 3 * i
      s.oval(x, y, i < 5 ? 4 : 3, 3, black ? K : P, K)
      s.line(t, x - 2, y, x + 1, y - 1)
    }
    s.poly(K, x - 5, 61, x, 64, x + 6, 61, x + 5, 68, x, 65, x - 5, 68)
    s.line(P, x - 2, 64, x + 2, 64)
  } else {
    orb(s, 40, 46, 3, 4, false)
  }
  if (!p.bare) crown(s, false, !black)
}

export function crozier(strike: number) {
  return { x: 62 + strike * 14, y: 23 - 9 * strike }
}

function prelate(s: Surface, p: Pose) {
  const { black, back, step, strike } = p
  const c = black ? K : P,
    trim = black ? P : K
  for (const d of [-1, 1]) {
    const z = Math.min(100, 99 + step * d * 6)
    const x = 40 + d * 10 + step * 2
    s.rect(x - 4, 81, 9, z - 83)
    orb(s, x + d, z - 3, 6, 3, black)
    s.line(trim, x - 4, z - 2, x + 4, z - 2)
  }
  drape(
    s,
    p,
    [
      [38, 13],
      [55, 13],
      [71, 14],
      [84, 17],
    ],
    5,
  )
  for (let u = -17; u <= 17; u++) {
    const y = 88 - Math.floor((u * u) / 63)
    s.line(K, 40 + step * 3 + u, y - 2, 40 + step * 3 + u, y)
    s.dot(40 + step * 3 + u, y - 1, P)
  }
  for (let i = -2; i <= 2; i++) {
    const x = 40 + i * 6
    s.line(trim, x, 66, x - 1, 76, x + step * 3, 86 - Math.abs(i))
    s.line(trim, x + 2, 71, x + 1, 78, x + 1 + step * 3, 84 - Math.abs(i))
  }
  for (const d of [-1, 1]) {
    const x = 40 + d * 15,
      y = 57 + step * d
    limb(s, 40 + 12 * d, 46, 6, x, y, 6, black)
  }
  // A cope with a pointed orphrey falls over the pleated alb.
  for (let u = -18; u <= 18; u++) {
    const z = Math.sqrt(1 - (u / 18) ** 2)
    const hemline = Math.round(64 + 8 * z - 0.27 * u + 2 * Math.sin(u * 0.63))
    const start = Math.round(39 - 6 * z)
    for (let i = start; i <= hemline; i++) {
      const edge = hemline - i
      const light = z * 0.7 - u / 29 + 0.19 * Math.cos((u + i * 0.1) * 0.61)
      const fill = tone(black ? light - 0.76 : light + 0.41)
      s.dot(40 + u, i, edge === 1 ? c : edge < 4 || Math.abs(u) === 18 ? trim : fill)
    }
  }
  if (back) {
    for (const d of [-1, 1]) {
      s.line(trim, 40 + 16 * d, 41, 40 + 13 * d, 48, 40 + 14 * d, 56, 40 + 13 * d, 62 - 4 * d)
      s.line(trim, 40 + 10 * d, 47, 40 + 11 * d, 57, 40 + 8 * d, 64 - 3 * d)
    }
    s.oval(40, 32, 11, 5, K)
    s.oval(40, 31, 9, 4, P)
    s.line(trim, 40, 57, 40, 67)
    s.rect(37, 60, 7, 2, trim)
    for (const d of [-1, 1]) {
      const x = 40 + 6 * d,
        y = d === 1 ? 56 : 61
      const dx = step * 2 + d
      s.shape(P, x - 3, 21, x + 3, 21, x + 3 - d, 38, x + 3 + dx, y - 2, x + dx, y, x - 3 + dx, y - 2, x - 3 - d, 38)
      s.rect(x - 3 + dx, y - 5, 7, 1, K)
    }
  } else {
    s.rect(37, 48, 6, 24, trim)
    s.rect(39, 48, 2, 22, c)
    bishopFace(s)
    limb(s, 24, 56, 6, 34, 61, 5, black)
    orb(s, 34, 60, 5, 5, false)
    orb(s, 40, 59, 5, 4, false)
    s.line(K, 38, 59, 42, 59)
    s.line(K, 38, 61, 42, 61)
  }
  // High mitre and gold fillet.
  s.shape(c, 27, 25, 27, 15, 31, 10, 40, 2, 49, 10, 53, 15, 53, 25)
  s.poly(tone(black ? 0.34 : 0.56), 40, 3, 51, 15, 52, 23, 48, 21, 46, 14)
  s.rect(26, 21, 29, 5, K)
  s.rect(28, 22, 25, 2, P)
  if (!back) {
    s.rect(38, 8, 4, 12, trim)
    s.rect(34, 12, 12, 3, trim)
  } else {
    s.line(trim, 29, 18, 40, 5, 50, 18)
    s.line(trim, 32, 18, 40, 9, 47, 18)
  }
  // A crozier swings forward from the hand.
  const { x, y } = crozier(strike)
  for (const i of [-1, 1, 0]) s.line(i ? K : P, 60 + i, 92 - 9 * strike, x + i, y)
  s.oval(x - 5, y, 7, 8, K)
  s.oval(x - 5, y, 5, 6, P)
  s.oval(x - 4, y + 2, 3, 5, K)
  s.oval(x - 4, y, 1, 2, P)
  orb(s, x, y + 10, 3, 3, false)
  const hx = 61 + strike * 8,
    hy = 57 - 10 * strike
  if (strike) limb(s, 55, 58, 5, hx, hy, 4, black)
  orb(s, hx, hy, 4, 5, false)
  for (let i = 0; i < 2; i++) s.line(K, hx - 2, hy - 1 + 2 * i, hx + 2, hy + 2 * i)
}

const cels = {
  pawn: soldier,
  rook: tower,
  knight: rider,
  bishop: prelate,
  queen,
  king,
}

export function sprite(role: Role, pose: Pose) {
  const s = new Surface(96, 104)
  cels[role](s, pose)
  return s
}

// Paint a larger cel or a detached crown, using its foot or circlet as the pivot.
export function portrait(
  dst: Surface,
  cel: Surface,
  x: number,
  y: number,
  scale: number,
  flip = false,
  tilt = 0,
  anchor = 100
) {
  const cos = Math.cos(tilt),
    sin = Math.sin(tilt)
  const left = Math.round(x),
    base = Math.round(y)
  const { width, height, bits } = cel
  const at = (u: number, v: number) => (u < 0 || u >= width || v < 0 || v >= height ? CLEAR : bits[v * width + u])
  const side = Math.max(40, width - 40)
  const reach = Math.ceil((side + Math.abs(sin) * height) * scale) + 2
  const padding = Math.ceil(Math.abs(sin) * side) + 2
  for (let j = -Math.ceil((anchor + padding) * scale); j <= (height - anchor + padding) * scale; j++) {
    for (let i = -reach; i <= reach; i++) {
      const u = Math.round(((cos * i + sin * j) * (flip ? -1 : 1)) / scale) + 40
      const v = Math.round((cos * j - sin * i) / scale) + anchor
      const pixel = at(u, v)
      if (pixel !== CLEAR) dst.dot(left + i, base + j, stipple(pixel, u, v))
      else if (
        at(u - 1, v) !== CLEAR ||
        at(u + 1, v) !== CLEAR ||
        at(u, v - 1) !== CLEAR ||
        at(u, v + 1) !== CLEAR ||
        at(u - 1, v - 1) !== CLEAR ||
        at(u + 1, v - 1) !== CLEAR ||
        at(u - 1, v + 1) !== CLEAR ||
        at(u + 1, v + 1) !== CLEAR
      )
        dst.dot(left + i, base + j, P)
    }
  }
}
