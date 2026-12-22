import { Surface, K, P, MID, LIGHT, HATCH } from './ink.ts'
import { H } from './projection.ts'

// The two margins of the flat board are miniature views of opposing keeps.
// Paint both from the outer edge in, then reflect the moonlit one.
function sky(s: Surface, night: boolean, roll: (n: number) => number) {
  s.bits.fill(night ? K : P)
  if (night) {
    for (let j = 0; j < 88; j++) {
      const x = roll(s.width),
        y = 22 + roll(137)
      s.dot(x, y, P)
      if (j % 12 === 0) {
        s.rect(x - 1, y, 3, 1, P)
        s.rect(x, y - 2, 1, 5, P)
      }
    }
    s.oval(68, 69, 18, 18, P)
    s.oval(60, 62, 17, 17, K)
  } else {
    for (let i = 0; i < 56; i++) {
      const a = (i * 2 * Math.PI) / 56,
        dx = Math.sin(a),
        dy = Math.cos(a)
      const r = 17 + roll(4)
      const end = r + 3 + roll(i % 2 ? 7 : 24)
      s.line(K, 70 + r * dx, 72 + r * dy, 70 + dx * end, 72 + dy * end)
    }
    s.oval(70, 72, 14, 14, P, K)
    s.oval(70, 72, 12, 12, P, K)
  }
  for (const [x, y, w] of [
    [6, 73, 41],
    [103, 122, 31],
    [17, 143, 50],
    [62, 175, 48],
  ]) {
    const base = night ? K : P,
      edge = 1 - base
    for (let i = 0; i < 8; i++) {
      const a = x + roll(w) - w / 2,
        h = 2 + roll(7)
      s.oval(a, y, 2 * h, h, base, edge)
      s.rect(a - h, y - 1, h * 2, 2, base)
    }
    s.rect(x - w, y, w * 2, 12, base)
    for (let i = 0; i < 6; i++) {
      const l = x - w + roll(w),
        r = x + roll(w)
      s.line(i % 2 ? MID : edge, l, y + i * 2, r, y + i * 2)
    }
  }
  if (!night)
    for (const [x, y] of [
      [26, 99],
      [39, 107],
      [17, 111],
      [50, 143],
      [64, 137],
    ]) {
      s.line(K, x - 4, y - 2, x - 2, y - 2, x, y, x + 2, y - 2, x + 4, y - 3)
      s.dot(x, y + 1)
    }
}

export function tower(s: Surface, x: number, y: number, r: number, roof: number, flag?: number) {
  const a = x - r,
    b = x + r
  s.rect(a, y, 2 * r + 1, 287 - y, K)
  s.rect(a + 1, y, 2 * r - 3, 287 - y, P)
  s.rect(x + 1, y, r - 3, 287 - y, MID)
  s.rect(b - 4, y, 4, 287 - y, HATCH)
  for (let j = y + 4; j < 280; j += 5) {
    for (let i = a + 1 + (j % 2) * 4; i < b; i += 9) {
      s.line(MID, i, j, Math.min(i + 4, b), j)
      s.line(MID, i, j, i, j + 2)
    }
  }
  for (let j = y + 10; j < 265; j += 19) {
    for (const k of r < 9 ? [x - 2] : [x - 6, x + 2]) {
      s.rect(k - 1, j - 1, 5, 9, P)
      s.rect(k, j, 3, 7, K)
      s.dot(k + 1, j - 1)
      s.line(K, k - 1, j + 7, k + 3, j + 7)
    }
  }
  s.rect(a - 2, y - 1, 2 * r + 5, 6)
  s.rect(a - 1, y, 2 * r + 2, 2, P)
  s.line(K, a, y + 4, a + 4, y + 8, b - 4, y + 8, b, y + 4)
  if (roof) {
    const tip = y - roof
    s.rect(x, tip - 5, 1, 7)
    if (flag !== undefined) {
      s.rect(x, tip - 18, 1, 22, flag)
      s.oval(x, tip - 19, 1, 1, K, P)
      s.shape(
        P,
        x + 1,
        tip - 17,
        x + 8,
        tip - 19,
        x + 19,
        tip - 16,
        x + 29,
        tip - 18,
        x + 22,
        tip - 13,
        x + 27,
        tip - 10,
        x + 17,
        tip - 8,
        x + 8,
        tip - 11,
        x + 1,
        tip - 9,
      )
      s.line(K, x + 2, tip - 14, x + 8, tip - 16, x + 17, tip - 13, x + 22, tip - 13)
    }
    s.shape(K, a - 3, y - 2, x, tip, b + 3, y - 2)
    s.poly(LIGHT, a, y - 4, x, tip + 5, x - 3, y - 4)
    for (let j = y - 5; j > tip + 6; j -= 5) {
      const w = Math.round(((j - tip) * (r + 3)) / roof)
      s.line(MID, x - w + 1, j, x + w - 2, j)
    }
    s.line(P, x + 1, tip + 6, b - 1, y - 5)
  } else {
    s.rect(a - 2, y - 7, 2 * r + 5, 7)
    for (let i = a - 1; i < b; i += 6) {
      s.rect(i, y - 6, 3, 5, P)
      s.rect(i + 4, y - 7, 1, 3, P)
    }
  }
}

