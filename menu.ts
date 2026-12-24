import { box, button, checkbox, hitControl, titleBar } from './mac.ts'
import { label, mono, width, prose, textWidth } from './font.ts'
import { Surface, K, P } from './ink.ts'
import { W } from './projection.ts'
import { promotions, type Game } from './game.ts'
import { FicsGame, blitzControls } from './fics-game.ts'
import { stamp } from './staunton.ts'
import { FicsPanels } from './fics-panels.ts'
import { OpenGames } from './open-games.ts'
import { canChangeAccount, Table } from './table.ts'
import { courtTitles, verdict } from './vizier.ts'
import { isLive } from './companion/commands.ts'
import { makeSquare } from 'chessops/util'

type Item = [title: string, key: string, checked?: boolean, disabled?: boolean]
type Menu = { title: string; x: number; items: Item[] }
type Button = { x: number; y: number; w: number; h: number; key: string }
// Each sheet has one title and a default height at desktop scale.
const sheets = {
  help: ['ChessDuel 64', 224],
  honours: ['Court Appointments', 238],
  prefs: ['Preferences', 280],
  record: ['Move Record', 254],
  library: ['Game Library', 264],
  lobby: ['Live Blitz', 248],
  account: ['FICS Account', 248],
  players: ['Players', 252],
  stored: ['Stored Games', 222],
  player: ['Play The Vizier', 211],
  new: ['Start a new game?', 110],
  reset: ['Reset ChessDuel 64?', 198],
  resign: ['Resign this game?', 110],
  leave: ['Leave and resign?', 110],
  result: ['Game over', 201],
  info: ['Game Information', 154],
  opponent: ['Choose an opponent', 136],
  invite: ['Invite a Friend', 156],
  incoming: ['Game invitation', 129],
  promote: ['Promote pawn to…', 174],
  watch: ['Watch', 228],
  offers: ['Open Games', 228],
} as const
export type Sheet = keyof typeof sheets

const bar = 20,
  menuWidth = 192
// Reserve both ten-character clocks, including the fractional second, before
// choosing which headings to fold into other menus.
const clockWidth = 2 * (10 * 7 + 6)
const headingWidth = (padding: number, ...titles: string[]) =>
  4 + (padding === 11 ? 25 : 31) + titles.reduce((n, title) => n + width(title) + padding, 0)
const fullHeadings = headingWidth(17, 'File', 'Edit', 'Game', 'Move', 'Board', 'Network', 'Window')
const compactHeadings = headingWidth(13, 'Game', 'Move', 'Board', 'Network', 'Window')
const tightHeadings = headingWidth(11, 'Game', 'Move', 'Board', 'Net')
const crest = [0x0180, 0x43c2, 0x67e6, 0x7ffe, 0x3ffc, 0, 0x1ff8, 0x0ff0, 0x0e70, 0x0c30, 0x1c38, 0x3ffc, 0x3ffc]
type Action = [label: string, key: string]
export const opponents: Action[] = [
  ['The Vizier…', 'player'],
  ['Two Players', 'two'],
  ['Live Blitz…', 'g'],
]
export const sides: Action[] = [
  ['White', 'white'],
  ['Black', 'black'],
  ['Random', 'random'],
]
export const levels: Action[] = [
  ['Page', 'p'],
  ['Squire', 's'],
  ['Knight', 'k'],
]
export const watchControls: Action[] = [
  ['Rewind', 'rewind'],
  ['Next', 'forward'],
  ['Jump to Live', 'jump-live'],
]
export function resetLines(native: boolean) {
  return [
    'Erase this board, saved games,',
    'notes, rivals and settings.',
    native ? 'Remove saved FICS sign-in.' : 'Clear auto sign-in and voice data.',
    'Exports and your FICS account stay.',
    'This cannot be undone.',
  ]
}

export const confirmation = {
  reset: ['Erase All', 'erase'],
  new: ['New Game', 'confirm'],
  leave: ['Leave', 'leave'],
  resign: ['Resign', 'resign'],
} satisfies Record<string, Action>

type DeskState = { canAsk?: boolean; open: boolean; study: boolean; sounds?: boolean; speech?: boolean }
const fit = (t: string, n: number, measure = width) => {
  if (measure(t) <= n) return t
  while (t.length && measure(t + '…') > n) t = t.slice(0, -1)
  return t + '…'
}

export function matchHeader(f: FicsGame) {
  const state = f.phase === 'watching' ? 'Watching' : 'Game'
  const rated = f.matchRated === undefined ? '' : f.matchRated ? 'Rated' : 'Unrated'
  return [state + ' #' + f.id, f.matchControl, f.matchType, rated].filter(Boolean).join('   ·   ')
}

export function gameInfo(g: Game) {
  const mode = g.mode === 'CPU' ? 'The Vizier · ' + levels[g.depth - 1][0] : 'Two Players'
  return {
    mode: g instanceof FicsGame ? g.message : mode,
    status: g.result()?.title ?? (g.pos.turn === 'white' ? 'White to move' : 'Black to move'),
    moves: g.history
      .slice(-5)
      .map(({ san }) => san)
      .join('   '),
  }
}

