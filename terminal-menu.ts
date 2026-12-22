import { truncate, wrap } from 'tui'
import { isLive } from './companion/commands.ts'
import type { Desk } from './companion/desk.ts'
import { blitzControls, FicsGame } from './fics-game.ts'
import { promotions, type Game } from './game.ts'
import { menus, type MenuBar } from './menu.ts'
import { canChangeAccount } from './table.ts'
import { courtTitles, verdict } from './vizier.ts'

type Choice = { key: string; label: string }
const levels = ['Page', 'Squire', 'Knight']
const plain = (s: string) =>
  s
    .replaceAll('…', '...')
    .replaceAll('·', '-')
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, '')
const marked = (label: string, on: boolean) => (on ? '[x] ' : '[ ] ') + label
const join = (...parts: unknown[]) => parts.filter(Boolean).join('  ')

// Commands are interpreted by the shared controller. The text view only owns
// navigation, plus the hit map for the currently displayed terminal cells.
export class TerminalMenu {
  private menu: MenuBar
  private game: Game
  private desk?: Desk
  private page?: string
  private selected = ''
  private hits = new Map<number, (column?: number) => string>()

  constructor(menu: MenuBar, game: Game, desk?: Desk) {
    this.menu = menu
    this.game = game
    this.desk = desk
  }

  private headings() {
    const { game, menu, desk } = this
    return menus(game, Infinity, menu.table, !!desk?.study, desk?.study?.record).built
  }

