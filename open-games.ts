import type { FicsGame, Offer, WatchGame } from './fics-game.ts'
import { label, mono, width } from './font.ts'
import { K, P, type Surface } from './ink.ts'
import { box, button, titleBar } from './mac.ts'

type Row = Offer | WatchGame
type Hit = { x: number; y: number; w: number; h: number; key: string; row?: Row }
const clip = (s: string, limit: number) => (s.length <= limit ? s : s.slice(0, limit - 1) + '…')

// A selection belongs to one advertisement, never its row number. Both IDs
// and row positions can be reused between a press and the corresponding up.
export class OpenGames {
  private hits: Hit[] = []
  private down?: Hit
  private inside = false
  private selected?: Row
  private expired = false
  private page = 0
  private count = 4
  private watch = false

  private clear() {
    this.down = this.selected = undefined
    this.expired = false
    this.page = 0
  }

  private rows(g: FicsGame, watch: boolean) {
    if (watch !== this.watch) {
      this.clear()
      this.watch = watch
    }
    const rows: Row[] | undefined = watch ? g.games : g.offers
    const index = this.selected ? (rows?.indexOf(this.selected) ?? -1) : -1
    if (this.selected && index < 0) {
      this.selected = undefined
      this.expired = true
    }
    if (index >= 0) this.page = Math.floor(index / this.count)
    else this.page = Math.min(this.page, Math.max(0, Math.ceil((rows?.length ?? 0) / this.count) - 1))
    return rows
  }

  pointer(x: number, y: number, action: string) {
    const hit = this.hits.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
    if (action === 'press') this.down = hit
    if (!this.down) return ''
    this.inside = hit?.key === this.down.key && hit.row === this.down.row
    if (action !== 'release') return 'track'
    const down = this.down
    this.down = undefined
    if (!this.inside) return 'track'
    if (down.key === 'select') {
      this.selected = down.row
      this.expired = false
    }
    return down.key
  }

  command(g: FicsGame, key: string, watch: boolean) {
    const rows = this.rows(g, watch) ?? []
    if (key === 'lobby' || key === 'escape' || key === 'dismiss') {
      g.cancelSeek()
      this.clear()
      return key === 'escape' ? 'dismiss' : key
    }
    if (g.seeking || g.watchingPending) {
      if (key === 'cancel' || key === 'enter') g.cancelSeek()
      return
    }
    if (key === 'refresh') {
      this.clear()
      if (watch) g.listGames()
      else if (g.phase === 'offline') g.reconnect()
      else if (g.phase !== 'connecting') g.enableSeekFeed()
    }
    if (!rows.length) return
    if (key === 'enter' || key === 'accept') {
      const row = this.selected
      if (!row) return
      if ('name' in row ? g.acceptOffer(row) : g.watch(row)) this.clear()
      return
    }
    const step =
      key === 'up'
        ? -1
        : key === 'down'
          ? 1
          : key === 'pageup' || key === 'left'
            ? -this.count
            : key === 'pagedown' || key === 'right'
              ? this.count
              : 0
    if (step) {
      const index = this.selected ? rows.indexOf(this.selected) : step < 0 ? 0 : step === 1 ? -1 : 0
      this.selected = rows[Math.max(0, Math.min(rows.length - 1, index + step))]
      this.expired = false
    }
  }