export function profileRows(f: FicsGame) {
  return ['Lightning', 'Blitz', 'Standard'].map((name) => {
    const r = f.myRatings.find((item) => item.category === name)
    return [name, ...[r?.rating, r?.wins, r?.losses, r?.draws].map((v) => String(v ?? '-'))]
  })
}

export function menus(g: Game, w: number, table: Table, study: boolean, source: Game = g) {
  const f = g instanceof FicsGame ? g : undefined
  const playing = f?.phase === 'playing',
    watching = f?.phase === 'watching'
  const locked = isLive(g)
  const p = table.prefs
  const file: Item[] = [
    ['Game Library…', 'library', false, locked],
    ['Save Game', 'save', false, locked || !source.history.length],
    ['Open PGN…', 'import', false, locked],
    ['Export PGN…', 'export', false, locked],
    ['Share Finish…', 'share', false, locked || !source.pos.isCheckmate()],
    ['Replay Intro', 'intro', false, locked],
  ]
  const edit: Item[] = [
    ['Undo Move', 'u', false, !!f || study || !source.history.length],
    ['Note on Move…', 'note', false, locked || !source.history.length],
    ['Preferences…', 'prefs'],
  ]
  const network: Item[] = [
    ['Live Blitz…', 'g'],
    ['Open Games…', 'offers', false, playing || watching],
    ['Invite a Friend…', 'invite', false, playing || watching],
    [watching ? 'Stop Watching' : 'Watch a Game…', watching ? 'stop-watch' : 'watch', false, playing],
    [f?.drawOffered ? 'Accept Draw' : 'Offer Draw', 'draw', false, !playing],
    ['Resign…', 'r', false, !playing],
    ['Over the Board', 'local', false, !f],
    ['Players…', 'players', false, !f || f.seeking || f.watchingPending],
    ['Stored Games…', 'stored', false, !f?.registered || !canChangeAccount(f)],
    ['FICS Account…', 'a'],
  ]
  if (watching) network.splice(-1, 0, ['Jump to Live', 'jump-live', false, !f.paused])
  const win: Item[] = [
    ['Game Information', 'info', p.info],
    ['Move Record', 'h', p.record],
    ['The Vizier', 'desk', p.desk],
    ['Both Boards', 'both', p.both, false],
  ]
  const play: Item[] = [
    [f ? 'Over the Board' : 'New Game…', f ? 'local' : 'n'],
    ['Two Players', 'two', g.mode === '2P', !!f],
    ['Play The Vizier…', 'player', g.mode === 'CPU', !!f],
    ...network.slice(0, 2),
    ['Daily Puzzle', 'daily', false, locked],
    ['Practice…', 'practice', false, locked],
    ['Clock ' + (g.timeControl ?? 'Off') + '…', 'clock', false, !!f || study || !!g.history.length],
  ]
  const move: Item[] = [
    edit[0],
    ['Move Record', 'h'],
    ['Review Game', 'review', study, locked],
    ['Play from Here', 'play-from-here', false, locked || !study],
    ['Replay Finish', 'replay', false, locked || !source.history.length],
    ['Return to Game', 'home', false, !study],
    ['Claim Draw', 'claim', false, locked || study || !g.claimReason()],
    ['Turning Point', 'turn', false, locked || !source.history.length],
  ]
  const board: Item[] = [
    ['2D Board', '2', g.flat],
    ['3D Court', '3', !g.flat],
    ['Both Boards', 'both', p.both],
    ['Flip Board', 'f', g.flip],
    ['Show Last Move', 'markers', p.markers],
    ['3D Battles', 'b', g.battle],
    ['Battle Gallery', 'gallery', false, locked],
    ['Preferences…', 'prefs'],
  ]
  const built: Menu[] = []
  const live = playing || watching || !!g.timeControl
  const room = w - clockWidth - 2
  const compact = w < 493 || (live && room - 84 < fullHeadings)
  const tight = w < 406 || (live && room - 48 < compactHeadings)
  const smallNet = live && room - 48 < tightHeadings
  let x = 4
  const add = (title: string, items: Item[]) => {
    built.push({ title, items, x })
    x += title ? width(title) + (tight ? 11 : compact ? 13 : 17) : tight ? 25 : 31
  }
  add('', [
    ['About ChessDuel 64…', '?'],
    ['Preferences…', 'prefs'],
    [table.native ? 'Play on the Web' : 'Install in Terminal…', 'platform'],
    ['System Reset…', 'reset', false, !table.canReset(g)],
    ...(compact ? [...file, ...edit.slice(0, 2)] : []),
  ])
  if (!compact) {
    add('File', file)
    add('Edit', edit)
  }
  if (smallNet) {
    // The compact Game menu keeps every available live action, including
    // Stop Watching. Omit disabled commands so the last row stays on screen.
    const extra = network.slice(2).filter(([, key]) => key !== 'local')
    add(
      'Game',
      [...play, ...move.slice(1), ...extra].filter((item) => !item[3])
    )
  } else {
    add('Game', play)
    add('Move', move)
  }
  add('Board', board)
  if (!smallNet) add(tight ? 'Net' : 'Network', network)
  if (!tight) add('Window', win)
  else board.push(...win.slice(0, 3))
  return { built, end: x, compact, inset: tight ? 5 : compact ? 6 : 8 }
}