  private panel() {
    const { menu: m, game: g, desk } = this
    const f = g instanceof FicsGame ? g : undefined
    const t = m.table,
      p = t.prefs,
      s = m.sheet
    const source = desk?.study?.record ?? g
    const info: string[] = [],
      items: Choice[] = []
    const add = (key: string, label: string) => {
      items.push({ key, label })
    }
    const check = (key: string, label: string, on: boolean) => add(key, marked(label, on))
    let title = '',
      initial = '',
      headings: string[] = []
    if (!s) {
      const built = this.headings()
      headings = built.map(({ title }) => title || '*')
      const current = built[m.open]
      title = current.title || 'ChessDuel 64'
      for (const [label, key, checked, disabled] of current.items)
        if (!disabled) add(key, (checked ? '* ' : '') + label + (key.length === 1 ? '  ' + key.toUpperCase() : ''))
      if (!m.open) add('q', 'Quit  Q')
    } else if (s === 'prefs') {
      title = 'Preferences'
      check('intro-pref', 'Opening title', p.intro)
      check('music', 'Music', p.music)
      check('sound', 'Sound effects', desk?.state.sounds ?? true)
      check('ticks', 'Clock ticks', p.ticks)
      check('motion', 'Motion', p.motion)
      check('b', '3D battles', g.battle)
      check('commentary', 'Commentary', p.commentary)
      check('speech', 'Spoken replies', desk?.state.speech ?? false)
      check('markers', 'Last move', p.markers)
      check('info-pref', 'Game info', p.info)
      add('quiet', 'Quiet mode')
      if (!isLive(g)) add('intro', 'Replay intro')
      add('dismiss', 'Done')
    } else if (s === 'player') {
      title = 'Play The Vizier'
      for (const side of ['White', 'Black', 'Random'])
        check(side.toLowerCase(), 'Your side: ' + side, m.side === side.toLowerCase())
      levels.forEach((level, i) => check('psk'[i], 'Strength: ' + level, m.strength === i + 1))
      add('start-cpu', 'Start game')
    } else if (s === 'opponent') {
      title = 'Choose an opponent'
      add('player', 'The Vizier')
      add('two', 'Two players')
      add('g', 'Live Blitz')
    } else if (s === 'promote') {
      title = 'Promote pawn to'
      promotions.forEach((role, i) => add('qrbn'[i], 'QRBN'[i] + '  ' + role))
    } else if (s === 'new' || s === 'leave' || s === 'resign') {
      title = s === 'new' ? 'Replace this position?' : s === 'leave' ? 'Leave and resign?' : 'Resign this game?'
      add('escape', 'Cancel')
      add(s === 'new' ? 'confirm' : s, s === 'new' ? 'New game' : s === 'leave' ? 'Leave' : 'Resign')
    } else if ((s === 'players' || s === 'stored') && f) {
      const { lines, actions } = m.directory.page(f, s)
      title = s === 'players' ? 'Players' : 'Stored games'
      info.push(...lines)
      for (const row of actions) for (const [label, key] of row) add(key, label)
      initial = 'dismiss'
    } else if (s === 'account' && f) {
      title = 'FICS Account'
      const change = canChangeAccount(f)
      if (f.registered) {
        info.push('Signed in as ' + f.guest, 'Class      Rating    Won   Lost   Drew')
        for (const name of ['Lightning', 'Blitz', 'Standard']) {
          const r = f.myRatings.find((row) => row.category === name)
          info.push(
            name.padEnd(10) +
              [r?.rating, r?.wins, r?.losses, r?.draws].map((v) => String(v ?? '-').padStart(7)).join('')
          )
        }
        info.push(change ? 'Leaving Live Blitz signs you out.' : 'Finish or stop before signing out.')
        add('g', 'Back to lobby')
        if (change) {
          add('players', 'Players')
          add('stored', 'Stored games')
          add('logout', 'Sign out')
        }
      } else {
        const pending = f.needsLogin && f.phase === 'connecting'
        info.push(
          f.authError || (pending ? 'Signing in...' : f.guest ? 'Playing as ' + f.guest : 'Free Internet Chess Server')
        )
        if (change) {
          info.push('Register at FICS. Activate by email.', 'https://www.freechess.org/Register/index.html')
          add('login', 'Sign in')
          add('register', 'Registration link')
        } else if (!pending) info.push('Stop the game or search to sign in.')
        if (!f.needsLogin) add('g', 'Back to lobby')
        else if (change) add('logout', 'Continue as guest')
        else add('dismiss', 'Close')
      }
      if (t.notice && !info.includes(t.notice)) info.push(t.notice)
    } else if (s === 'lobby' && f && f.phase !== 'playing' && f.phase !== 'watching') {
      title = 'Live Blitz'
      info.push(join(f.message, f.myRating))
      if (f.seeking) {
        info.push((f.rated ? 'Rated' : 'Unrated') + ' ' + f.control)
        add('o', 'Cancel search')
        add('dismiss', 'Hide')
      } else {
        for (const c of blitzControls) {
          const count = f.openOffers(c)
          check(c, c + (count === undefined ? '' : '   ' + count + ' open'), c === f.control)
        }
        if (f.registered) check('rated', 'Rated game', f.rated)
        add('o', 'Find opponent (' + (f.rated ? 'rated' : 'unrated') + ')  O')
        add('offers', 'Open games')
        add('watch', 'Watch a game  W')
        add('account', f.registered ? 'FICS account  A' : 'Sign in / Register  A')
        add('invite', 'Invite a friend')
        add('players', 'Players')
        if (f.registered) add('stored', 'Stored games')
        add('local', 'Over the board')
        initial = f.control
      }
    } else if (s === 'info' || s === 'lobby') {
      title = s === 'lobby' ? 'Live Blitz' : 'Game information'
      if (f?.matchType) {
        const clocks = f.clocks()
        info.push(
          join(
            '#' + f.id,
            f.matchControl,
            f.matchType,
            f.matchRated === undefined ? '' : f.matchRated ? 'Rated' : 'Unrated'
          )
        )
        info.push(
          join('White', f.white, f.whiteRating, clocks?.white),
          join('Black', f.black, f.blackRating, clocks?.black)
        )
      } else info.push(f?.message ?? (g.mode === 'CPU' ? 'The Vizier - ' + levels[g.depth - 1] : 'Two players'))
      info.push(g.result()?.title ?? (g.pos.turn === 'white' ? 'White' : 'Black') + ' to move')
      if (g.history.length)
        info.push(
          g.history
            .slice(-5)
            .map((move) => move.san)
            .join('  ')
        )
      add('dismiss', s === 'lobby' ? 'Resume' : 'Close')
      if (f?.phase === 'watching') {
        info.push(f.watchStatus)
        if (s === 'lobby') add('stop-watch', 'Stop watching  W')
        add('rewind', 'Rewind')
        add('forward', 'Next move')
        add('jump-live', 'Jump to Live')
      }
      if (f) add('players', 'Players')
      if (s === 'lobby' && f?.phase === 'playing') {
        add('draw', f.drawOffered ? 'Accept draw' : 'Offer draw')
        add('r', 'Resign...')
      }
      if (f) add('account', 'FICS account  A')
    } else if (s === 'incoming' && f) {
      title = t.invitation ? 'Send a challenge?' : 'Accept challenge?'
      info.push(
        join(
          t.invitation?.name ?? f.challenger,
          t.invitation?.control ?? f.challengeControl,
          !t.invitation && f.challengeRated ? 'Rated' : 'Unrated'
        )
      )
      add('decline', 'Cancel')
      add('accept', t.invitation ? 'Challenge' : 'Accept')
    } else if (s === 'invite' && f) {
      title = 'Invite a friend'
      info.push(
        'Play ' + f.control + ' unrated.',
        f.guest ? 'You are ' + f.guest + '. Stay connected.' : 'Waiting for a FICS handle...'
      )
      if (f.guest) add('invite-link', 'Get link')
      add('dismiss', 'Cancel')
    } else if (s === 'library') {
      title = 'Game library'
      const e = t.entries[t.selected]
      if (e) {
        info.push(
          join(e.date, t.selected + 1 + ' of ' + t.entries.length),
          join(e.white, e.whiteElo, e.score, e.black, e.blackElo)
        )
        info.push(e.note ? 'Move ' + Math.ceil((e.ply ?? 1) / 2) + '  ' + e.note : e.board.moves.length + ' half-moves')
        add('open-record', 'Review')
        add('replay-saved', 'Replay')
        add('export-saved', 'Export PGN')
        add('star', e.star ? 'Unstar' : 'Star')
        if (t.selected > 0) add('newer', 'Newer')
        if (t.selected + 1 < t.entries.length) add('older', 'Older')
      } else info.push('Your finished games will appear here.')
      add('import', 'Open PGN')
      if (t.notice && !info.includes(t.notice)) info.push(t.notice)
    } else if (s === 'record') {
      title = 'Move record'
      if (!source.history.length) info.push('No moves yet.')
      source.history.forEach(({ pos, san }, i) => {
        add('ply:' + (i + 1), pos.fullmoves + (pos.turn === 'white' ? '.   ' : '... ') + san)
      })
      initial = 'ply:' + (f?.watchIndex ?? desk?.board.history.length ?? g.history.length)
      if (f?.phase === 'watching') {
        info.push(f.watchStatus)
        add('jump-live', 'Jump to Live')
      } else if (isLive(g)) info.push('Review is available after the game.')
    } else if (s === 'result') {
      title = g.result()?.title ?? 'Game over'
      info.push(g.result()?.detail ?? '')
      if (f?.interrupted) info.push(f.needsLogin ? 'Sign in to check Stored Games.' : 'Last position saved for review.')
      else if (f) info.push(t.score || 'FICS  ' + f.matchControl)
      else if (p.commentary) info.push(verdict(g))
      add('review', f?.interrupted ? 'Review locally' : 'Review')
      if (desk?.canAsk && !f?.interrupted) add('debrief', 'Ask The Vizier')
      if (g.history.length) add('replay', 'Replay finish')
      if (!f?.interrupted && g.pos.isCheckmate()) add('share', 'Share finish')
      add('export', 'Export PGN')
      if (!f?.interrupted) add('library', 'Game library')
      else add('local', 'Over the board')
      if (f?.side && !f.interrupted) {
        if (f.rematchLabel) add('rematch', f.rematchLabel)
        add('g', 'Lobby')
        add('again', (f.rated ? 'Rated ' : 'Another ') + f.control)
      } else add('again', !f ? 'New game' : f.needsLogin ? 'FICS account' : 'Back to lobby')
    } else if (s === 'honours') {
      title = 'Court Appointments'
      info.push('From the Game Library', ...courtTitles(t.entries, t.groom))
      add('dismiss', 'Close')
    } else {
      title = 'ChessDuel 64   A bit medieval.'
      if (t.groom && p.commentary) info.push('Court appointment: Groom of the Stool')
      info.push(
        'Arrows move. Enter picks a square.',
        'Tab  Menus      /  The Vizier',
        'G    Live Blitz A  FICS account',
        'W    Watch or stop watching',
        'F    Flip       H  Moves',
        'U    Undo       N  New game',
        'Esc  Cancel     Q  Quit'
      )
      add('prefs', 'Preferences')
      if (p.commentary) add('honours', 'Court appointments')
      add('dismiss', 'Close')
    }
    const page = s === 'lobby' && f?.seeking ? 'seeking' : (s ?? title)
    if (page !== this.page) this.selected = initial
    this.page = page
    const index = Math.max(
      0,
      items.findIndex((item) => item.key === this.selected)
    )
    this.selected = items[index]?.key ?? ''
    return { title, headings, info, items, index }
  }