  draw(s: Surface, g: FicsGame, watch: boolean) {
    const w = Math.min(376, s.width - 10),
      rowHeight = 26
    this.count = Math.min(6, Math.max(2, Math.floor((s.height - 164) / rowHeight)))
    const h = 138 + rowHeight * this.count
    const x = (s.width - w) >> 1,
      y = (s.height - h + 12) >> 1
    const left = x + 12,
      right = x + w - 12,
      top = y + 48
    const bottom = top + 22 + this.count * rowHeight
    const rows = this.rows(g, watch)
    const busy = g.seeking || g.watchingPending
    this.hits = []
    box(s, x, y, w, h)
    titleBar(s, x, y, w, watch ? 'Watch a Game' : 'Open Games', true)
    this.hits.push({ x, y, w: 28, h: 22, key: 'dismiss' })
    label(s, left, y + 30, 'FICS   ·   ' + (g.guest ?? 'Guest'))
    const kind = watch ? 'Playing now' : 'Unrated games'
    label(s, right - width(kind), y + 30, kind)
    box(s, left, top, right - left, bottom - top, false)
    const player = left + 45
    const clock = right - (watch ? 55 : 111)
    const other = watch ? (player + clock) >> 1 : right - 60
    label(s, left + 7, top + 6, 'No.')
    label(s, player, top + 6, watch ? 'White' : 'Player')
    label(s, clock, top + 6, 'Clock')
    label(s, other, top + 6, watch ? 'Black' : 'Start')
    s.rect(left, top + 20, right - left, 1)
    const start = this.page * this.count
    rows?.slice(start, start + this.count).forEach((r, i) => {
      const line = top + 21 + i * rowHeight,
        ty = line + 8
      const selected = this.selected === r
      const ink = selected ? P : K
      if (selected) s.rect(left + 1, line, right - left - 2, rowHeight)
      if (!busy) this.hits.push({ x: left, y: line, w: right - left, h: rowHeight, row: r, key: 'select' })
      mono(s, left + 7, ty, clip(String(r.id), 5), ink)
      mono(s, clock, ty, clip(r.control, 7), ink)
      const limit = Math.floor(((watch ? other : clock) - player - 5) / 7)
      mono(s, player, ty, clip('name' in r ? r.name : r.white, limit), ink)
      mono(s, other, ty, 'name' in r ? (r.manual ? 'Ask' : 'Instant') : clip(r.black, limit), ink)
    })
    if (!rows?.length) {
      const msg =
        g.phase === 'offline'
          ? 'Disconnected. Try again.'
          : g.phase === 'connecting'
            ? 'Connecting to FICS…'
            : !rows
              ? watch
                ? 'Loading games…'
                : 'Loading offers…'
              : watch
                ? 'No public games right now.'
                : 'No offers yet. Post your own.'
      label(s, (s.width - width(msg)) >> 1, (top + 10 + bottom) >> 1, msg)
    }
    const add = (x: number, y: number, w: number, title: string, key: string, primary = false, enabled = true) => {
      const pressed = this.down?.key === key && this.inside
      button(s, x, y, w, title, enabled && primary, pressed)
      if (key === 'left' || key === 'right') {
        const cx = x + (w >> 1),
          d = key === 'left' ? -3 : 3
        s.poly(pressed ? P : K, cx + d, y + 10, cx - d, y + 5, cx - d, y + 15)
      }
      if (enabled) this.hits.push({ x: x - 4, y: y - 4, w: w + 8, h: 28, key })
      else for (let i = x; i < x + w; i++) for (let j = y + (i & 1); j < y + 20; j += 2) s.dot(i, j, P)
    }
    const pages = Math.ceil((rows?.length ?? 0) / this.count)
    const hint = busy
      ? g.message
      : this.expired
        ? watch
          ? 'That game ended.'
          : 'That game was taken.'
        : this.selected && 'name' in this.selected && this.selected.manual
          ? 'The player must confirm.'
          : !this.selected && g.message !== 'Connected as a guest'
            ? g.message
            : pages > 1
              ? 'Page ' + (this.page + 1) + ' of ' + pages
              : ''
    const retry = !busy && !watch && !rows && (g.phase === 'idle' || g.phase === 'ended')
    const hintWidth = right - left - ((pages > 1 && !busy) || retry ? 80 : 0)
    if (hint) label(s, left, bottom + 9, clip(hint, Math.floor(hintWidth / 8)))
    if (retry) add(right - 72, bottom + 4, 72, 'Refresh', 'refresh')
    if (pages > 1 && !busy) {
      add(right - 66, bottom + 4, 28, '', 'left', false, this.page > 0)
      add(right - 28, bottom + 4, 28, '', 'right', false, this.page + 1 < pages)
    }
    const footer = y + h - 33
    if (busy) {
      add((s.width - 124) >> 1, footer, 124, 'Cancel request', 'cancel', true)
      return
    }
    const refresh = watch || g.phase === 'offline'
    add(left, footer, 93, refresh ? 'Refresh' : 'Post Offer…', refresh ? 'refresh' : 'lobby')
    add(right - 155, footer, 63, 'Cancel', 'dismiss')
    const action = watch
      ? 'Watch'
      : this.selected && 'name' in this.selected && this.selected.manual
        ? 'Request'
        : 'Accept'
    add(right - 79, footer, 79, action, 'accept', true, !!this.selected)
  }
}
