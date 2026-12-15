import { box, button } from './mac.ts'
import { makeSquare } from 'chessops/util'
import { label, width } from './font.ts'
import { Surface, K, P } from './ink.ts'
import { W } from './projection.ts'
import { promotions, type Game } from './game.ts'
import { FicsGame, blitzControls } from './fics-game.ts'
import { stamp } from './staunton.ts'

type Item = [title: string, key: string, checked?: boolean]
type Menu = { title: string; x: number; items: Item[] }
export type Sheet = 'help' | 'record' | 'new' | 'promote' | 'resign' | 'leave' | 'lobby' | 'result'
const bar = 22,
  itemHeight = 21,
  menuWidth = 158
const crest = [0x0180, 0x43c2, 0x67e6, 0x7ffe, 0x3ffc, 0x0000, 0x1ff8, 0x0ff0, 0x0e70, 0x0c30, 0x1c38, 0x3ffc, 0x3ffc]

function menus(g: Game, w: number) {
  const compact = w < 620
  const items: Menu[] = [
    { title: '', x: 6, items: [['About Rook & Crown…', '?']] },
    {
      title: 'Play',
      x: 39,
      items: [
        ['Live Blitz…', 'g'],
        ['New Game…', 'n'],
        ['Move Record', 'h'],
      ],
    },
    {
      title: 'Move',
      x: 91,
      items: [
        ['Undo Move', 'u'],
        ['Flip Board', 'f'],
      ],
    },
    {
      title: 'Settings',
      x: 153,
      items: [
        ['Play Computer', 'm', g.mode === 'CPU'],
        ['Two Players', 'm', g.mode === '2P'],
        ['3D Battles', 'b', g.battle],
        ['2D Board', '2', g.flat],
        ['3D Board', '3', !g.flat],
      ],
    },
    {
      title: 'Level',
      x: 224,
      items: [
        ['Page', 'p', g.depth === 1],
        ['Squire', 's', g.depth === 2],
        ['Knight', 'k', g.depth === 3],
      ],
    },
  ]
  if (g.mode === 'FICS') {
    items[1].items = [['Live Blitz…', 'g', true], ['Over the Board', 'local'], ['Move Record', 'h']]
    items[2].items[0] = ['Resign…', 'r']
    items[3].items = items[3].items.slice(2)
    items.pop()
  }
  if (w < 380 && g.mode !== 'FICS') items[3].items.push(...items.pop()!.items)
  if (compact) items.forEach((item, i) => { item.x = [6, 33, 77, 128, 193][i] })
  if (!compact) items.push({ title: 'Help', x: 279, items: [['How to Play', '?']] })
  return items
}

export class MenuBar {
  width = W
  get clockWidth() { return this.width < 380 ? 39 : 80 }
  get deskLeft() { return this.width - (this.width < 620 ? 46 : 87) }

  open = -1
  hover = -1
  sheet?: Sheet
  role = 0
  private buttons: { x: number; y: number; w: number; h: number; key: string }[] = []

  close() {
    this.open = this.hover = -1
    this.sheet = undefined
  }

