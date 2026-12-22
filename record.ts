import { label, mono, width } from './font.ts'
import { Surface, K, P, LIGHT, MID } from './ink.ts'
import { button, hitControl, titleBar } from './mac.ts'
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

  private touch: number
  constructor(width: number, height: number, touch = 0) {
    super(width, height)
    this.touch = touch
    if (width < 340 || height < 315) return
    this.margin = Math.min(110, (width - 240) >> 1)
    this.bits.fill(P)
    for (const night of [false, true]) landscape(this, this.margin, night)
    this.paper = this.bits.slice()
  }

  pointer(x: number, y: number, action: string) {
    const hit = hitControl(this.buttons, x, y, this.touch)?.key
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
    const title = study ? 'Review' : live ? 'FICS' : g.mode === 'CPU' ? 'The Vizier' : 'Two Players'
    const match = live?.white && live.black && ['playing', 'watching', 'ended'].includes(live.phase) ? live : undefined
    const details = match
      ? [
          match.phase === 'watching' ? (match.paused ? 'Paused' : match.partial ? 'Partial' : 'Watching') : '',
          [match.matchType, match.matchControl].filter(Boolean).join(' '),
          match.matchRated === undefined ? '' : match.matchRated ? 'Rated' : 'Unrated',
        ].filter(Boolean)
      : []
    if (h < 74) {
      if (h < 20) this.rect(1, 1, w - 2, h - 2, LIGHT)
      else if (match) {
        const players = [match.white, match.whiteRating, '·', match.black, match.blackRating].filter(Boolean).join(' ')
        const caption = details.join(' · ')
        if (h >= 36 && caption) {
          line(players, (h >> 1) - 14)
          line(caption, (h >> 1) + 2)
        } else line([players, caption].filter(Boolean).join(' · '), (h - 10) >> 1)
        if (active) this.buttons.push({ x: 0, y: 0, w, h, key: 'info' })
      } else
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
      const lines = narrow ? 4 : 3
      const step = Math.min(Math.max(35, this.touch), Math.floor((h - 51) / lines))
      const tall = h >= 149 + lines * step
      const start = 22 + Math.max(3, (h - 48 - lines * step - (tall ? 98 : 0)) >> 1)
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
          y += step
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
            const inset = Math.max(1, (w - 302) >> 1)
            this.rect(inset, y - 4, w - 2 * inset, 28, P)
            row(y, items)
          }
          y += step
        }
      }
      return
    }
    let top = 29,
      end = h - 6
    if (match) {
      const clocks = match.clocks()
      // Paired clocks in a wide record, stacked in a thin side window.
      const stacked = narrow && h >= 160
      const slot = stacked ? w : cx
      const height = stacked ? 84 : 42
      this.rect(1, 22, w - 2, height, P)
      for (const side of ['white', 'black'] as const) {
        const x = side === 'white' || stacked ? 0 : slot
        const y = side === 'black' && stacked ? 64 : 22
        const turn = clocks?.turn === side
        const ink = turn ? P : K
        if (turn) this.rect(x, y, slot, 42)
        const name = match[side]!
        const own = 'You · ' + name
        const handle = match.side === side && width(own) <= slot - 22 ? own : name
        const count = Math.floor((slot - 22) / 7)
        const fit = width(handle) <= slot - 22
        const text = fit || handle.length <= count ? handle : handle.slice(0, count - 1) + '…'
        const left = x + ((slot - (fit ? width(text) : text.length * 7) - 14) >> 1)
        this.rect(left, y + 7, 9, 9, ink)
        this.rect(left + 1, y + 8, 7, 7, side === 'white' ? P : K)
        ;(fit ? label : mono)(this, left + 14, y + 6, text, ink)
        const rating = side === 'white' ? match.whiteRating : match.blackRating
        const times = [rating, clocks?.[side]].filter(Boolean).join(' · ') || '—'
        mono(this, x + ((slot - times.length * 7) >> 1), y + 24, times, ink)
      }
      this.rect(0, 21 + height, w, 1)
      if (active) this.buttons.push({ x: 0, y: 22, w, h: height, key: 'info' })
      top = 30 + height
      const caption = details.join(' · ')
      if (caption && top + 15 < end) {
        if (width(caption) <= w - 2 * this.margin - 8) {
          center(cx, top, caption)
          top += 19
        } else {
          for (const part of details) {
            if (top + 15 >= end) break
            center(cx, top, part)
            top += 16
          }
        }
      }
      if (match.drawOffered && h > 163) {
        row(top, [['Accept Draw', 'draw']])
        top += 32
      }
      if (match.awaitingMove || match.premove) {
        line(match.premove ? 'Premove queued' : (match.status() ?? ''), top)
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
        match?.phase === 'watching'
          ? narrow
            ? [[match.paused ? 'Live' : 'Rewind', match.paused ? 'jump-live' : 'rewind']]
            : [['Back', 'rewind'], ['Next', 'forward'], ['Live', 'jump-live']]
          : narrow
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
    const height = Math.max(h > 300 ? 25 : 18, Math.min(this.touch, end - top))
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
      label(this, left + 1, y + ((height - 10) >> 1), n + (moves[0]?.pos.fullmoves ?? 1) + '.')
      for (let j = 0; j < 2; j++) {
        const index = n * 2 + j - offset
        const m = moves[index]
        if (!m) continue
        const key = 'ply:' + (index + 1)
        const active = g.history.length === index + 1 || (this.down === key && this.hover === key)
        if (active) this.rect(x(j), y, cols - 2, height - 1)
        mono(this, x(j) + 3, y + ((height - 10) >> 1), m.san, active ? P : K)
        if (!live || live.phase === 'ended' || live.phase === 'watching') this.buttons.push({ x: x(j), y, w: cols, h: height, key })
      }
    }
  }
}