  private open(index: number) {
    this.page = undefined
    this.menu.open = index
    return ''
  }

  private choose(key: string) {
    if (!this.menu.sheet) this.menu.close()
    if (this.menu.sheet === 'record' && this.game instanceof FicsGame && this.game.phase === 'playing') return 'dismiss'
    this.selected = key
    return key
  }

  // undefined falls through to the board. An empty command consumed the key.
  key(key: string): string | undefined {
    const m = this.menu,
      s = m.sheet
    if (!s && m.open < 0) {
      if (key === 'tab') return this.open(this.headings().findIndex((item) => item.title === 'Game'))
      if (key === 'w') return this.game instanceof FicsGame && this.game.phase === 'watching' ? 'stop-watch' : 'watch'
      return
    }
    if (key === 'escape') {
      this.page = undefined
      return s ? 'escape' : 'dismiss'
    }
    if (s === 'offers' || s === 'watch') {
      if (key === 'r') return 'refresh'
      if (key === 'p') return 'players'
      if (key === 'g') return 'lobby'
      return key === 'tab' ? 'down' : key
    }
    const { headings, items, index } = this.panel()
    if (headings.length && ['tab', 'left', 'right'].includes(key)) {
      const step = key === 'left' ? -1 : 1
      return this.open((m.open + step + headings.length) % headings.length)
    }
    if ((s === 'library' || s === 'lobby') && (key === 'left' || key === 'right')) {
      if (s === 'lobby') this.page = undefined
      return key
    }
    if (s === 'lobby' && key === 'w')
      return items.find((item) => item.key === 'watch' || item.key === 'stop-watch')?.key ?? ''
    if (key === 'a' && items.some((item) => item.key === 'account')) return 'account'
    if (key === 'enter' || key === 'space') return this.choose(this.selected || 'dismiss')
    if (items.some((item) => item.key === key)) return this.choose(key)
    const step =
      key === 'pageup'
        ? -8
        : key === 'pagedown'
          ? 8
          : key === 'up' || key === 'left'
            ? -1
            : ['tab', 'down', 'right'].includes(key)
              ? 1
              : 0
    if (step && items.length) {
      const next =
        Math.abs(step) === 1
          ? (index + items.length + step) % items.length
          : Math.max(0, Math.min(items.length - 1, index + step))
      this.selected = items[next].key
    }
    return ''
  }

