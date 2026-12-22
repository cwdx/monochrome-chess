import { Surface, K, P, MID, LIGHT, DARK, HATCH, CLEAR } from './ink.ts'
import { sprite, crown, portrait } from './sprites.ts'
import { tower, fir } from './landscape.ts'
import { label, width } from './font.ts'
import { button } from './mac.ts'
import { drawTitle, titleWidth } from './title.ts'

// A complete, seekable 12 fps performance. The game keeps ownership of input
// and time, so skipping is a redraw, never a callback queued behind the show.
export const introDuration = 4000
export const splashDuration = 2000
export const introTick = 1000 / 12

const W = 512,
  H = 342,
  pi = Math.PI,
  round = Math.round,
  abs = Math.abs,
  min = Math.min,
  max = Math.max
const clamp = (t: number, a = 0, b = 1) => min(b, max(a, t)),
  ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a)),
  ease = (t: number) => t * t * (3 - 2 * t)

// The static backdrop is painted once. Runtime animation never advances the seed.
let seed = 849
const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n

function spark(s: Surface, x: number, y: number, r = 1, color = K) {
  s.poly(
    color,
    x,
    y - r,
    x + round(r * 0.27),
    y - round(r * 0.22),
    x + round(r * 0.7),
    y,
    x + round(r * 0.2),
    y + round(r * 0.3),
    x,
    y + r,
    x - round(r * 0.2),
    y + round(r * 0.3),
    x - round(r * 0.7),
    y,
    x - round(r * 0.22),
    y - round(r * 0.25)
  )
}

function trim(s: Surface, inset: number) {
  for (const [i, j] of [
    [K, 0],
    [P, 3],
    [K, 5],
    [P, 6],
    [K, 8],
  ]) {
    s.rect(j + inset, j, W - 2 * (j + inset), 1, i)
    s.rect(j + inset, H - j - 1, W - 2 * (j + inset), 1, i)
    s.rect(j + inset, j, 1, H - 2 * j, i)
    s.rect(W - 1 - j - inset, j, 1, H - 2 * j, i)
  }
  for (const [x, dx] of [
    [inset, 1],
    [W - 1 - inset, -1],
  ])
    for (const [y, dy] of [
      [0, 1],
      [H - 1, -1],
    ]) {
      const at = (a: number, b: number) => [x + a * dx, y + b * dy] as const
      s.poly(K, ...at(0, 0), ...at(33, 0), ...at(33, 8), ...at(22, 8), ...at(8, 22), ...at(8, 33), ...at(0, 33))
      s.line(P, ...at(4, 29), ...at(4, 20), ...at(20, 4), ...at(29, 4))
      spark(s, ...at(7, 7), 5, P)
      for (const [a, b] of [
        [15, 5],
        [5, 15],
        [13, 13],
      ])
        s.oval(...at(a, b), 1, 1, P)
    }
}

// Three screened ridges, a lake and the dark banks on either side.
function mountain(s: Surface) {
  for (let n = 0; n < 3; n++) {
    let z = 0
    for (let x = 0; x < W; x++) {
      z = clamp(z + (rnd(7) - 3) * 0.75, -11, 11)
      const h = round(
        162 + 22 * n + z + 15 * Math.sin(x * 0.038 + n * 7) + 7 * Math.cos(x * 0.09 + n * 9) - abs(x - 256) * 0.089
      )
      s.rect(x, h, 1, 258 - h, [LIGHT, MID, HATCH][n])
      s.rect(x, h, 1, rnd(4) + 1, n === 2 ? P : K)
      if (n === 0) {
        s.rect(x, h + 3, 1, 2 + rnd(7), P)
        if (rnd(3) === 0) s.line(MID, x, h + 8, x - 8, h + 22)
      }
      if (n === 1 && rnd(5) === 0) s.line(K, x, h, x - 3, h + 8)
    }
  }
  s.rect(0, 214, W, 19, P)
  for (let j = 0; j < 170; j++) {
    const x = rnd(W),
      y = 214 + rnd(18)
    s.line(j % 3 ? MID : K, x, y, x + rnd(22), y)
  }
  for (const d of [1, -1])
    for (let i = 0; i < 201; i++) {
      const x = d > 0 ? i : W - i - 1,
        y = round(177 + i * 0.29 + 8 * Math.sin(i / 16 + d * 2) + rnd(7))
      s.rect(x, y, 1, max(0, 236 - y), K)
      if (i % 4 === 0) fir(s, x, y + 2, rnd(18) + 10, rnd)
    }
}

