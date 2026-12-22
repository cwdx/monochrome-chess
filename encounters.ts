import type { Role } from 'chessops/types'
import { K, P, type Surface } from './ink.ts'

// Each cue is in local stage coordinates. Positive x runs away from the
// attacker. A defender can topple, dissolve, or briefly take the attacker
// along. No frame depends on the previous one.
type Pose = {
  x: number
  lift: number
  spin: number
  sign: number
  fall: number
  step: number
  awake: number
  strike: number
  parapet?: number
}
type Defender = Exclude<Role, 'king'>
type Action = 'coin' | 'note' | 'stone' | 'shoe' | 'banner' | 'leaf' | 'feather' | 'bell' | 'snow' | 'ring'
type Stunt = {
  a: Pose
  b: Pose
  t: number
  arch: number
  d: number
  roll: (turns: number, height: number, distance: number) => void
}
type Cue = [title: string, prop: Action | undefined, perform: (stunt: Stunt) => void]

const skip = (t: number, n: number) => (1 - t) * Math.abs(Math.sin(Math.PI * n * t))

// Each row stays in pawn, knight, bishop, rook, queen order in the gallery.
// The king never appears in the second column of a chess capture.
const scenes: Record<Role, Record<Defender, Cue>> = {
  pawn: {
    pawn: [
      'The last salute',
      'feather',
      ({ a, roll, arch }) => {
        a.lift += arch * 6
        roll(0.25, 9, 27)
      },
    ],
    knight: [
      'One loose shoe',
      'shoe',
      ({ b, d, t, arch }) => {
        b.spin = -d * arch * 0.7
        b.x += d * 42 * t * t
        b.lift = 23 * skip(t, 2)
      },
    ],
    bishop: [
      'A bent crook',
      'ring',
      ({ b, d, t, arch }) => {
        b.spin = d * (2 * t - 1) * arch * 1.5
        b.lift = 34 * arch
        b.x += d * 18 * t
      },
    ],
    rook: [
      'Loose mortar',
      'stone',
      ({ b, t, arch }) => {
        b.parapet = 31 * arch
        b.awake = 1 - Math.round(4 * t) / 4
        b.x += 5 * Math.sin(t * Math.PI * 6)
      },
    ],
    queen: ['A crown to spare', undefined, ({ roll }) => roll(0.25, 11, 22)],
  },
  knight: {
    pawn: [
      'Over the hedge',
      'leaf',
      ({ a, arch, roll }) => {
        a.lift += arch * 16
        roll(0.5, 54, 41)
      },
    ],
    knight: [
      'Passing on the left',
      'feather',
      ({ a, b, d, t, arch }) => {
        b.x -= 103 * d * t
        b.lift = 42 * arch
        b.step = Math.round(Math.sin(4 * t * Math.PI))
        a.x += 33 * d * arch
      },
    ],
    bishop: [
      'A short sermon',
      'note',
      ({ b, t, d, arch }) => {
        b.lift = 45 * skip(t, 2)
        b.spin = d * arch * 0.55
        b.x += d * 56 * t
      },
    ],
    rook: [
      'The steeplechase',
      'banner',
      ({ a, b, t, arch, d }) => {
        a.lift += arch * 53
        a.x += arch * d * 45
        b.parapet = -20 * t
        b.spin = d * 0.38 * t
      },
    ],
    queen: [
      'Side saddle',
      'ring',
      ({ a, b, t, d, arch }) => {
        b.x -= 44 * d * arch
        b.lift = 39 * arch
        b.spin = -1.9 * d * t
        a.x -= 12 * arch * d
      },
    ],
  },
  bishop: {
    pawn: [
      'Choir practice',
      'note',
      ({ b, t, arch }) => {
        b.lift = 56 * t + 10 * skip(t, 3)
        b.x += 12 * Math.sin(2 * Math.PI * t) * arch
      },
    ],
    knight: [
      'A vow of silence',
      'bell',
      ({ b, t, d }) => {
        b.spin = d * Math.sin(3 * Math.PI * t) * 0.55
        b.lift = 17 * skip(t, 3)
        b.step = -1
      },
    ],
    bishop: [
      'A difference of opinion',
      'feather',
      ({ a, b, t, d, arch }) => {
        a.spin = -d * arch * 0.4
        b.spin = d * arch * 0.4
        a.x -= d * arch * 15
        b.x += d * t * 29
        b.lift = t * t * 41
      },
    ],
    rook: [
      'The leaning tower',
      'stone',
      ({ b, t, d }) => {
        b.spin = d * t * t * 1.4
        b.x += 21 * d * t
        b.lift = -15 * t
      },
    ],
    queen: [
      'A change of season',
      'snow',
      ({ b, arch, t }) => {
        b.lift = 24 * arch
        b.x += Math.sin(18 * t) * arch * 4
        b.fall = Math.sqrt(t)
      },
    ],
  },
  rook: {
    pawn: [
      'The drawbridge',
      undefined,
      ({ b, t, d }) => {
        b.x -= d * 53 * t
        b.step = Math.round(Math.sin(t * 12))
        b.lift = 5 * skip(t, 2)
        b.fall = t ** 4
      },
    ],
    knight: [
      'No horses indoors',
      'shoe',
      ({ a, arch, d, roll }) => {
        a.x += 16 * arch * d
        roll(0.18, 19, 63)
      },
    ],
    bishop: [
      'The bell tower',
      'bell',
      ({ b, arch, t, d }) => {
        b.spin = d * Math.sin(t * 7) * arch
        b.x -= d * 34 * t
        b.lift = t * 55
      },
    ],
    rook: [
      'Boundary dispute',
      'stone',
      ({ a, b, t, arch, d }) => {
        a.parapet = 11 * arch
        b.parapet = 32 * t
        b.x += d * t * 22
        b.lift = 21 * skip(t, 3)
        b.awake = 1
      },
    ],
    queen: [
      'The royal bounce',
      'coin',
      ({ b, t, d }) => {
        b.x += 54 * d * t
        b.spin = d * t * 0.52
        b.lift = 61 * skip(t, 2)
      },
    ],
  },
  queen: {
    pawn: [
      'A little bird told me',
      'feather',
      ({ b, t, d }) => {
        b.x += d * 24 * t * t
        b.lift = 52 * t * t
        b.spin = -0.55 * d * t
      },
    ],
    knight: [
      'The horse resigns',
      undefined,
      ({ b, d, t, arch }) => {
        b.sign = d
        b.strike = 0
        b.step = Math.round(2 * Math.sin(t * 3 * Math.PI)) / 2
        b.x += d * 52 * t
        b.lift = 19 * arch
        b.fall = t ** 3
      },
    ],
    bishop: [
      'A flock of his own',
      'leaf',
      ({ b, t, arch }) => {
        b.x += Math.sin(2 * Math.PI * t) * 19
        b.lift = 39 * arch + 22 * t
        b.spin = Math.sin(t * 11) * 0.35
      },
    ],
    rook: [
      'A roof with wings',
      undefined,
      ({ b, t }) => {
        b.parapet = Math.min(22, Math.round(t * 44))
        b.fall = t ** 2
      },
    ],
    queen: [
      'The mirror',
      'ring',
      ({ a, b, t, arch, d }) => {
        b.strike = Math.round(arch * 4) / 4
        a.lift += 15 * arch
        b.lift = 15 * arch
        b.x += 31 * d * t * t
        b.fall = t ** 4
      },
    ],
  },
  king: {
    pawn: [
      'The penny tax',
      'coin',
      ({ b, t, d }) => {
        b.x += d * 37 * t
        b.lift = 26 * skip(t, 3)
        b.step = Math.round(2 * Math.sin(t * 14)) / 2
      },
    ],
    knight: [
      'A royal dismount',
      'shoe',
      ({ a, arch, roll }) => {
        a.lift += 29 * arch
        roll(-0.28, 36, 24)
      },
    ],
    bishop: [
      'The royal pardon',
      'note',
      ({ b, arch, t, d }) => {
        b.spin = -d * arch * 0.81
        b.x += d * (26 * t - 14 * arch)
        b.fall = t ** 3
      },
    ],
    rook: [
      'An order to vacate',
      'banner',
      ({ b, t, d }) => {
        b.parapet = 16 * skip(t, 3)
        b.x += 44 * d * t * t
        b.lift = 10 * skip(t, 4)
        b.awake = 1
        b.step = Math.round(Math.sin(t * 15))
      },
    ],
    queen: [
      'Separate castles',
      'snow',
      ({ a, b, arch, t, d }) => {
        a.x -= 24 * d * arch
        b.sign = d
        b.x += 39 * d * t
        b.lift = 15 * t
        b.strike = 0
        b.fall = t ** 2
      },
    ],
  },
}