export class MenuBar {
  table: Table
  constructor(table = new Table()) {
    this.table = table
  }
  width = W
  open = -1
  hover = -1
  sheet?: Sheet
  role = 0
  side: 'white' | 'black' | 'random' = 'white'
  strength = 2
  offers = new OpenGames()
  directory = new FicsPanels()
  directoryBack?: Sheet
  private buttons: Button[] = []
  private pressed?: Button
  private tracking = false
  private fromHeading = false
  private rowHeight = 20
  private headings?: ReturnType<typeof menus>
  private clockStart = Infinity
  touchSpan = 0
  private recordOffset = 0
  private pageSize = 8
  private dialog?: { sheet: Sheet; x: number; y: number; w: number; h: number; width: number; height: number }
  private drag?: { dx: number; dy: number }
  private pressedOver = false
  preferences(g: Game, audio?: Pick<DeskState, 'sounds' | 'speech'>): [string, string, boolean][] {
    const p = this.table.prefs
    return [
      ['Opening title', 'intro-pref', p.intro],
      ['Music', 'music', p.music],
      ['Sound effects', 'sound', audio?.sounds ?? true],
      ['Clock ticks', 'ticks', p.ticks],
      ['Motion', 'motion', p.motion],
      ['3D battles', 'b', g.battle],
      ['Commentary', 'commentary', p.commentary],
      ['Spoken replies', 'speech', audio?.speech ?? false],
      ['Last move', 'markers', p.markers],
      ['Game info', 'info-pref', p.info],
    ]
  }

  title(sheet: Sheet, g: Game) {
    return (sheet === 'result' && g.result()?.title) || sheets[sheet][0]
  }

  libraryLines() {
    const { entries, selected } = this.table
    const e = entries[selected]
    if (!e) return ['Your finished games will appear here.']
    return [
      e.date + '    ' + (selected + 1) + ' of ' + entries.length,
      [e.white, e.whiteElo, '  ' + e.score + '  ', e.black, e.blackElo].filter(Boolean).join(' '),
      e.note ? 'Move ' + Math.ceil((e.ply ?? 1) / 2) + '   ' + e.note : e.board.moves.length + ' half-moves',
    ]
  }

  resultActions(g: Game, canAsk = false): Action[][] {
    const f = g instanceof FicsGame ? g : undefined
    const replay: Action[] = g.history.length ? [['Replay', 'replay']] : []
    const close: Action = ['Close', 'dismiss']
    const pgn: Action = ['Export PGN', 'export']
    if (f?.interrupted)
      return [
        [['Review locally', 'review'], pgn],
        [...replay, ['Over the Board', 'local']],
        [close, [f.needsLogin ? 'FICS Account…' : 'Back to lobby', 'again']],
      ]
    const review: Action[] = [['Review', 'review']]
    if (canAsk) review.push(['Ask The Vizier', 'debrief'])
    const rematch = f?.rematchLabel
    let again = 'New Game'
    if (f?.needsLogin) again = 'FICS Account…'
    else if (f?.side) again = (f.rated ? 'Rated ' : 'Another ') + f.control
    else if (f) again = 'Back to lobby'
    return [
      [...review, ...replay],
      [
        g.pos.isCheckmate() ? ['Share Finish', 'share'] : pgn,
        rematch ? [rematch, 'rematch'] : ['Game Library', 'library'],
      ],
      [f?.side ? ['Lobby', 'g'] : close, [again, 'again']],
    ]
  }

  resultLine(g: Game) {
    if (!(g instanceof FicsGame)) return this.table.prefs.commentary ? verdict(g) : ''
    if (g.interrupted) return g.needsLogin ? 'Sign in to check Stored Games.' : 'Last position saved for review.'
    return this.table.score || 'FICS   ·   ' + g.matchControl
  }

  get deskLeft() {
    return this.width - (this.headings?.compact || this.width < 560 ? 48 : 84)
  }
  get captured() {
    return this.tracking || !!this.pressed || !!this.drag
  }
  close() {
    this.open = this.hover = -1
    this.sheet = this.pressed = undefined
    this.tracking = this.fromHeading = this.pressedOver = false
    this.drag = this.dialog = undefined
    this.recordOffset = 0
    this.buttons = []
  }