  click(row: number, column?: number): string | undefined {
    if (!this.menu.sheet && this.menu.open < 0) return
    return this.hits.get(row)?.(column) ?? ''
  }

  private listings(f: FicsGame, watch: boolean, width: number, height: number) {
    const list = this.menu.offers
    const { rows, selected, expired } = list.list(f, watch)
    const busy = f.seeking || f.watchingPending
    const game = watch ? 'Watch a game' : 'Open games'
    const title = join(game, watch ? '' : f.rated ? 'Rated' : 'Unrated', f.guest)
    const action = watch ? 'watch' : selected && 'name' in selected && selected.manual ? 'request' : 'play'
    const hint = busy
      ? 'Enter cancel request'
      : (selected ? 'Enter ' + action : 'Arrows select') + '  R refresh  G lobby'
    const index = selected ? (rows?.indexOf(selected) ?? -1) : -1
    const lines = [title]
    if (!busy && height > 7) {
      const extra = watch
        ? f.rivals.lastWatch
          ? 'L #' + f.rivals.lastWatch.id
          : ''
        : list.graph
          ? 'V list'
          : 'V graph'
      lines.push(join('F ' + list.filter, 'P players', extra))
      if (list.graph && rows?.length && height > 12) lines.push(...list.chart(rows))
    }
    if (expired) lines.push(watch ? 'That game ended.' : 'That game was taken.')
    else if (busy || f.message !== f.connectedMessage) lines.push(f.message)
    else if (!rows) lines.push(watch ? 'Loading games...' : 'Loading offers...')
    else if (!rows.length && list.filter !== 'All') lines.push('No games match this filter.')
    else if (!rows.length) lines.push(watch ? 'No public games right now.' : 'No offers yet. Press G to post one.')
    if (rows?.length) {
      // Size each entry for the longest handle and rating. On a narrow
      // terminal, keep White and Black on separate lines under the clock.
      const stride = watch ? (width < 100 ? 3 : 1) : width < 54 ? 2 : 1
      const count = Math.max(1, Math.floor((height - lines.length - 2) / stride))
      const start = Math.floor(Math.max(0, index) / count) * count
      lines.push(start + 1 + '-' + Math.min(start + count, rows.length) + ' of ' + rows.length)
      for (const row of rows.slice(start, start + count)) {
        const id = join('#' + row.id, row.control)
        let parts: string[]
        if ('name' in row) {
          parts = [join(id, row.manual ? 'Request' : 'Instant'), join(row.name, row.rating)]
        } else {
          parts = [
            join(id, row.category, row.rated === undefined ? '' : row.rated ? 'Rated' : 'Unrated'),
            join('W', row.white, row.whiteRating),
            join('B', row.black, row.blackRating),
          ]
        }
        const details = stride === 1 ? [parts.join(' ')] : parts
        details.forEach((part, i) => {
          if (!busy)
            this.hits.set(lines.length, () => {
              if (row === selected) return list.list(f, watch).selected === row ? 'accept' : ''
              list.select(row)
              return ''
            })
          lines.push((selected === row && i === 0 ? '> ' : '  ') + part)
        })
      }
    }
    this.hits.set(lines.length, (x = -1) => {
      if (x < 0 || x >= hint.length) return ''
      if (busy) return 'cancel'
      if (x >= hint.indexOf('G lobby')) return 'lobby'
      if (x >= hint.indexOf('R refresh')) return 'refresh'
      return selected && selected === list.list(f, watch).selected ? 'accept' : ''
    })
    lines.push(hint)
    return lines
  }

