import { label, mono, width } from './font.ts'
import { Surface, K, P, LIGHT, MID } from './ink.ts'
import { button, titleBar } from './mac.ts'
import { landscape } from './landscape.ts'
import { stamp } from './staunton.ts'
import type { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'
import type { Table } from './table.ts'

export function material(game: Game) {
  let delta = 0
  for (const [, piece] of game.pos.board) {
    delta +=
      { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 }[piece.role] * (piece.color === 'white' ? 1 : -1)
  }
  return delta
}

export class RecordPanel extends Surface {
  private margin = 0
  private paper?: Uint8Array
  private buttons: { x: number; y: number; w: number; h: number; key: string }[] = []
  private page = 0
  private perPage = 1
  private selected = -1
  private down?: string
  private hover?: string
  get pressing() {
    return !!this.down
  }

  constructor(width: number, height: number) {
    super(width, height)
    if (width < 340 || height < 315) return
    this.margin = Math.min(110, (width - 240) >> 1)
    this.bits.fill(P)
    for (const night of [false, true]) landscape(this, this.margin, night)
    this.paper = this.bits.slice()
  }

  pointer(x: number, y: number, action: string) {
    const hit = this.buttons.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)?.key
    if (action === 'press') this.down = hit
    this.hover = hit
    if (action !== 'release') return
    const key = this.down === hit ? hit : undefined
    this.down = undefined
    if (key === 'previous' || key === 'next') {
      this.page = Math.max(0, this.page + (key === 'previous' ? 1 : -1) * this.perPage)
      return
    }
    return key
  }

  paint(g: Game, table: Table, source: Game = g, study = false, active = true) {
    const w = this.width,
      h = this.height,
      cx = w >> 1
    const prefs = table.prefs
    const center = (x: number, y: number, t: string, c = K) => label(this, x - (width(t) >> 1), y, t, c)
    const line = (text: string, y: number, c = K) => {
      const len = Math.floor((w - 12) / 7)
      const caption = text.length > len ? text.slice(0, len - 1) + '…' : text
      mono(this, cx - Math.floor(caption.length * 3.5), y, caption, c)
    }
    const row = (y: number, buttons: [string, string][]) => {
      const slot = Math.min(149, Math.floor((w - 6) / buttons.length))
      buttons.forEach(([text, key], i) => {
        const x = cx - ((slot * buttons.length) >> 1) + slot * i
        this.buttons.push({ x, y: y - 5, w: slot, h: 31, key })
        button(this, x + 5, y, slot - 10, text, false, this.down === key && this.hover === key)
      })
    }
    this.buttons = []
    if (this.paper) this.bits.set(this.paper)
    else this.bits.fill(P)
    this.rect(0, 0, 1, h)
    this.rect(w - 1, 0, 1, h)
    this.rect(0, h - 1, w, 1)
    const live = g instanceof FicsGame ? g : undefined
    const opening = !live && !study && !g.history.length
    const title = study ? 'Review' : live ? 'Live Blitz' : g.mode === 'CPU' ? 'The Vizier' : 'Two Players'
    if (h < 74) {
      if (h < 20) this.rect(1, 1, w - 2, h - 2, LIGHT)
      else
        line(
          title +
            '   ' +
            source.history
              .slice(-5)
              .map((m) => m.san)
              .join('  '),
          (h - 10) >> 1
        )
      return
    }
    const narrow = w < 225
    const play = opening && h >= 146
    titleBar(
      this,
      0,
      0,
      w,
      play ? 'Game' : prefs.record ? 'Move Record' : 'Game Information',
      !play && prefs.record,
      active
    )
    if (!play && prefs.record && active) this.buttons.push({ x: 0, y: 0, w: 26, h: 22, key: 'hide-record' })
    if (this.margin) {
      this.rect(this.margin, 22, 1, h - 23)
      this.rect(w - this.margin - 1, 22, 1, h - 23)
    }
    if (play) {
      const start = 22 + Math.max(3, (h - 22 - (narrow ? 258 : 232)) >> 1)
      const tall = h > (narrow ? 290 : 270)
      let y = start
      if (tall) {
        stamp(this, { role: 'king', color: 'white' }, cx - 30, y + 23)
        stamp(this, { role: 'king', color: 'black' }, cx + 30, y + 23)
        y += 55
        center(cx, y, 'ChessDuel 64')
        center(cx, y + 20, 'A bit medieval.')
        y += 43
      }
      const side = g.mode === 'CPU' && g.cpuSide === 'white' ? 'You play Black' : 'White to move'
      if (narrow) line(title, y)
      else center(cx, y, title + '   ·   ' + side)
      y += 26
      if (narrow) {
        for (const [text, key] of [
          ['The Vizier…', 'player'],
          ['Two Players', 'two'],
          ['Live Blitz…', 'g'],
          ['Daily Puzzle', 'daily'],
        ]) {
          if (y + 26 <= h) row(y, [[text, key]])
          y += 33
        }
      } else {
        for (const items of [
          [
            ['The Vizier…', 'player'],
            ['Two Players', 'two'],
          ],
          [
            ['Live Blitz…', 'g'],
            ['Daily Puzzle', 'daily'],
          ],
          [
            [g.flat ? '3D Court' : '2D Board', 'v'],
            ['Game Library', 'library'],
          ],
        ] as [string, string][][]) {
          if (y + 25 <= h) {
            this.rect(1, y - 4, w - 2, 28, P)
            row(y, items)
          }
          y += 35
        }
      }
      return
    }
    let top = 29,
      end = h - 6
    if (live && live.clocks() && h >= 126) {
      const clocks = live.clocks()!
      const l = w >> 1
      ;(['white', 'black'] as const).forEach((c, i) => {
        const active = c === clocks.turn
        this.rect(i * l, 22, l, 42, active ? K : P)
        center(i * l + (l >> 1), 28, live.side === c ? 'You' : (live[c] ?? c).slice(0, 9), active ? P : K)
        mono(this, i * l + ((l - clocks[c].length * 7) >> 1), 46, clocks[c], active ? P : K)
      })
      top = 72
      if (live.drawOffered && h > 163) {
        row(top, [['Accept Draw', 'draw']])
        top += 32
      }
      if (live.awaitingMove || live.premove || live.phase === 'watching') {
        line(live.premove ? 'Premove queued' : (live.status() ?? ''), top)
        top += 19
      }
    }
    if (!live && h >= 145) {
      center(cx, top, title)
      top += 20
    }
    if (h > 202) {
      end -= 33
      this.rect(1, end, w - 2, h - end - 1, P)
      row(
        end + 5,
        narrow
          ? [[study ? 'Return' : 'The Vizier', study ? 'home' : 'desk']]
          : study
            ? [
                ['Play here', 'play-here'],
                ['Return', 'home'],
              ]
            : [
                [g.flat ? '3D Court' : '2D Board', 'v'],
                ['Flip', 'f'],
                ['The Vizier', 'desk'],
              ]
      )
    }
    if (live || prefs.info || h > 230) {
      const delta = material(g)
      if (end - top >= 47) {
        const a = delta === 0 ? 'Material even' : (delta > 0 ? 'White' : 'Black') + ' +' + Math.abs(delta)
        center(cx, top, a)
        top += 20
      }
    }
    if (table.notice && !study && end - top > 28) {
      this.rect(1, top - 2, w - 2, 18, P)
      line(table.notice, top + 1)
      top += 22
    }
    if (!prefs.record) {
      this.rect(1, top, w - 2, Math.max(1, end - top), MID)
      if (end - top > 48) row(((top + end) >> 1) - 12, [['Move Record', 'h']])
      return
    }
    const span = Math.min(w - 2 * this.margin - 4, 328)
    const left = cx - (span >> 1)
    const cols = (span - 28) >> 1
    const x = (i: number) => left + 28 + i * cols
    if (end - top < 32) return
    center(x(0) + (cols >> 1), top, 'White')
    center(x(1) + (cols >> 1), top, 'Black')
    this.rect(left, top + 15, span, 1)
    top += 17
    const moves = source.history
    const offset = moves[0]?.pos.turn === 'black' ? 1 : 0
    const count = Math.ceil((moves.length + offset) / 2)
    const height = h > 300 ? 25 : 18
    if (this.selected !== g.history.length) {
      this.selected = g.history.length
      this.page = Math.max(0, count - Math.ceil((this.selected + offset) / 2) - 2)
    }
    if (count > Math.floor((end - top) / height) && end - top >= 64) {
      end -= 32
      this.rect(1, end, w - 2, 30, P)
      row(end + 4, [
        ['Earlier', 'previous'],
        ['Later', 'next'],
      ])
    }
    const capacity = (this.perPage = Math.max(1, Math.floor((end - top) / height)))
    this.page = Math.min(Math.max(0, count - capacity), this.page)
    const start = Math.max(0, count - capacity - this.page)
    for (let i = 0; i < capacity && start + i < count; i++) {
      const y = top + i * height
      this.rect(left, y + height - 1, span, 1, LIGHT)
      const n = start + i
      label(this, left + 1, y + 4, n + (moves[0]?.pos.fullmoves ?? 1) + '.')
      for (let j = 0; j < 2; j++) {
        const index = n * 2 + j - offset
        const m = moves[index]
        if (!m) continue
        const key = 'ply:' + (index + 1)
        const active = g.history.length === index + 1 || (this.down === key && this.hover === key)
        if (active) this.rect(x(j), y, cols - 2, height - 1)
        mono(this, x(j) + 3, y + ((height - 10) >> 1), m.san, active ? P : K)
        if (!live || live.phase === 'ended') this.buttons.push({ x: x(j), y, w: cols, h: height, key })
      }
    }
  }
}
