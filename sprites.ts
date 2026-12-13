import { tower } from './keep.ts'
import { rider } from './cavalry.ts'
import { tone, orb, limb } from './model.ts'
import type { Role } from 'chessops/types'
import { Surface, K, P } from './ink.ts'

// Original cels, drawn from the boots up. All register on (40,100).
// Front and back are separate from livery so either army can face the viewer.
export interface Pose {
  black: boolean
  back: boolean
  step: number
  strike: number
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

function soldier(s: Surface, { black, back, step, strike }: Pose) {
  const shine = black ? P : K
  const x = 39 + Math.round(7 * strike),
    y = Math.round(5 * strike)
  for (const d of [-1, 1]) {
    const knee = 40 + 8 * d + Math.round(step * 2),
      foot = 40 + 9 * d + Math.round(6 * d * strike)
    const bottom = 99 + d - Math.max(0, d * step) * 7
    limb(s, 40 + d * 7, 68, 6, knee, 82, 5, true)
    limb(s, knee, 81, 4.5, foot, bottom - 5, 3, false)
    orb(s, foot + d, bottom - 4, 5, 4, false)
    s.line(K, foot - 4, bottom - 2, foot + 4, bottom - 2)
    if (back) s.rect(knee - 4, 80, 9, 2)
    else orb(s, knee, 82, 5, 4, black)
  }
  // Flared fauld under a cinched leather belt.
  orb(s, x, 68, 15, 7, black)
  if (black) s.line(P, x - 12, 70, x - 7, 72, x + 7, 72, x + 12, 70)
  if (black) orb(s, x, 65, 13, 6, true)
  orb(s, x, 61, 12, 6, true)
  orb(s, x, y + 49, 14, 14, black)
  if (back && !black) s.poly(P, x - 9, 48, x - 2, 47, x + 8, 47, x + 9, 55, x + 4, 59, x - 6, 58)
  if (black) s.line(P, x - 10, 59 + y, x - 5, 61 + y, x + 4, 61 + y, x + 9, 59 + y)
  if (!back) {
    s.rect(x - 3, 62, 7, 5, P)
    s.rect(x - 2, 63, 5, 3)
    s.rect(x - 1, 64, 3, 1, P)
  }
  // The free hand rests at the hip. Riveted pauldrons pivot over the elbows.
  for (const d of [-1, 1]) {
    const reach = d === 1 ? strike : 0
    const elbow = x + d * (18 - strike * 3)
    const hy = 61 - 9 * reach - step * d
    const hx = d === 1 ? 62 - 2 * reach : x - 16 - step - strike * 5
    limb(s, x + 13 * d, 46 + y, 5, elbow, 55 + y, 4, true)
    limb(s, elbow, 55 + y, 5, hx, hy, 4, black)
    orb(s, x + 14 * d, 47 + y, 7, 6, false)
    orb(s, x + 14 * d, 43 + y, 7, 6, black)
    if (d === 1) pike(s, hx, hy, strike)
    orb(s, hx, hy, 4, 5, black)
    s.line(shine, hx - 2, hy, hx + 2, hy - 1)
    s.line(shine, hx - 2, hy + 2, hx + 2, hy + 1)
  }
  // Ring gorget and smooth steel sallet with a barred face.
  orb(s, x, 41 + y, 13, 6, black)
  orb(s, x, 39 + y, 12, 6, false)
  if (black) s.line(P, x - 10, 45 + y, x - 5, 47 + y, x + 5, 47 + y, x + 10, 45 + y)
  orb(s, x, 31 + y, 10, 11, false)
  orb(s, x, 29 + y, 10, 10, false, false)
  if (back) {
    s.oval(x, 35 + y, 8, 3, black ? K : P)
    s.line(K, x - 7, 38 + y, x - 5, 39 + y, x + 5, 39 + y, x + 7, 38 + y)
  } else {
    orb(s, x + 1, 34 + y, 9, 8, false)
    for (let i = -6; i <= 6; i += 3) s.line(K, x + i + 1, 33 + y, x + i + 1, 39 + y - Math.abs(i) / 3)
    s.line(P, x - 7, 32 + y, x, 31 + y, x + 8, 32 + y)
  }
  orb(s, x, 29 + y, 12, 4, false)
  orb(s, x, 26 + y, 10, 7, black, black)
  if (black) s.line(P, x + 8, 26 + y, x + 8, 28 + y, x - 6, 28 + y)
  s.line(K, x - 10, 30 + y, x - 7, 31 + y, x + 7, 31 + y, x + 10, 30 + y)
  s.line(P, x - 7, 25 + y, x - 4, 22 + y, x - 2, 22 + y)
  // Short curled feather in a gilt socket.
  orb(s, x, 19 + y, 3, 3, false)
  const w = step * 2
  limb(s, x, 17 + y, 2, x + 2 + w, 11 + y, 4, false)
  limb(s, x + 2 + w, 11 + y, 4, x + 4 + w, 9 + y, 5, false)
  orb(s, x + 4 + w, 10 + y, 6, 6, false)
  s.line(K, x, 16 + y, x + 4 + w, 11 + y, x + 4 + w, 8 + y)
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
        const light = 0.75 * z - 0.52 * u + (folds ? 0.29 * pleat : 0)
        const ink = black ? tone((light - 0.76) * 1.05) : tone(0.4 + light)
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

function portrait(s: Surface, back: boolean, beard: boolean) {
  // Face framed by rolls of hair falling behind the ears.
  orb(s, 40, 29, 12, 13, true)
  for (const d of [-1, 1]) {
    for (let j = 0; j < 3; j++) orb(s, 40 + d * (10 + (j % 2)), 27 + j * 5, 4, 5, true)
  }
  if (back) {
    s.oval(40, 30, 12, 10, K)
    for (let i = -1; i <= 1; i++) {
      const x = 40 + i * 6
      s.line(P, x - 2, 29, x + 1, 31, x, 35, x - 2, 37, x, 39)
      s.line(P, x - 1, 29, x + 2, 31, x + 1, 35)
    }
    return
  }
  s.shape(P, 31, 23, 48, 22, 49, 30, 46, 37, 42, 40, 38, 40, 32, 34)
  for (const d of [-1, 1]) {
    const x = 40 + 4 * d
    s.line(K, x - 2 * d, 28, x + d, 26, x + 3 * d, 27)
    s.rect(x - 1, 29, 2, 2)
    s.line(K, x - d, 29, x + d, 29)
    if (!beard) orb(s, 40 + d * 11, 37, 2, 3, false)
  }
  s.line(K, 40, 29, 39, 33, 41, 33)
  if (!beard) {
    s.line(K, 37, 35, 39, 36, 42, 36, 44, 35)
    s.dot(40, 37)
    return
  }
  s.shape(
    P,
    30,
    30,
    35,
    35,
    40,
    34,
    45,
    35,
    49,
    30,
    49,
    40,
    47,
    44,
    46,
    42,
    44,
    48,
    43,
    46,
    40,
    52,
    36,
    47,
    35,
    43,
    34,
    45,
    31,
    40,
  )
  s.line(K, 34, 38, 38, 36, 40, 37, 42, 36, 46, 38)
  s.line(K, 38, 39, 42, 39)
  s.line(K, 34, 39, 36, 42)
  s.line(K, 40, 43, 40, 47)
  s.line(K, 46, 39, 44, 43)
}

function crown(s: Surface, king: boolean) {
  if (king) {
    s.oval(40, 16, 16, 10, K)
    for (const d of [-1, 1]) {
      for (const w of [7, 14]) {
        const x = 40 + w * d
        s.line(P, 40 + 2 * d, 8, x - 3 * d, 10, x, 13, x, 16, x - 3 * d, 20)
        s.line(P, 40 + 3 * d, 8, x - 2 * d, 10, x + d, 13, x + d, 16, x - 2 * d, 20)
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

// The king's heavy mantle closes at the breast. The queen wears a standing
// collar and a fitted gown with a long braid tied in a ribbon.
function monarch(s: Surface, p: Pose, king: boolean) {
  const { black, back, step, strike } = p
  const contrast = black ? P : K
  const r = king ? 24 : 20
  hem(s, r, step, true)
  drape(
    s,
    p,
    king
      ? [
          [35, 13],
          [43, 18],
          [58, 17],
          [75, 16],
          [83, 17],
          [92, 22],
        ]
      : [
          [35, 10],
          [44, 13],
          [57, 8],
          [63, 12],
          [68, 12],
          [78, 10],
          [86, 13],
          [92, 18],
        ],
    king ? 0 : 3,
  )
  for (const d of [-1, 1]) {
    const x = 40 + (king ? 18 : 15) * d
    const reach = d === 1 ? strike : 0
    const ex = x + 2 * d + reach * 3,
      ey = 56 + step * d - 8 * reach
    limb(s, x, 44, 6, ex, ey, king ? 6 : 4, black)
    if (!king) {
      orb(s, x, 42, 7, 8, black)
      s.line(contrast, x - 4, 47, x, 49, x + 4, 47)
    }
    if (!back) {
      const hx = 40 + d * (king ? 5 : 10) + reach * 22,
        hy = king ? 56 - 18 * reach : 54 - 25 * reach
      limb(s, ex, ey, king ? 7 : 5, hx, hy, 5, black)
      const cuffX = hx + (ex - hx) * 0.42,
        cuffY = hy + (ey - hy) * 0.42
      orb(s, cuffX, cuffY, 6, 6, false)
      if (d === 1 && strike && king) {
        const xx = hx + 6 * strike
        for (const i of [-1, 1, 0]) s.line(i ? K : P, hx - 4 + i, hy + 10, xx + i, hy - 14)
        orb(s, xx, hy - 14, 6, 6, true)
        s.rect(xx - 3, hy - 15, 7, 2, P)
        s.rect(xx - 1, hy - 17, 2, 7, P)
      }
      orb(s, hx, hy, 5, 5, false)
      s.line(K, hx - 2, hy, hx + 2, hy + 1)
    }
  }
  if (king) {
    if (back) {
      // One large light-catching plane across his back.
      drape(
        s,
        p,
        [
          [33, 12],
          [42, 21],
          [52, 20],
          [61, 17],
          [75, 15],
          [83, 17],
          [91, 22],
        ],
        0,
      )
    } else {
      for (const d of [-1, 1]) {
        for (let i = 0; i < 4; i++)
          s.line(
            i === 0 || i === 3 ? K : P,
            40 + d * (8 + i),
            43,
            40 + d * (1 + i),
            62,
            40 + d * (4 + i),
            79,
            40 + step * 4 + d * (13 + i),
            92,
          )
      }
    }
    orb(s, 40, 39, 23, 9, false)
    for (let i = -4; i <= 4; i++) {
      const x = 40 + i * 5,
        y = 44 - Math.round((i * i) / 3)
      s.line(K, x, y - 1, x + 1, y + 1)
    }
  } else {
    for (const d of [-1, 1]) {
      s.shape(P, 40, 44, 40 + 20 * d, 23, 40 + 17 * d, 34, 40 + 13 * d, 41, 40 + 5 * d, 46, 40, 47)
      for (let k = 0; k < 3; k++) s.line(K, 40 + d * (17 - k * 4), 29 + k * 4, 40 + d * (13 - k * 4), 37 + k * 3)
    }
    s.line(contrast, 32, 58, 40, 60, 48, 58)
    for (let y = 65; y < 90; y += 5) s.dot(40 + (step * (y - 55)) / 11, y, contrast)
    orb(s, 40, 46, 3, 4, false)
  }
  if (king && back) {
    s.oval(40, 31, 13, 12, K)
    orb(s, 40, 38, 22, 7, false)
    for (let i = -3; i <= 3; i++) s.line(K, 40 + i * 5, 41 - Math.abs(i), 41 + i * 5, 43 - Math.abs(i))
  } else portrait(s, back, king)
  if (back && !king) {
    for (let i = 0; i < 8; i++) {
      const x = 39 + 2 * (i % 2) + (step * i) / 3,
        y = 39 + 3 * i
      s.oval(x, y, 4 - Math.floor(i / 4), 3, K)
      s.line(P, x - 2, y, x + 1, y - 1)
    }
    const x = 40 + step * 3
    s.poly(K, x - 6, 61, x, 63, x + 6, 61, x + 5, 68, x, 65, x - 5, 68)
    s.line(P, x - 2, 64, x + 2, 64)
  }
  crown(s, king)
}

export function crozier(strike: number) {
  return { x: 62 + strike * 14, y: 23 - 9 * strike }
}

function prelate(s: Surface, p: Pose) {
  const { black, back, step, strike } = p
  const c = black ? K : P,
    trim = black ? P : K
  hem(s, 18, step, false)
  drape(
    s,
    p,
    [
      [38, 13],
      [55, 13],
      [71, 14],
      [92, 16],
    ],
    5,
  )
  for (let i = -3; i <= 3; i++) {
    const x = 40 + i * 4
    s.line(trim, x, 69, x + step * 4, 94 - Math.abs(i))
  }
  for (const d of [-1, 1]) {
    const x = 40 + d * 15,
      y = 57 + step * d
    limb(s, 40 + 12 * d, 46, 6, x, y, 6, black)
  }
  // A cope with a pointed orphrey falls over the pleated alb.
  for (let u = -18; u <= 18; u++) {
    const z = Math.sqrt(1 - (u / 18) ** 2)
    const hemline = Math.round(62 + 11 * z - 0.15 * Math.abs(u))
    const start = Math.round(39 - 6 * z)
    for (let i = start; i <= hemline; i++) {
      const edge = hemline - i
      const light = z * 0.8 - u / 28
      const fill = tone(black ? light - 0.76 : light + 0.41)
      s.dot(40 + u, i, edge === 1 ? c : edge < 4 || Math.abs(u) === 18 ? trim : fill)
    }
  }
  if (back) {
    s.line(trim, 25, 48, 28, 60, 40, 69, 52, 60, 55, 48)
    for (const d of [-1, 1]) {
      const x = 40 + 5 * d,
        y = d === 1 ? 58 : 54
      s.shape(P, x - 3, 21, x + 3, 21, x + 3 + step, y - 2, x + step, y, x - 3 + step, y - 2)
      s.line(K, x, 28, x + step, y - 5)
    }
  } else {
    s.rect(37, 48, 6, 24, trim)
    s.rect(39, 48, 2, 22, c)
    portrait(s, false, true)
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
  s.rect(38, 8, 4, 12, trim)
  s.rect(34, 12, 12, 3, trim)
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
  queen: (s: Surface, p: Pose) => monarch(s, p, false),
  king: (s: Surface, p: Pose) => monarch(s, p, true),
}

export function sprite(role: Role, pose: Pose) {
  const s = new Surface(96, 104)
  cels[role](s, pose)
  return s
}
