import { blitzControls, type FicsGame, type Offer, type WatchGame } from './fics-game.ts'
import { label, mono, width } from './font.ts'
import { K, MID, P, type Surface } from './ink.ts'
import { box, button, hitControl, titleBar } from './mac.ts'

type Row = Offer | WatchGame
const filters = ['All', 'Starred', ...blitzControls, '1400+', '1800+']
const rating = (offer: Offer) => parseInt(offer.rating ?? '', 10) || 0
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
  private filterIndex = 0
  graph = false
  get filter() {
    return filters[this.filterIndex]
  }
  get selection() {
    return this.selected
  }

  // Terminal density table and graphical plot use the same filtered feed.
  chart(rows: Row[]) {
    const lines = ['Rating   ' + blitzControls.join('   ')]
    for (const bottom of [2000, 1500, 1000, 1, 0]) {
      const top = bottom === 0 ? 1 : bottom === 1 ? 1000 : bottom === 2000 ? Infinity : bottom + 500
      const totals = blitzControls.map(
        (c) => rows.filter((r) => 'name' in r && r.control === c && rating(r) >= bottom && rating(r) < top).length
      )
      if (totals.some(Boolean))
        lines.push(
          (bottom ? bottom + '+' : 'No Elo').padEnd(8) +
            totals.map((n) => (n ? String(n) : '.').padStart(3)).join('   ')
        )
    }
    return lines
  }

  private clear() {
    this.down = this.selected = undefined
    this.expired = false
    this.page = 0
  }

  private rows(g: FicsGame, watch: boolean) {
    if (watch !== this.watch) {
      this.clear()
      this.watch = watch
      this.filterIndex = 0
      this.graph = false
    }
    const all: Row[] | undefined = watch ? g.games : g.offers
    const rows = !this.filterIndex
      ? all
      : all?.filter((r) => {
          if (this.filter === 'Starred')
            return 'name' in r ? g.favourite(r.name) : g.favourite(r.white) || g.favourite(r.black)
          if (!this.filter.endsWith('+')) return this.filter === r.control
          const level =
            'name' in r ? rating(r) : Math.max(parseInt(r.whiteRating ?? '') || 0, parseInt(r.blackRating ?? '') || 0)
          return level >= parseInt(this.filter)
        })
    const index = this.selected ? (rows?.indexOf(this.selected) ?? -1) : -1
    if (this.selected && index < 0) {
      this.selected = undefined
      this.expired = true
    }
    if (index >= 0) this.page = Math.floor(index / this.count)
    else this.page = Math.min(this.page, Math.max(0, Math.ceil((rows?.length ?? 0) / this.count) - 1))
    return rows
  }

  list(g: FicsGame, watch: boolean) {
    return { rows: this.rows(g, watch), selected: this.selected, expired: this.expired }
  }

  select(row: Row) {
    this.selected = row
    this.expired = false
  }

  pointer(x: number, y: number, action: string, target = 0) {
    const hit = hitControl(this.hits, x, y, target)
    if (action === 'press') this.down = hit
    if (!this.down) return ''
    this.inside = hit?.key === this.down.key && hit.row === this.down.row
    if (action !== 'release') return 'track'
    const down = this.down
    this.down = undefined
    if (!this.inside) return 'track'
    if (down.key === 'select' && down.row) this.select(down.row)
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
    if (key === 'filter' || key === 'f') {
      this.filterIndex = (this.filterIndex + 1) % filters.length
      this.clear()
      return
    }
    if ((key === 'graph' || key === 'v') && !watch) {
      this.graph = !this.graph
      return
    }
    if ((key === 'rewatch' || key === 'l') && watch) {
      if (g.rewatch()) this.clear()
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
      this.select(rows[Math.max(0, Math.min(rows.length - 1, index + step))])
    }
  }

  draw(s: Surface, g: FicsGame, watch: boolean) {
    const w = Math.min(376, s.width - 10),
      rowHeight = watch ? 32 : 26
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
    titleBar(s, x, y, w, watch ? 'Watch a Game' : g.rated ? 'Open Games · Rated' : 'Open Games · Unrated', true)
    this.hits.push({ x, y, w: 30, h: 28, key: 'escape' })
    if (this.down?.key === 'escape' && this.inside) s.rect(x + 11, y + 7, 8, 8)
    const tools = [
      ['Filter ' + this.filter, 'filter'],
      ['Players…', 'players'],
    ]
    if (!watch) tools.push([this.graph ? 'List' : 'Graph', 'graph'])
    else if (g.rivals.lastWatch) tools.push(['Watch #' + g.rivals.lastWatch.id, 'rewatch'])
    if (!busy)
      tools.forEach(([title, key], i) => {
        const slot = Math.floor((right - left) / tools.length)
        const text = width(title) > slot - 8 ? (key === 'filter' ? this.filter : 'Rewatch') : title
        const down = this.down?.key === key && this.inside
        const x = left + i * slot
        if (down) s.rect(x, y + 23, slot, 24)
        if (i) s.rect(x, y + 27, 1, 16)
        label(s, x + ((slot - width(text)) >> 1), y + 30, text, down ? P : K)
        this.hits.push({ x, y: y + 22, w: slot, h: 26, key })
      })
    box(s, left, top, right - left, bottom - top, false)
    const start = this.page * this.count
    if (this.graph && rows?.length) {
      const span = Math.floor((right - left - 49) / 4)
      const tick = Math.max(10, (bottom - top - 39) / 4)
      for (let i = 0; i < 4; i++) {
        const cy = Math.round(top + 9 + i * tick)
        mono(s, left + 5, cy - 4, String(2500 - i * 500))
        s.rect(left + 39, cy, right - left - 40, 1, MID)
      }
      mono(s, left + 5, bottom - 26, 'Low/?')
      blitzControls.forEach((control, i) => {
        const cx = left + 43 + Math.floor((i + 0.5) * span)
        mono(s, cx - 10, bottom - 14, control)
        const points = rows
          .slice(start, start + this.count)
          .filter((r): r is Offer => 'name' in r && r.control === control)
        points.forEach((offer, j) => {
          const dx = Math.round((j - (points.length - 1) / 2) * Math.min(18, (span - 6) / points.length))
          const cy = Math.min(bottom - 24, Math.round(top + 9 + tick * Math.max(0, (2500 - rating(offer)) / 500)))
          s.oval(cx + dx, cy, 5, 5, offer === this.selected ? K : P, K)
          if (offer === this.selected) s.oval(cx + dx, cy, 2, 2, P)
          if (!busy) this.hits.push({ x: cx + dx - 7, y: cy - 9, w: 15, h: 19, key: 'select', row: offer })
        })
      })
    } else {
      const player = left + (watch ? 65 : 46)
      const clock = right - (watch ? 55 : 99)
      const rating = clock - 44
      const startMode = right - 58
      label(s, left + 7, top + 6, watch ? 'Game' : 'No.')
      label(s, player, top + 6, watch ? 'Players' : 'Player')
      label(s, rating, top + 6, 'Rating')
      label(s, clock, top + 6, 'Clock')
      if (!watch) label(s, startMode, top + 6, 'Start')
      s.rect(left, top + 20, right - left, 1)
      rows?.slice(start, start + this.count).forEach((r, i) => {
        const line = top + 21 + i * rowHeight
        const selected = this.selected === r
        const ink = selected ? P : K
        if (selected) s.rect(left + 1, line, right - left - 2, rowHeight)
        else if (i) s.rect(left + 1, line, right - left - 2, 1, MID)
        if (!busy) this.hits.push({ x: left, y: line, w: right - left, h: rowHeight, row: r, key: 'select' })
        const ty = line + ('name' in r ? 8 : 3)
        const handle = (x: number, y: number, name: string) => {
          if (g.favourite(name)) name = '* ' + name
          const space = rating - x - 4
          if (width(name) <= space) label(s, x, y, name, ink)
          else mono(s, x, y, clip(name, Math.floor(space / 7)), ink)
        }
        mono(s, left + 7, ty, clip(String(r.id), watch ? 7 : 5), ink)
        mono(s, clock, ty, clip(r.control, 7), ink)
        if ('name' in r) {
          handle(player, ty, r.name)
          mono(s, rating, ty, r.rating ?? '—', ink)
          mono(s, startMode, ty, r.manual ? 'Ask' : 'Instant', ink)
        } else {
          // Keep both handles and their ratings aligned. The two lines form a
          // single selectable game even when the list is just 320 pixels wide.
          label(s, left + 7, ty + 14, r.category ?? '', ink)
          if (r.rated !== undefined) label(s, clock, ty + 14, r.rated ? 'Rated' : 'Unrated', ink)
          for (const side of ['white', 'black'] as const) {
            const y = ty + (side === 'white' ? 0 : 14)
            s.rect(player, y + 1, 9, 9, ink)
            s.rect(player + 1, y + 2, 7, 7, side === 'white' ? P : K)
            handle(player + 14, y, r[side])
            mono(s, rating, y, (side === 'white' ? r.whiteRating : r.blackRating) ?? '—', ink)
          }
        }
      })
    }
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
              : this.filterIndex
                ? 'No games match this filter.'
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
        : this.graph && this.selected && 'name' in this.selected
          ? [this.selected.name, this.selected.rating, this.selected.control].filter(Boolean).join('  ')
          : this.selected && 'name' in this.selected && this.selected.manual
            ? 'The player must confirm.'
            : !this.selected && g.message !== g.connectedMessage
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
    add(right - 155, footer, 63, refresh ? 'Back' : 'Cancel', refresh ? 'lobby' : 'dismiss')
    const action = watch
      ? 'Watch'
      : this.selected && 'name' in this.selected && this.selected.manual
        ? 'Request'
        : 'Accept'
    add(right - 79, footer, 79, action, 'accept', true, !!this.selected)
  }
}