  // Undefined passes through to the board. An empty key consumes the press.
  pointer(g: Game, x: number, y: number, action: string): string | undefined {
    if (this.sheet) {
      if (action !== 'press') return ''
      const hit = this.buttons.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)
      return hit?.key ?? ''
    }
    const width = this.width
    const compact = width < 620
    const choices = menus(g, this.width)
    const last = compact ? choices.length === 4 ? 193 : 242 : 332
    if (y >= 0 && y < bar && (action === 'press' || this.open !== -1)) {
      if (x > width - 36 && action === 'press') return '?'
      if (g.mode === 'FICS' && action === 'press' && x >= this.deskLeft - 3 - 2*this.clockWidth) return 'g'
      const index = choices.findIndex((m, i) => x >= m.x && x < (choices[i + 1]?.x ?? last))
      if (index !== -1) {
        this.open = action === 'press' && index === this.open ? -1 : index
        this.hover = -1
        return ''
      }
    }
    const menu = choices[this.open]
    if (!menu) return
    const i = Math.floor((y - bar) / itemHeight)
    const left = Math.min(menu.x, width-menuWidth-2)
    this.hover = x >= left && x < left + menuWidth && menu.items[i] ? i : -1
    if (action === 'move' || (action === 'release' && this.hover < 0)) return ''
    const item = menu.items[this.hover]
    this.close()
    if (!item || (item[1] === 'm' && item[2])) return ''
    return item[1]
  }

  draw(s: Surface, g: Game, now: Date, moving: boolean, clocks?: ReturnType<FicsGame['clocks']>, desk?: { open: boolean; study: boolean }) {
    const W = this.width = s.width, H = s.height
    const compact = W < 620
    const choices = menus(g, this.width)
    const last = compact ? choices.length === 4 ? 193 : 242 : 332
    s.rect(0, 0, W, bar, K)
    s.rect(0, 0, W, bar - 2, P)
    for (let i = 0; i < 4; i++) {
      const n = [5, 3, 2, 1][i]
      s.rect(0, i, n, 1)
      s.rect(W - n, i, n, 1)
    }
    choices.forEach(({ title, x }, i) => {
      const active = i === this.open
      if (active) s.rect(x, 0, (choices[i + 1]?.x ?? last) - x, 20, K)
      if (i === 0) {
        for (const [y, bits] of crest.entries())
          for (let j = 0; j < 16; j++) if (bits & (1 << j)) s.dot(13 + j, y + 4, active ? P : K)
      } else label(s, x + 9, 5, title, active ? P : K)
    })
    const time =
      String(now.getHours() % 12 || 12) +
      ':' +
      String(now.getMinutes()).padStart(2, '0') +
      (now.getHours() < 12 ? ' AM' : ' PM')
    const end = desk ? this.deskLeft - 3 : W - 35
    if (!compact && g.mode !== 'FICS') label(s, end - 5 - width(time), 5, time)
    if (desk) {
      if (desk.open) s.rect(this.deskLeft, 0, W-this.deskLeft, 20)
      label(s, this.deskLeft + 7, 5, compact ? 'Desk' : desk.open ? 'Hide Desk' : 'Chess Desk', desk.open ? P : K)
    } else {
      s.oval(W-24, 10, 8, 8, P, K)
      label(s, W-27, 5, '?')
    }
    const turn = g.pos.turn === 'white' ? 'White' : 'Black'
    const san = g.history.at(-1)?.san
    const status = moving
      ? san!
      : (g.status() ??
        (g.pos.isCheck()
          ? turn + ' in check'
          : g.selected !== undefined
            ? turn + '  ' + makeSquare(g.selected)
            : turn + ' to move'))
    const text = !compact && !moving && san && !g.status() ? san + '    ' + status : status
    if (g.mode === 'FICS' && g instanceof FicsGame) {
      if (clocks) {
        const size = this.clockWidth
        const clock = (left: number, color: 'white' | 'black') => {
          const active = clocks.turn === color
          const tag = (size < 80 ? '' : g.side === color ? 'You ' : 'Opp ') + clocks[color]
          if (active) s.rect(left, 0, size, 20)
          else s.rect(left, 0, 1, 20)
          label(s, left + ((size - width(tag)) >> 1), 5, tag, active ? P : K)
        }
        clock(end - 2*size, g.side === 'black' ? 'white' : 'black')
        clock(end - size, g.side ?? 'white')
      } else {
        const badge = g.phase === 'seeking' ? (W < 380 ? 'Seek ' : 'Finding ') + g.control + '…' : 'Live  ' + g.control
        label(s, end - width(badge) - 3, 5, badge)
      }
    } else {
      const right = end - (compact ? 2 : width(time) + 18)
      let caption = right - width(text) < last + 3 ? status : text
      if (right - width(caption) < last + 3) caption = g.pos.isCheck() ? 'Check' : turn
      label(s, right - width(caption), 5, caption)
    }
    const menu = choices[this.open]
    if (menu) {
      const left = Math.min(menu.x, W-menuWidth-2)
      box(s, left, bar - 2, menuWidth, menu.items.length * itemHeight + 4)
      menu.items.forEach(([title, key, checked], i) => {
        const y = bar + i * itemHeight
        if (i === this.hover) s.rect(left + 1, y, menuWidth - 2, itemHeight)
        const ink = i === this.hover ? P : K
        if (checked) label(s, left + 6, y + 5, '✓', ink)
        label(s, left + 21, y + 5, title, ink)
        if (/^[a-z]$/.test(key) && key !== 'm') label(s, left + menuWidth - 18, y + 5, key.toUpperCase(), ink)
      })
    }
    this.buttons = []
    if (!this.sheet || desk?.study) return
    const record = this.sheet === 'record'
    const newGame = this.sheet === 'new'
    const resign = this.sheet === 'resign'
    const promotion = this.sheet === 'promote'
    const leave = this.sheet === 'leave'
    const lobby = this.sheet === 'lobby' && g instanceof FicsGame ? g : undefined
    const result = this.sheet === 'result' ? g.result() : undefined
    const w = Math.min(342, (W & ~1)-8),
      h = record ? 270 : promotion ? 174 : lobby ? 200 : result ? 144 : newGame || resign || leave ? 104 : 173
    const x = (W - w) >> 1,
      y = Math.round((H - h) / 2)
    box(s, x, y, w, h)
    box(s, x + 3, y + 3, w - 6, h - 6, false)
    const title = lobby ? 'Live Blitz' : result ? result.title : leave ? 'Leave this game?' : record
      ? 'Move Record'
      : promotion
        ? 'Promote pawn to…'
        : newGame
          ? 'Start a new game?'
          : resign ? 'Resign this game?' : 'Rook & Crown'
    const centered = (title: string, yy: number) => label(s, (W - width(title)) >> 1, yy, title)
    for (let i = 0; i < 6; i++) s.rect(x+9, y+11+i*2, w-18, 1)
    s.rect((W-width(title) >> 1)-8, y+8, width(title)+16, 17, P)
    centered(title, y + 11)
    s.rect(x+4, y+29, w-8, 1)
    const add = (dx: number, bw: number, title: string, key: string, primary = false) => {
      dx = Math.round(dx*w/342)
      bw = Math.round(bw*w/342)
      const by = y + h - 40
      this.buttons.push({ x: x + dx - 4, y: by - 5, w: bw + 8, h: 32, key })
      button(s, x + dx, by, bw, title, primary)
    }
    if (promotion && g.promotion) {
      promotions.forEach((role, i) => {
        const slot = Math.floor((w-24)/4), left = x + ((w-4*slot)>>1) + slot*i, top = y + 39
        s.rect(left, top, slot+1, 76)
        s.rect(left + 1, top + 1, slot-1, 74, P)
        if (i === this.role) s.rect(left, top+51, slot+1, 25)
        stamp(s, { role, color: g.pos.board.get(g.promotion!.from)?.color ?? g.pos.turn }, left + (slot>>1), top + 25)
        const caption = role[0].toUpperCase() + role.slice(1) + ' ' + 'QRBN'[i]
        label(s, left + ((slot - width(caption)) >> 1), top + 58, caption, i === this.role ? P : K)
        this.buttons.push({ x: left, y: top, w: slot, h: 76, key: 'qrbn'[i] })
      })
      add(127, 88, 'Cancel', 'escape')
    } else if (lobby) {
      const playing = lobby.phase === 'playing'
      const seeking = lobby.phase === 'seeking'
      centered(playing ? 'Game in progress' : lobby.message, y + 43)
      if (!playing) {
        blitzControls.forEach((control, i) => {
          const slot = Math.floor((w-24)/4), left = x + ((w-4*slot)>>1) + slot*i, top = y + 67
          const selected = control === lobby.control
          s.oval(left+19, top+13, 6, 6, P, K)
          if (selected) s.oval(left+19, top+13, 3, 3, K)
          label(s, left+32, top+8, control)
          if (!seeking) this.buttons.push({ x: left, y: top, w: slot, h: 26, key: control })
        })
        const count = lobby.openOffers()
        centered(count === undefined ? 'Open seeks unavailable' :
          count === 0 ? 'No open seeks for ' + lobby.control :
          count + (count === 1 ? ' player' : ' players') + ' advertising ' + lobby.control, y + 105)
        if (lobby.phase !== 'connecting')
          add(170, 151, seeking ? 'Cancel search' : lobby.phase === 'offline' ? 'Retry & find' : 'Find opponent', 'o', true)
      } else add(178, 143, 'Resume game', 'dismiss', true)
      add(21, 140, 'Over the Board', 'local')
    } else if (result) {
      centered(result.detail || 'Game over', y + 46)
      centered(g instanceof FicsGame ? (g.interrupted ? 'FICS cannot resume guest games' : 'Live Blitz  ·  ' + g.control) : 'Over the Board', y + 65)
      add(25, 127, 'Review board', 'dismiss')
      add(180, 137, g instanceof FicsGame ? (g.interrupted ? 'Back to lobby' : 'Play again') : 'New Game', 'again', true)
    } else if (resign || leave) {
      add(73, 90, 'Cancel', 'escape')
      add(178, 90, leave ? 'Leave' : 'Resign', leave ? 'leave' : 'resign')
    } else if (promotion) {
      add(127, 88, 'Cancel', 'escape')
    } else if (newGame) {
      add(73, 90, 'Cancel', 'escape')
      add(178, 90, 'New Game', 'confirm', true)
    } else {
      const lines = record
        ? []
        : [
            'Drag a piece or click two squares.',
            'Use arrows and Return to play by keyboard.',
            'U  Undo     F  Flip     H  Move record',
            'G  Live Blitz    M  Players    B  Battles',
            '2 / 3 / V  View    N  New game    Esc  Cancel',
          ]
      if (record) {
        const count = Math.ceil(g.history.length / 2)
        if (!count) lines.push('No moves yet.')
        for (let i = Math.max(0, count - 10); i < count; i++)
          lines.push(i + 1 + '.       ' + g.history[i * 2].san + '        ' + (g.history[i * 2 + 1]?.san ?? ''))
      }
      if (!record && g.mode === 'FICS') lines.splice(2, 3, 'G  Lobby      O  Find      Esc  Cancel', 'R  Resign     F  Flip     H  Move record', '2 / 3 / V  View    B  Battles    Q  Quit')
      lines.forEach((line, i) => label(s, x + (w < 342 ? 13 : 25), y + 43 + i * 17, line))
      add(233, 88, 'OK', 'escape', true)
    }
  }
}