  pointer(g: Game, x: number, y: number, action: string): string | undefined {
    if (this.sheet === 'offers' || this.sheet === 'watch') return this.offers.pointer(x, y, action, this.touchSpan)
    if (this.sheet) {
      const hit = hitControl(this.buttons, x, y, this.touchSpan)
      const r = this.dialog
      if (r?.sheet === this.sheet) {
        if (action === 'press' && !hit && y >= r.y && y < r.y + 25 && x >= r.x && x < r.x + r.w)
          this.drag = { dx: x - r.x, dy: y - r.y }
        if (this.drag) {
          if (x >= 0 && y >= 0) {
            r.x = Math.max(2, Math.min(r.width - r.w - 3, x - this.drag.dx))
            r.y = Math.max(bar + 2, Math.min(r.height - r.h - 3, y - this.drag.dy))
          }
          if (action === 'release') this.drag = undefined
          return ''
        }
      }
      if (action === 'press') this.pressed = hit
      this.pressedOver = !!hit && hit.key === this.pressed?.key && hit.x === this.pressed.x && hit.y === this.pressed.y
      if (action !== 'release') return ''
      this.pressed = undefined
      return this.pressedOver ? hit!.key : ''
    }
    const { built, end } = this.headings ?? menus(g, this.width, this.table, false)
    // Extend touch targets into the coordinate strip above the first rank.
    if (action === 'press') this.fromHeading = this.open < 0
    const barHit = this.table.touch && this.fromHeading ? 33 : bar
    if (y >= 0 && y < barHit && x >= 0 && (action === 'press' || this.open >= 0)) {
      if (x >= this.deskLeft && action === 'press') {
        this.close()
        return 'desk'
      }
      if (x >= this.clockStart && action === 'press') {
        this.close()
        return g instanceof FicsGame ? 'g' : 'opponent'
      }
      const i = built.findIndex((m, i) => x >= m.x && x < (built[i + 1]?.x ?? end))
      if (i !== -1) {
        if (action === 'release') {
          this.fromHeading = this.tracking = false
          return ''
        }
        if (action === 'press' && this.open === i) {
          this.close()
          return ''
        }
        this.open = i
        this.hover = -1
        if (action === 'press') this.tracking = true
        return ''
      }
    }
    const menu = built[this.open]
    if (!menu) return
    const i = Math.floor((y - bar) / this.rowHeight)
    const left = Math.min(menu.x, this.width - menuWidth - 1)
    const hit = x > left && x < left + menuWidth && menu.items[i] && !menu.items[i][3]
    this.hover = hit ? i : -1
    if (action === 'press') {
      if (!hit) {
        this.close()
        return ''
      }
      this.tracking = true
    }
    if (action !== 'release' || !this.tracking) return ''
    this.close()
    return hit ? menu.items[i][1] : ''
  }