function fortress(s: Surface, right: boolean) {
  const p = new Surface(143, 244)
  for (const [x, y, r, h] of [
    [14, 125, 9, 30],
    [77, 157, 8, 30],
    [98, 162, 5, 19],
    [46, 115 + (right ? 6 : 0), 13, 43],
    [31, 160, 12, 0],
    [60, 151, 8, 26],
    [79, 172, 7, 23],
    [9, 181, 10, 0],
  ])
    tower(p, x, y, r, h)
  p.rect(0, 181, 90, 60, K)
  p.rect(0, 184, 87, 55, LIGHT)
  for (let x = 0; x < 89; x += 8) {
    p.rect(x, 176, 6, 6)
    p.rect(x + 1, 177, 4, 5, P)
    p.rect(x, 185, 6, 2)
  }
  for (let y = 188; y < 238; y += 5) for (let i = y % 2 ? 0 : 6; i < 87; i += 12) p.line(MID, i, y - 3, i, y, i + 11, y)
  p.oval(45, 211, 12, 16, P, K)
  p.rect(33, 210, 25, 30, K)
  p.oval(45, 211, 10, 13, K)
  for (let i = 0; i < 9; i++) {
    const z = (i * pi) / 8
    p.line(P, 45 + 10 * Math.cos(z), 211 - 13 * Math.sin(z), 45 + 14 * Math.cos(z), 211 - 18 * Math.sin(z))
  }
  for (const k of [20, 70]) tower(p, k, 167, 10, (right ? k === 70 : k === 20) ? 27 : 0)
  for (let i = 0; i < 100; i++) {
    const h = round(197 + i * 0.24 + 6 * Math.sin(i * 0.09) + rnd(8))
    if (i > 30 && i < 60) continue
    p.rect(i, h, 1, 244 - h, K)
    if (i % 4 === 0) fir(p, i, h + 3, rnd(22) + 13, rnd)
  }
  for (let y = 0; y < 234; y++)
    for (let x = 0; x < p.width; x++) {
      const c = p.bits[y * p.width + x]
      if (c !== CLEAR) s.dot(right ? W - 1 - x : x, y, c)
    }
}

function pennant(s: Surface, right: boolean, t: number) {
  const x = right ? 465 : 46,
    y = right ? 78 : 72,
    d = right ? 1 : -1
  s.rect(x, y - 22, 1, 23)
  s.oval(x, y - 23, 2, 2, K)
  s.dot(x, y - 24, P)
  for (let i = 0; i < 30; i++) {
    const dy = round((1.85 * Math.sin(0.22 * i - 9 * t) * i) / 30 + (1.2 * Math.sin(0.42 * i - 5 * t) * i) / 30)
    const h = max(0, i - 23),
      x0 = x + d * i
    for (let j = 0; j < 11; j++) {
      if (abs(j - 5) < h) continue
      const edge = j === 0 || j === 10 || i === 0 || (h === abs(j - 5) && i > 22)
      const stripe = j === 3
      s.dot(x0, y - 20 + dy + j, edge || stripe !== right ? K : P)
    }
  }
}