export const attackers = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'] as const
export const defenders = attackers.filter((r) => r !== 'king')
export function cue(role: Role, defender: Role) {
  return defender === 'king' ? undefined : scenes[role][defender]
}

export function act(a: Pose, b: Pose, t: number, d: number, width: number, cue: Cue) {
  b.fall = t
  if (t <= 0 || t >= 1) return
  const arch = 4 * t * (1 - t)
  function roll(turns: number, height: number, distance: number) {
    b.spin = d * 2 * Math.PI * turns * t
    b.lift = height * arch - 23 * (1 - Math.cos(b.spin))
    b.x += d * distance * t
    b.step = 1
  }
  cue[2]({ a, b, d, t, arch, roll })
  b.x = Math.max(40, Math.min(width - 40, b.x))
}

// The chains pivot at the arch. The guard knocks twice before crossing.
export function drawbridge(s: Surface, x: number, y: number, d: number, ms: number) {
  if (ms < 0 || ms >= 850) return
  const angle = (Math.min(1, ms / 220, (850 - ms) / 170) * Math.PI) / 2
  const dx = d * 48 * Math.sin(angle)
  const dy = 2 - 39 * Math.cos(angle)
  const wx = d * 8 * Math.cos(angle)
  const wy = 4 * Math.sin(angle)
  for (const k of [-1, 1]) {
    const edge = x + k * wx
    s.line(P, x + d * 8 * k, y - 29, edge + dx, y + dy + k * wy - 1)
    s.line(K, x + d * 8 * k, y - 28, edge + dx, y + dy + k * wy)
  }
  s.shape(P, x - wx, y - wy, x + wx, y + wy, x + dx + wx, y + dy + wy, x + dx - wx, y + dy - wy)
  for (let i = 1; i < 7; i++) {
    const u = x + (dx * i) / 7,
      v = y + (dy * i) / 7
    s.line(K, u - wx, v - wy, u + wx, v + wy)
  }
  if (ms > 235 && ms < 410 && ms % 90 < 50)
    for (const k of [-1, 0, 1]) s.line(K, x + 21 * d, y - 32 + 4 * k, x + 29 * d, y - 32 + 10 * k)
}

