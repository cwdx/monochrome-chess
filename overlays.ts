import type { Game } from './game.ts'
import { Surface, K, P } from './ink.ts'
import { cell, flatCell, center, orient, flatCenter, project } from './projection.ts'
import { sequence } from './animation.ts'
import { flatCorners } from './flat.ts'
import { brackets } from './board-input.ts'
import { label, width } from './font.ts'

export function markings(s: Surface, g: Game, markers: boolean, arrows: { from: number; to: number }[] = []) {
  const corner = (sq: number) => {
    const index = orient(sq, g.flip)
    if (g.flat) return flatCorners(index, 3, s.width, s.height)
    const u = index % 8,
      v = 7 - (index >> 3)
    return [
      [0.05, 0.08],
      [0.95, 0.08],
      [0.95, 0.92],
      [0.05, 0.92],
    ].map(([i, j]) => project(u + i, v + j, s))
  }
  const point = (sq: number) =>
    g.flat ? flatCenter(orient(sq, g.flip), s.width, s.height) : center(orient(sq, g.flip), s)
  const scale = g.flat ? flatCell(s.width, s.height) / cell : 1
  const last = g.history.at(-1)
  if (markers && last && !g.premove) {
    const { actor } = sequence(last, false)
    const armX = Math.round(8 * scale), armY = Math.round(6 * scale)
    for (const sq of [actor.from, actor.to]) {
      const a = corner(sq)
      for (const i of [0, 2]) {
        const dx = i === 0 ? 1 : -1
        const x = Math.round(a[i].x),
          y = Math.round(a[i].y)
        for (const d of [-1, 1, 0]) s.line(d ? P : K, x + dx * armX, y + d, x + d, y + d, x + d, y + dx * armY)
      }
    }
  }
  const king = g.pos.board.kingOf(g.pos.turn)
  if (king !== undefined && g.pos.isCheck()) {
    brackets(s, corner(king), 0.45)
    const { x, y } = corner(king)[1]
    s.oval(x - 3, y + 5, 6, 7, K, P)
    label(s, Math.round(x) - 4, Math.round(y), '!', P)
  }
  for (const { from, to } of arrows) {
    const a = point(from),
      b = point(to),
      len = Math.hypot(b.x - a.x, b.y - a.y)
    if (!len) continue
    const dx = (b.x - a.x) / len,
      dy = (b.y - a.y) / len,
      r = Math.min(len * 0.25, 17 * scale)
    const x = b.x - r * dx,
      y = b.y - r * dy
    for (const d of [-2, 2, -1, 1, 0]) {
      const c = Math.abs(d) === 2 ? P : K
      s.line(c, a.x + r * dx - d * dy, a.y + r * dy + d * dx, x - d * dy, y + d * dx)
      s.line(c, x - d * dy, y + d * dx, x - 8 * dx + (5 - d) * dy, y - 8 * dy - (5 - d) * dx)
      s.line(c, x - d * dy, y + d * dx, x - 8 * dx - (5 + d) * dy, y - 8 * dy + (5 + d) * dx)
    }
  }
}
export function notice(s: Surface, text: string) {
  if (!text || width(text) > s.width - 14) return
  const w = width(text) + 12,
    x = (s.width - w) >> 1
  s.rect(x, 21, w, 17, K)
  label(s, x + 6, 24, text, P)
}