function paving(s: Surface) {
  s.rect(0, 232, W, 104, P)
  s.rect(0, 230, W, 2, K)
  const Y = [232, 256, 290, 334]
  const X = (a: number, i: number) => 256 + round((a - 4) * [92, 109, 132, 162][i])
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 8; i++) {
      const a = X(i, j),
        b = X(i + 1, j),
        c = X(i + 1, j + 1),
        d = X(i, j + 1)
      s.shape((i + j) % 2 ? P : MID, a, Y[j], b, Y[j], c, Y[j + 1], d, Y[j + 1])
      s.line(K, d, Y[j + 1] - 2, c, Y[j + 1] - 2)
      s.line(P, a + 2, Y[j] + 1, b - 2, Y[j] + 1)
    }
}

function skyArt(s: Surface) {
  for (const [x, y, w] of [
    [13, 115, 42],
    [117, 123, 40],
    [202, 140, 35],
    [379, 111, 29],
    [451, 128, 87],
    [242, 116, 16],
    [327, 137, 34],
  ]) {
    for (let j = 0; j < 12; j++) {
      const a = x - w + rnd(2 * w),
        h = rnd(6) + 4
      s.oval(a, y, 2 * h, h, P, K)
      s.rect(a - h, y - 2, 2 * h, 5, P)
    }
    s.rect(x - w - 17, y, 2 * w + 34, 11, P)
    for (let n = 0; n < 5; n++) {
      const l = x - w - 10 + rnd(w),
        r = x + rnd(w) + 13
      s.line(n % 2 ? MID : K, l, y + n * 2, r, y + n * 2)
    }
  }
}

let stage: Surface | undefined
function background() {
  if (!stage) {
    stage = new Surface(W, H)
    stage.bits.fill(P)
    skyArt(stage)
    mountain(stage)
    fortress(stage, false)
    fortress(stage, true)
    paving(stage)
  }
  return stage
}

function bird(s: Surface, x: number, y: number, q: number) {
  const v = round(3.6 * Math.sin(q))
  for (const k of [-1, 1]) s.line(K, x, y, x + 2 * k, y - 2, x + 5 * k, y - 1 + v)
  s.rect(x - 1, y, 3, 1)
}

const hat = new Surface(96, 27)
crown(hat, true, false)

function king(s: Surface, t: number) {
  const x = 307,
    y = 246
  // The crown departs just after its owner, then lands on the bell.
  const hop = ramp(t, 1.18, 1.56),
    h = 4 * hop * (1 - hop)
  const toss = ramp(t, 1.23, 1.85),
    c = 4 * toss * (1 - toss)
  const bounce = ramp(t, 1.85, 2.04),
    b = 4 * bounce * (1 - bounce)
  const startle = ease(ramp(t, 1.17, 1.29)) * (1 - ease(ramp(t, 1.78, 2.24)))
  const lean = round(5 * startle)
  const y1 = y - round(h * 14) + round(3 * b)
  s.oval(x, y + 2, 46 - round(11 * h), 5, DARK)
  const man = sprite('king', { black: true, back: false, bare: true, step: -0.4 * h, strike: 0 })
  if (startle > 0.08 && t < 1.89) {
    for (const i of [37, 46]) {
      man.oval(i, 28, 3, 3, P, K)
      man.rect(i, 27, 2, 2, K)
      man.line(K, i - 3, 24, i, 23, i + 2, 24)
    }
    man.oval(42, 41, 3, 4, P, K)
    man.oval(42, 41, 2, 3, K)
  } else if ((t > 0.61 && t < 0.72) || (t > 2.34 && t < 2.45)) {
    for (const i of [37, 46]) {
      man.rect(i - 1, 28, 4, 2, P)
      man.line(K, i - 1, 28, i + 2, 28)
    }
  }
  const size = 1.45
  portrait(s, man, x + lean, y1, size, true, 0.04 * startle)
  portrait(
    s,
    hat,
    x + lean + 4 * c + 5 * startle,
    y1 - (100 - 21) * size - 42 * c - 9 * b,
    size,
    true,
    0.265 * c - 0.12 * b,
    21
  )
  if (startle > 0.7) {
    const shock = ramp(t, 1.24, 1.47)
    if (shock < 1 && shock > 0)
      for (let i = -2; i <= 2; i++) {
        const a = 0.44 * i - 0.25
        const dx = Math.cos(a),
          dy = Math.sin(a)
        s.line(K, x + 38 * dx, y1 - 105 + 39 * dy, x + (41 + 11 * shock) * dx, y1 - 105 + (41 + 11 * shock) * dy)
      }
  }
}