export function fir(s: Surface, x: number, y: number, h: number, roll: (n: number) => number) {
  s.rect(x - 1, y - h, 2, h + 1)
  for (let j = 2; j < h - 2; j++) {
    const w = Math.round((1 + j / 5) * (0.55 + roll(7) / 10))
    for (const d of [-1, 1]) s.line(K, x, y - h + j, x + w * d, y - h + j + 1 + roll(4))
  }
}

export function landscape(out: Surface, margin: number, night: boolean) {
  const width = Math.max(margin, 108)
  const crop = (width-margin)>>1
  const s = new Surface(width, H)
  let seed = night ? 23 : 77
  const roll = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  sky(s, night, roll)
  // Broken ridgelines and snow caps.
  for (let j = 0; j < 3; j++) {
    let y = 175 + j * 39
    for (let x = 0; x < width; x++) {
      y += roll(5) - 2
      const top = y + Math.round(16 * Math.cos((x + j * 11) / 9))
      s.rect(x, top, 1, 340 - top, [LIGHT, MID, HATCH][j])
      s.rect(x, top, 1, 1 + roll(4), j === 1 ? P : K)
      if (j === 0) {
        const snow = 3 + roll(9)
        s.rect(x, top + 4, 1, snow, P)
        if (x % 4 === 0) s.line(MID, x, top + snow + 4, x - 10, top + snow + 21)
      }
    }
  }
  const high = night ? 12 : 0
  tower(s, 21, 177 + high, 7, 28)
  tower(s, 64, 189 - high, 8, 28)
  tower(s, 43, 156 + high, 12, 42, night ? P : K)
  tower(s, 32, 195 - high, 9, 0)
  tower(s, 53, 211 - high, 11, 0)
  tower(s, 78, 223 - high, 7, 27)
  tower(s, 11, 227, 10, 0)
  s.rect(0, 245, 91, 42)
  s.rect(0, 247, 90, 40, LIGHT)
  for (let x = 0; x < 90; x += 8) {
    s.rect(x, 239, 6, 8)
    s.rect(x + 1, 240, 4, 6, P)
    s.rect(x, 248, 5, 4)
  }
  for (let j = 0; j < 6; j++)
    for (let i = (j % 2) * 6; i < 90; i += 12) {
      const y = 253 + j * 5
      s.line(MID, i + 1, y, Math.min(i + 11, 90), y)
      s.line(MID, i, y, i, y + 4)
    }
  const gate = night ? 39 : 50
  s.oval(gate, 269, 11, 13, P, K)
  s.rect(gate - 11, 269, 23, 14)
  s.oval(gate, 269, 9, 11, K)
  for (const d of [-1, 1]) {
    s.rect(gate + 10 * d, 268, 1, 15, P)
    tower(s, gate + 20 * d, 223, 8, night ? 0 : 28)
  }
  // The road descends through alternating terraces of dark firs and paper.
  for (let y = 282; y < H; y++) {
    const t = (y - 282) / (H - 282)
    const road = gate + Math.sin(t * 12) * (8 + 28 * t)
    const w = 4 + t * 21
    s.rect(0, y, width, 1, t < 0.25 ? MID : t < 0.7 ? LIGHT : MID)
    for (let j = 0; j < 5; j++) s.rect(roll(width), y, roll(12), 1, j % 2 ? K : P)
    s.line(P, road - w, y, road + w, y)
    if (roll(3)) s.rect(road - w + roll(3), y, roll(6), 1, K)
    if (roll(2)) s.rect(road + w - 2, y, roll(6), 1, K)
  }
  for (const [x, y, w, h] of [
    [-4, 310, 37, 16],
    [102, 331, 48, 22],
    [1, 373, 32, 36],
    [96, 424, 53, 57],
  ]) {
    const shift = night ? 6 : 0
    s.oval(x, y + shift, w, h, K)
    for (let j = 0; j < 18; j++) {
      const a = x - w + roll(w * 2)
      const b = y + shift - Math.round(h * Math.sqrt(1 - ((a - x) / w) ** 2))
      fir(s, a, b + 4, roll(h) + 7, roll)
    }
    for (let j = 0; j < h * 2; j++) {
      const v = j - h,
        dx = Math.round(w * Math.sqrt(1 - (v / h) ** 2))
      s.rect(x - dx + roll(10), y + v + shift, roll(dx + 1), 1, j % 2 ? HATCH : MID)
    }
  }
  for (let x = 0; x < width; x++) {
    const height = 18 + Math.round(9 * Math.sin(x / 12)) + roll(8)
    s.rect(x, H - height, 1, height, K)
    if (x % 5 === 0) fir(s, x, H - height + 3, roll(17) + 3, roll)
  }
  for (let y = 22; y < H; y++)
    for (let x = 0; x < margin; x++) out.dot(night ? out.width - x - 1 : x, y, s.bits[y * width + x + crop])
}