// Draw the prop at its own depth after the two cels overlap. Props continue
// on their arc for a fraction of a beat after the defender is gone.
export function prop(s: Surface, kind: Action, x: number, y: number, t: number, d: number) {
  const count = kind === 'snow' ? 11 : kind === 'ring' || kind === 'banner' || kind === 'bell' ? 1 : 3
  for (let i = 0; i < count; i++) {
    const u = Math.min(1, t * 1.2 - (i * 0.2) / count)
    if (u < 0 || u >= 1) continue
    const cx = Math.round(x + d * (i % 2 ? -1 : 1) * (28 + (i % 5) * 13) * u)
    const cy = Math.round(Math.max(30, y - 55 + 45 * u - (39 + 9 * (i % 4)) * 4 * u * (1 - u)))
    const flap = Math.round(4 * Math.sin(u * 16))
    if (kind === 'coin' || kind === 'ring') {
      const r = kind === 'coin' ? Math.abs(flap) + 1 : 8
      s.oval(cx, cy, r + 1, 7, P, K)
      if (r > 2) s.oval(cx, cy, r - 2, 4, kind === 'coin' ? K : P, K)
    } else if (kind === 'stone') {
      s.shape(P, cx - 8, cy + flap, cx + 6, cy, cx + 6, cy + 7, cx - 8, cy + 7 + flap)
      s.line(K, cx - 6, cy + 5 + flap, cx + 5, cy + 5)
    } else if (kind === 'note') {
      s.oval(cx, cy, 5, 4, K, P)
      s.rect(cx + 2, cy - 14, 2, 14)
      s.line(K, cx + 2, cy - 14, cx + 10, cy - 8, cx + 9, cy - 5)
    } else if (kind === 'bell') {
      s.oval(cx + flap, cy + 5, 3, 3, K, P)
      s.shape(P, cx - 9, cy + 4, cx - 6, cy - 6, cx, cy - 10, cx + 6, cy - 6, cx + 9, cy + 4)
      s.rect(cx - 7, cy + 1, 15, 2)
    } else if (kind === 'shoe') {
      for (const w of [4, 2]) {
        for (let j = 0; j <= 16; j++) {
          const a = (j * Math.PI) / 11 + u * 8
          s.oval(cx + 7 * Math.cos(a), cy + 7 * Math.sin(a), w, w, w === 4 ? K : P)
        }
      }
    } else if (kind === 'banner') {
      s.rect(cx, cy - 10, 2, 25)
      s.shape(P, cx, cy - 11, cx + 19 * d, cy - 6 + flap, cx, cy + 1)
    } else if (kind === 'snow') {
      s.oval(cx, cy, 3, 3, K)
      s.line(P, cx - 2, cy, cx + 2, cy)
      s.line(P, cx, cy - 2, cx, cy + 2)
    } else {
      const tip = kind === 'leaf' ? 7 : 13
      s.shape(P, cx - 7, cy + flap, cx + 1, cy - 4, cx + tip, cy - flap, cx + 1, cy + 4)
      s.line(K, cx - 10, cy + flap, cx + 3, cy - 1)
    }
  }
}