function pawn(s: Surface, t: number) {
  const start = 0.03,
    end = 1.13,
    phase = ramp(t, start, end)
  const q = phase * 6 * pi
  const x = 66 + 128 * phase,
    y = 274
  const stab = ease(ramp(t, 1.04, 1.16)) * (1 - ease(ramp(t, 1.28, 1.5)))
  const strike = 0.22 + 0.32 * stab - 0.22 * ease(ramp(t, 1.38, 1.73))
  const step = Math.sin(q)
  const man = sprite('pawn', { profile: true, black: false, back: false, step, strike, walk: phase * 6 })
  s.oval(round(x + 2), y + 2, 33, 5, DARK)
  portrait(s, man, x, y - abs(step) * 1.7, 1.36, false, 0)
}

const buttonY = 301, skipX = 282, skipWidth = 70

function introControls(s: Surface, countdown: number) {
  // Keep Skip in one place as the title gives way to the performance.
  const waiting = countdown > 0
  // Keep a paper margin around the fine rules against the screened tiles.
  const margin = [6, 4, 3, 2, 1, 1]
  for (const [x, w, pad] of [waiting ? [164, 100, 6] : [154, 118, 2], [skipX, skipWidth, 2]]) {
    const h = 20 + pad * 2
    for (let row = 0; row < h; row++) {
      const out = pad - (margin[min(row, h - row - 1)] ?? 0)
      s.rect(x - out, buttonY - pad + row, w + 2 * out, 1, P)
    }
  }
  if (waiting) {
    button(s, 164, buttonY, 100, '', true)
    const a = 2 * pi * (1 - countdown / splashDuration)
    const y = buttonY + 10
    s.oval(178, y, 6, 6, P, K)
    s.line(K, 178, y - 4, 178, y, 178 + 5 * Math.sin(a), y - 5 * Math.cos(a))
    label(s, 189, buttonY + 5, 'Starts in ' + Math.ceil(countdown / 1000) + 's')
  } else label(s, 159, buttonY + 5, 'Tap or press a key')
  button(s, skipX, buttonY, skipWidth, 'Skip')
}

function compose(t: number, inset: number, countdown: number) {
  const s = new Surface(W, H)
  s.bits.set(background().bits)
  pennant(s, false, t)
  pennant(s, true, t + 0.16)
  for (let j = 0; j < 6; j++) {
    const x = round(98 + 51 * t - 16 * j),
      y = round(100 + 6 * Math.sin(3 * t + j) + j * 5)
    if (x > 78) bird(s, x, y, 12 * t + j * 4)
  }
  // The name appears at the tap of the spear. The 64 drops in with the crown.
  const reveal = ramp(t, 1.15, 1.81)
  if (reveal > 0) {
    const r = ramp(t, 1.67, 1.85),
      b = ramp(t, 1.85, 2.04)
    drawTitle(s, round((W - titleWidth) / 2), 16, reveal, round(100 * (1 - r * r) + 22 * b * (1 - b)))
  }
  if (t >= 1.85) {
    const text = 'A bit medieval.'
    const left = round((W - width(text)) / 2)
    s.rect(left - 6, 84, width(text) + 12, 17, P)
    label(s, left, 87, text)
    for (const side of [-1, 1]) {
      const spot = 256 + side * round(width(text) / 2 + 13)
      spark(s, spot, 92, 4, K)
      s.line(K, spot + side * 6, 92, spot + side * 22, 92)
    }
  }
  king(s, t)
  pawn(s, t)
  if (t > 2.24 && t < 2.78) {
    const z = Math.sin(((t - 2.24) / 0.54) * pi)
    spark(s, 290, 120, round(10 * z), K)
    spark(s, 290, 120, round(7 * z), P)
  }
  introControls(s, countdown)
  trim(s, inset)
  return s
}