  lines(columns: number, rows: number): string[] | undefined {
    const m = this.menu
    this.hits.clear()
    if (!m.sheet && m.open < 0) {
      this.page = undefined
      return
    }
    const width = Math.max(1, columns),
      height = Math.max(1, rows)
    const fit = (lines: string[]) => lines.slice(0, height).map((line) => truncate(plain(line), width, ''))
    if (this.game instanceof FicsGame && (m.sheet === 'watch' || m.sheet === 'offers'))
      return fit(this.listings(this.game, m.sheet === 'watch', width, height))

    const { title, headings, items, info, index } = this.panel()
    let header = title
    if (headings.length) {
      const tabs = headings.map((name, i) => {
        if (width < 46 && name === 'Network') name = 'Net'
        return i === m.open ? '[' + name + ']' : name
      })
      if (tabs.join(' ').length <= width) {
        header = tabs.join(' ')
        this.hits.set(0, (x = -1) => {
          let start = 0
          for (const [i, name] of tabs.entries()) {
            if (x >= start && x < start + name.length) return this.open(i)
            start += name.length + 1
          }
          return ''
        })
      }
    }
    const body = info.filter(Boolean).flatMap((line) => wrap(plain(line), width))
    const lines = [header, ...body.slice(0, Math.max(0, height - 3))]
    const count = Math.max(1, height - lines.length - 1)
    const start = Math.max(0, Math.min(index - Math.floor(count / 2), items.length - count))
    for (const [offset, item] of items.slice(start, start + count).entries()) {
      this.hits.set(lines.length, () => this.choose(item.key))
      lines.push((index === start + offset ? '> ' : '  ') + item.label)
    }
    const progress = items.length > count ? index + 1 + '/' + items.length + '  ' : ''
    const footer = progress + (headings.length ? 'Tab menu  ' : '') + 'Up/Down  Enter  Esc close'
    this.hits.set(lines.length, (x = -1) =>
      x >= footer.indexOf('Esc') && x < footer.length ? (this.key('escape') ?? '') : ''
    )
    lines.push(footer)
    return fit(lines)
  }
}