  draw(
    s: Surface,
    g: Game,
    now: Date,
    moving: boolean,
    clocks?: ReturnType<FicsGame['clocks']>,
    desk?: DeskState,
    source?: Game
  ) {
    const w = (this.width = s.width),
      h = s.height
    const f = g instanceof FicsGame ? g : undefined
    const { built, end, inset } = (this.headings = menus(g, w, this.table, !!desk?.study, source))
    s.rect(0, 0, w, bar, K)
    s.rect(0, 0, w, bar - 1, P)
    for (let i = 0; i < 4; i++) {
      const n = [4, 2, 1, 1][i]
      s.rect(0, i, n, 1)
      s.rect(w - n, i, n, 1)
    }
    built.forEach(({ title, x }, i) => {
      const active = i === this.open
      if (active) s.rect(x, 0, (built[i + 1]?.x ?? end) - x, 19)
      if (!i)
        crest.forEach((r, y) => {
          for (let j = 0; j < 16; j++) if (r & (1 << j)) s.dot(x + 5 + j, y + 3, active ? P : K)
        })
      else label(s, x + inset, 4, title, active ? P : K)
    })
    const right = this.deskLeft - 2
    this.clockStart = Infinity
    if (desk?.open) s.rect(this.deskLeft, 0, w - this.deskLeft, 19)
    const name = w - this.deskLeft < 84 ? 'Vizier' : 'The Vizier'
    label(s, this.deskLeft + ((w - this.deskLeft - width(name)) >> 1), 4, name, desk?.open ? P : K)
    const caption = (t: string) => {
      const line = fit(t, right - end - 4)
      if (right - end > 16) label(s, right - width(line) - 2, 4, line)
    }
    if (clocks) {
      const span = Math.min(100, Math.floor((right - end) / 2))
      this.clockStart = right - 2 * span
      for (let i = 0; i < 2; i++) {
        const side = (i === 1) === (f?.side !== 'black') ? 'white' : 'black'
        const tag = f?.side ? (side === f.side ? 'You' : 'Opp') : side === 'white' ? 'W' : 'B'
        const text = tag + ' ' + clocks[side]
        const x = this.clockStart + i * span,
          active = side === clocks.turn
        s.rect(x, 0, active ? span : 1, 19)
        if (span >= 70) mono(s, x + ((span - 7 * text.length) >> 1), 4, text, active ? P : K)
        else {
          const short = tag[0] + ' ' + clocks[side]
          label(s, x + ((span - width(short)) >> 1), 4, short, active ? P : K)
        }
      }
      if (f?.drawOffered && this.clockStart - end > width('Draw offered') + 5) label(s, end + 3, 4, 'Draw offered')
    } else if (f) {
      this.clockStart = Math.max(end, right - 99)
      caption(f.seeking ? 'Finding ' + f.control + '…' : f.interrupted ? 'Interrupted' : 'Live ' + f.control)
    } else {
      const turn = g.pos.turn === 'white' ? 'White' : 'Black'
      const san = g.history.at(-1)?.san
      const status = desk?.study
        ? 'Review'
        : g.pos.isCheck()
          ? turn + ' in check'
          : g.selected !== undefined
            ? turn + ' ' + makeSquare(g.selected)
            : g.mode === 'CPU'
              ? g.pos.turn === g.cpuSide
                ? this.table.prefs.commentary
                  ? 'Plotting…'
                  : 'Thinking…'
                : 'Your move'
              : turn + ' to move'
      const time =
        (now.getHours() % 12 || 12) +
        ':' +
        String(now.getMinutes()).padStart(2, '0') +
        (now.getHours() < 12 ? ' AM' : ' PM')
      const mode = g.mode === 'CPU' ? levels[g.depth - 1][0] : 'Two Players'
      if (!san && !desk?.study) this.clockStart = end
      const t = (san ?? mode) + '   ' + status
      caption(
        width(t + '    ' + time) < right - end - 5
          ? t + '    ' + time
          : width(t) < right - end - 5
            ? t
            : !san && !desk?.study && g.selected === undefined && g.mode === '2P'
              ? width(mode + '…') <= right - end - 4
                ? mode + '…'
                : 'Local…'
              : moving && san
                ? san
                : status
      )
    }
    const list = built[this.open]
    if (list) {
      const x = Math.min(list.x, w - menuWidth - 1)
      const target = this.table.touch ? Math.max(36, this.touchSpan) : 20
      const row = (this.rowHeight = Math.min(target, Math.floor((h - bar - 4) / list.items.length)))
      box(s, x, bar - 1, menuWidth, list.items.length * row + 3)
      list.items.forEach(([title, key, on, disabled], i) => {
        const y = bar + i * row,
          selected = !disabled && i === this.hover,
          ink = selected ? P : K
        if (selected) s.rect(x + 1, y, menuWidth - 2, row)
        const textY = y + Math.floor((row - 10) / 2)
        if (on) label(s, x + 5, textY, '✓', ink)
        label(s, x + 20, textY, title, ink)
        if (/^[a-z23]$/.test(key)) label(s, x + menuWidth - 19, textY, key.toUpperCase(), ink)
        if (disabled)
          for (let j = y; j < y + row; j++)
            for (let k = x + 1; k < x + menuWidth - 1; k++) if ((j + k) % 2) s.dot(k, j, P)
      })
    }
    this.buttons = []
    if (!this.sheet) return
    if ((this.sheet === 'offers' || this.sheet === 'watch') && f) {
      this.offers.draw(s, f, this.sheet === 'watch')
      return
    }
    const t = this.table,
      p = t.prefs,
      which = this.sheet
    const stride = this.touchSpan
    let height: number = sheets[which][1]
    if (which === 'prefs') height = Math.max(height, 38 + stride * 7)
    if (which === 'record') height = Math.max(height, 92 + stride * 6)
    if (which === 'info' && f?.matchType) height = 218
    const bw = Math.min(354, w - 12),
      bh = Math.min(h - bar - 6, height)
    const dlg = this.dialog
    if (!dlg || dlg.sheet !== which || dlg.width !== w || dlg.height !== h || dlg.h !== bh) {
      this.drag = undefined
      this.dialog = {
        sheet: which,
        x: (w - bw) >> 1,
        y: bar + ((h - bar - bh) >> 1),
        w: bw,
        h: bh,
        width: w,
        height: h,
      }
    }
    const { x, y } = this.dialog!
    box(s, x, y, bw, bh)
    box(s, x + 3, y + 3, bw - 6, bh - 6, false)
    titleBar(s, x + 3, y + 3, bw - 6, this.title(which, g), true)
    const centered = (text: string, dy: number) => {
      const line = fit(text, bw - 24, textWidth)
      prose(s, x + ((bw - textWidth(line)) >> 1), y + dy, line)
    }
    const control = (left: number, top: number, sw: number, sh: number, key: string) => {
      this.buttons.push({ x: left, y: top, w: sw, h: sh, key })
      return this.pressedOver && this.pressed?.key === key
    }
    const buttons = (dy: number, items: Action[], primary = '') => {
      const slot = Math.floor((bw - 20) / items.length)
      items.forEach(([title, key], i) => {
        const left = x + 10 + slot * i
        const down = control(left, y + dy - 6, slot, 32, key)
        const text = key === 'debrief' && slot < 104 ? 'Ask Vizier' : fit(title, slot - 19)
        button(s, left + 6, y + dy, slot - 12, text, key === primary, down)
      })
    }
    // The close box always takes the same path as Escape, including
    // cancelling a promotion or declining an incoming challenge.
    if (control(x, y, 36, 31, 'escape')) s.rect(x + 14, y + 10, 8, 8)
    const bottom = bh - 34
    const matchDetails = (game: FicsGame) => {
      centered(matchHeader(game), 39)
      for (const [i, side] of (['white', 'black'] as const).entries()) {
        const top = y + 66 + 23 * i
        const rating = side === 'white' ? game.whiteRating : game.blackRating
        label(s, x + 18, top, i ? 'Black' : 'White')
        const right = x + bw - 19
        const clock = clocks?.[side] ?? ''
        const details = [rating, clock].filter(Boolean).join('    ')
        label(s, x + 71, top, fit(game[side] ?? '…', bw - 100 - width(details)))
        label(s, right - width(details), top, details)
      }
    }
    const ok = (...actions: Action[]) => buttons(bottom, [...actions, ['Close', 'dismiss']], 'dismiss')
    if (which === 'promote' && g.promotion) {
      promotions.forEach((role, i) => {
        const slot = Math.floor((bw - 24) / 4),
          left = x + 12 + i * slot,
          top = y + 38
        box(s, left, top, slot + 1, 76, false)
        const active = control(left, top, slot, 76, 'qrbn'[i]) || this.role === i
        if (active) s.rect(left, top + 51, slot, 25)
        stamp(s, { role, color: g.pos.board.get(g.promotion!.from)?.color ?? g.pos.turn }, left + (slot >> 1), top + 25)
        const text = role[0].toUpperCase() + role.slice(1) + ' ' + 'QRBN'[i]
        label(s, left + ((slot - width(text)) >> 1), top + 58, text, active ? P : K)
      })
      buttons(bottom, [['Cancel', 'escape']])
    } else if ((which === 'players' || which === 'stored') && f) {
      const { lines, actions } = this.directory.page(f, which)
      const step = Math.min(21, Math.floor((bottom - 43 - (actions.length - 1) * 34) / lines.length))
      lines.forEach((line, i) => centered(line, 36 + i * step))
      actions.forEach((row, i) => buttons(bottom - (actions.length - 1 - i) * 34, row, 'dismiss'))
    } else if (which === 'account' && f) {
      const change = canChangeAccount(f)
      const pending = f.needsLogin && f.phase === 'connecting'
      if (f.registered) {
        centered('Signed in as ' + f.guest, 37)
        const columns = [0, 0.39, 0.61, 0.81, 1]
        const row = (dy: number, values: string[]) => {
          values.forEach((value, i) => {
            const left = x + 17 + Math.round((bw - 34) * columns[i])
            const text = fit(value, (bw - 34) * (i ? 0.18 : 0.32))
            label(s, left - (i ? width(text) : 0), y + dy, text)
          })
        }
        row(61, ['Class', 'Rating', 'Won', 'Lost', 'Drew'])
        s.rect(x + 16, y + 78, bw - 32, 1)
        profileRows(f).forEach((values, i) => row(85 + i * 20, values))
        centered(change ? 'Leaving Live Blitz signs you out.' : 'Finish or stop before signing out.', 152)
        if (change)
          buttons(bottom - 34, [
            ['Players…', 'players'],
            ['Stored Games…', 'stored'],
          ])
        if (change)
          buttons(
            bottom,
            [
              ['Sign out', 'logout'],
              ['Back to lobby', 'g'],
            ],
            'g'
          )
        else buttons(bottom, [['Back', 'g']], 'g')
      } else {
        centered(pending ? 'Signing in…' : f.needsLogin ? 'Sign in to FICS' : 'Free Internet Chess Server', 39)
        const message = f.authError || (f.guest ? 'Playing as ' + f.guest : 'Guests can play and watch for free.')
        let split = message.length
        while (split > 0 && width(message.slice(0, split)) > bw - 28) split = message.lastIndexOf(' ', split - 1)
        centered(message.slice(0, split), 65)
        if (split < message.length) centered(message.slice(split + 1), 83)
        centered('Sign in for ratings and rated games.', 108)
        centered(t.native && t.notice ? t.notice : 'Register with FICS, then activate by email.', 132)
        if (change)
          buttons(
            179,
            [
              [t.native ? 'Copy sign-up link' : 'Register…', 'register'],
              ['Sign in…', 'login'],
            ],
            'login'
          )
        else if (!pending) centered('Stop the game or search to sign in.', 179)
        if (f.needsLogin && !pending)
          buttons(bottom, [
            ['Close', 'escape'],
            ['Continue as guest', 'logout'],
          ])
        else buttons(bottom, [pending ? ['Close', 'dismiss'] : [change ? 'Back to lobby' : 'Back', 'g']])
      }
    } else if (which === 'lobby' && f) {
      if (f.phase === 'watching') {
        matchDetails(f)
        centered(f.watchStatus, 118)
        buttons(158, [['Stop watching', 'stop-watch']])
        buttons(bottom, watchControls)
      } else if (f.phase === 'playing') {
        matchDetails(f)
        centered(f.drawOffered ? 'Your opponent offers a draw.' : gameInfo(f).status, 118)
        buttons(158, [
          [f.drawOffered ? 'Accept Draw' : 'Offer Draw', 'draw'],
          ['Resign…', 'r'],
        ])
        buttons(
          bottom,
          [
            ['Account…', 'account'],
            ['Resume', 'dismiss'],
          ],
          'dismiss'
        )
      } else {
        centered(f.registered && f.myRating && f.phase === 'idle' ? f.message + '   ·   ' + f.myRating : f.message, 38)
        blitzControls.forEach((c, i) => {
          const slot = Math.floor((bw - 22) / 4),
            left = x + 11 + i * slot,
            top = y + 66
          if (!f.seeking) control(left, top - 8, slot, 33, c)
          s.oval(left + 12, top + 5, 6, 6, P, K)
          if (c === f.control) s.oval(left + 12, top + 5, 3, 3, K)
          label(s, left + 23, top, c)
          const count = f.openOffers(c)
          const text = count === undefined ? '…' : count === 0 ? 'None' : count + ' open'
          label(s, left + ((slot - width(text)) >> 1), top + 24, text)
        })
        if (f.registered && !f.seeking) {
          const left = x + 16
          const down = control(left - 6, y + 107, (bw >> 1) - 10, 30, 'account')
          button(s, left, y + 112, (bw >> 1) - 22, 'Account…', false, down)
          const toggling = control(x + (bw >> 1), y + 107, (bw >> 1) - 10, 30, 'rated')
          checkbox(s, x + (bw >> 1) + 16, y + 116, 'Rated game', toggling ? !f.rated : f.rated)
        } else if (!f.seeking) {
          const left = x + (bw >> 1) + 6
          label(s, x + 20, y + 117, 'Unrated games')
          const down = control(left - 6, y + 107, (bw >> 1) - 10, 30, t.native ? 'account' : 'login')
          button(s, left, y + 112, (bw >> 1) - 22, 'Sign in / Register', false, down)
        } else centered(f.rated ? 'Rated search' : 'Unrated search', 117)
        if (!f.seeking) {
          buttons(144, [
            ['Open Games', 'offers'],
            ['Watch', 'watch'],
          ])
          buttons(178, [
            ['Invite a Friend', 'invite'],
            ['Over the Board', 'local'],
          ])
        }
        buttons(
          bottom,
          [
            f.seeking ? ['Cancel search', 'o'] : ['Close', 'escape'],
            f.seeking ? ['Hide', 'dismiss'] : [f.phase === 'offline' ? 'Reconnect & play' : 'Find opponent', 'o'],
          ],
          'o'
        )
      }
    } else if (which === 'incoming' && f) {
      centered(
        (t.invitation?.name ?? f.challenger ?? 'Guest') +
          '   ·   ' +
          (t.invitation?.control ?? f.challengeControl ?? '') +
          (!t.invitation && f.challengeRated ? ' rated' : ' unrated'),
        39
      )
      centered(t.invitation ? 'Send this player a challenge?' : 'Accept this challenge?', 64)
      buttons(
        bottom,
        [
          ['Cancel', 'decline'],
          [t.invitation ? 'Challenge' : 'Accept', 'accept'],
        ],
        'decline'
      )
    } else if (which === 'invite' && f) {
      centered('Invite a friend to play ' + f.control + ' unrated.', 40)
      centered(f.guest ? 'You are ' + f.guest + '. Keep this tab open.' : 'Waiting for a FICS handle…', 64)
      centered('Rematch to swap sides. Best of five.', 87)
      buttons(
        bottom,
        f.guest
          ? [
              ['Cancel', 'dismiss'],
              ['Get link', 'invite-link'],
            ]
          : [['Cancel', 'dismiss']]
      )
    } else if (which === 'player') {
      centered('Your side', 39)
      buttons(61, sides, this.side)
      centered('Playing strength', 99)
      buttons(121, levels, levels[this.strength - 1][1])
      buttons(
        bottom,
        [
          ['Cancel', 'dismiss'],
          ['Start Game', 'start-cpu'],
        ],
        'start-cpu'
      )
    } else if (which === 'opponent') {
      buttons(40, opponents.slice(0, 2))
      buttons(bottom, [['Cancel', 'dismiss'], opponents[2]])
    } else if (which === 'prefs') {
      const gap = Math.min(Math.max(36, stride), Math.floor((bh - 38) / 7))
      const step = Math.min(Math.max(33, stride), Math.floor((bh - 38 - 2 * gap) / 5))
      this.preferences(g, desk).forEach(([text, key, on], i) => {
        const left = x + 18 + (i % 2) * Math.floor((bw - 18) / 2),
          top = y + 40 + Math.max(0, (step - 33) >> 1) + Math.floor(i / 2) * step
        const down = control(left - 5, top - 8, Math.floor((bw - 26) / 2), Math.min(step, 30), key)
        checkbox(s, left, top, text, down ? !on : on)
      })
      buttons(bottom - gap, [
        ['Voice settings…', 'audio-settings'],
        ['Quiet mode', 'quiet'],
      ])
      const actions: Action[] = [['Done', 'dismiss']]
      if (!isLive(g)) actions.unshift(['Replay intro', 'intro'])
      buttons(bottom, actions, 'dismiss')
    } else if (which === 'result') {
      centered(g.result()?.detail ?? '', 39)
      centered(this.resultLine(g), 62)
      const [review, files, next] = this.resultActions(g, desk?.canAsk)
      buttons(93, review)
      buttons(128, files)
      buttons(bottom, next, 'again')
    } else if (which === 'reset' || which === 'resign' || which === 'leave' || which === 'new') {
      if (which === 'reset') resetLines(!!t.native).forEach((line, i) => centered(line, 36 + i * 23))
      else centered(which === 'new' ? 'Replace this position?' : 'This ends your current game.', 40)
      buttons(bottom, [['Cancel', 'escape'], confirmation[which]], which === 'new' ? 'confirm' : 'escape')
    } else if (which === 'record') {
      const game = source ?? g,
        offset = game.history[0]?.pos.turn === 'black' ? 1 : 0,
        total = game.history.length + offset
      const row = Math.max(19, stride)
      this.pageSize = Math.max(1, Math.min(8, Math.floor((bh - 84) / row)))
      // A Black-to-move PGN can occupy one more row than half the ply count.
      const last = Math.max(0, Math.ceil(total / 2) - this.pageSize)
      this.recordOffset = Math.min(this.recordOffset, last)
      const start = last - this.recordOffset
      if (!total) centered('No moves yet.', 65)
      for (let n = start; n < start + this.pageSize; n++) {
        const top = y + 34 + ((row - 19) >> 1) + (n - start) * row
        const a = game.history[Math.max(0, n * 2 - offset)]
        if (!a) break
        mono(s, x + 22, top, a.pos.fullmoves + '.')
        for (let col = 0; col < 2; col++) {
          const i = n * 2 + col - offset,
            line = game.history[i]
          if (!line) continue
          const left = x + 66 + col * 109
          const down = control(left - 5, top - 4, 90, 18, 'ply:' + (i + 1))
          const active = down || i + 1 === (f?.phase === 'watching' ? f.watchIndex : g.history.length)
          if (active) s.rect(left - 5, top - 4, 90, 18)
          mono(s, left, top, line.san, active ? P : K)
        }
      }
      buttons(bottom, [
        ['Earlier', 'earlier'],
        ['Later', 'later'],
        f?.paused ? ['Live', 'jump-live'] : ['Close', 'dismiss'],
      ])
    } else if (which === 'library') {
      const e = t.entries[t.selected]
      this.libraryLines().forEach((line, i) => centered(line, e ? 41 + i * 24 : 60))
      if (e) {
        buttons(115, [
          ['Newer', 'newer'],
          [e.star ? 'Unstar' : 'Star', 'star'],
          ['Older', 'older'],
        ])
        buttons(115 + Math.min(56, Math.max(34, stride)), [
          ['Review', 'open-record'],
          ['Replay', 'replay-saved'],
          ['PGN', 'export-saved'],
        ])
      }
      buttons(bottom, [
        ['Open PGN…', 'import'],
        ['Close', 'dismiss'],
      ])
    } else if (which === 'info') {
      const { mode, status, moves } = gameInfo(g)
      if (f?.matchType) {
        matchDetails(f)
        centered(f.phase === 'watching' ? f.watchStatus : status, 120)
        centered(moves, 145)
        ok(['Players…', 'players'], f.phase === 'watching' ? ['Moves…', 'h'] : ['Account…', 'account'])
      } else {
        centered(mode, 38)
        centered(t.notice || status, 65)
        centered(moves, 88)
        ok()
      }
    } else if (which === 'honours') {
      centered('From the Game Library', 38)
      courtTitles(t.entries, t.groom).forEach((name, i) => centered(name, 65 + i * 21))
      ok()
    } else {
      centered('A bit medieval.', 38)
      centered(t.groom && p.commentary ? 'Court appointment · Groom of the Stool' : '64 squares. No grey areas.', 62)
      centered('Click two squares, drag or use arrows.', 94)
      centered('Return selects. Escape cancels.', 112)
      centered('G  Live Blitz    /  The Vizier    V  View', 132)
      centered('F  Flip    H  Moves    U  Undo    N  New', 152)
      const actions: Action[] = [[bw < 332 ? 'Settings…' : 'Preferences…', 'prefs']]
      if (p.commentary) actions.push(['Court…', 'honours'])
      ok(...actions)
    }
  }
  scrollRecord(earlier: boolean) {
    this.recordOffset = Math.max(0, this.recordOffset + (earlier ? this.pageSize : -this.pageSize))
  }
}