function placement(width: number, height: number) {
  // Crop only the outside masonry on a phone. Resampling the lettering
  // would erase the single-pixel eyes, flagpoles and menu strokes.
  const fit = min(width / 414, height / H)
  const scale = fit < 1 ? fit : Math.floor(fit)
  return { scale, left: round((width - W * scale) / 2), top: round((height - H * scale) / 2) }
}

// On the splash, tapping anywhere else starts the show early. During the
// show every tap skips, including the same generous button target.
export function skipIntroAt(x: number, y: number, width: number, height: number) {
  if (x < 0 || x >= width || y < 0 || y >= height) return false
  const { scale, left, top } = placement(width, height)
  const u = Math.floor((x - left) / scale), v = Math.floor((y - top) / scale)
  return u >= skipX - 10 && u < skipX + skipWidth + 10 && v >= buttonY - 12 && v < buttonY + 32
}

// The shutters open onto the caller's live frame. No board state, image or
// callback is retained. Tile edges follow the viewport even in portrait.
function overlay(pixels: Uint8Array, width: number, height: number, elapsedMs: number, rgba: boolean) {
  if (elapsedMs >= introDuration) return
  const splash = elapsedMs < 0
  // Negative time counts down to the first beat of the performance.
  const t = splash ? 2.5 : elapsedMs / 1000
  const { scale, left, top } = placement(width, height)
  const inset = max(0, Math.ceil((W - width / scale) / 2))
  const scene = compose(t, inset, splash ? -elapsedMs : 0)
  const columns = new Int32Array(width)
  for (let x = 0; x < width; x++) columns[x] = Math.floor((x - left) / scale)
  const words =
    rgba && pixels.byteOffset % 4 === 0 ? new Uint32Array(pixels.buffer, pixels.byteOffset, width * height) : undefined
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 8; i++) {
      const y0 = round((j * height) / 8),
        y1 = round(((j + 1) * height) / 8)
      const x0 = round((i * width) / 8),
        x1 = round(((i + 1) * width) / 8)
      const delay = 3.19 + Math.hypot(i - 3, j - 5) * 0.085 + ((i + j) % 2) * 0.035
      const ratio = ease(ramp(t, delay, delay + 0.18))
      const remaining = round(((y1 - y0) * (1 - ratio)) / 2)
      for (let y = y0; y < y1; y++) {
        if (ratio > 0 && y >= y0 + remaining && y < y1 - remaining) continue
        const sy = Math.floor((y - top) / scale)
        for (let x = x0; x < x1; x++) {
          const sx = columns[x]
          let c = sx >= inset && sx < W - inset && sy >= 0 && sy < H ? scene.bits[sy * W + sx] : (x + y) & 1
          if (t < 0.14 && ((x * 3 + y * 5) & 7) > (t * 8) / 0.14) c = K
          if (words) words[y * width + x] = c ? 0xffffffff : 0xff000000
          else if (rgba) {
            const p = (y * width + x) * 4
            pixels[p] = pixels[p + 1] = pixels[p + 2] = 255 * c
            pixels[p + 3] = 255
          } else pixels[y * width + x] = c
        }
      }
    }
}

export function paintIntro(target: Surface, elapsedMs: number) {
  overlay(target.bits, target.width, target.height, elapsedMs, false)
}

export function paintIntroRGBA(rgba: Uint8Array, width: number, height: number, elapsedMs: number) {
  overlay(rgba, width, height, elapsedMs, true)
}
