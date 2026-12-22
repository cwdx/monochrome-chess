import type { FicsGame } from './fics-game.ts'
import type { OpenGames } from './open-games.ts'

type Item = [string, string]
export type FicsSheet = 'players' | 'stored'
type Page = { lines: string[]; actions: Item[][] }
const step = (i: number, length: number, change: number) => (length ? (i + change + length) % length : 0)
const navigation: Item[] = [
  ['Previous', 'player-prev'],
  ['Next', 'player-next'],
]

// Both the graphical client and character terminals use these pages and
// commands. Changing the list while it is open cannot retarget a click.
export class FicsPanels {
  private players: string[] = []
  private selection = 0
  private pastPage = 0

  open(game: FicsGame, sheet: FicsSheet, listings?: OpenGames) {
    this.selection = this.pastPage = 0
    if (sheet === 'stored') return game.loadStored()
    const selected = listings?.selection
    const names = selected ? ('name' in selected ? [selected.name] : [selected.white, selected.black]) : []
    const board = game.side === 'white' ? [game.black, game.white] : [game.white, game.black]
    this.players = [
      ...new Set(
        [
          ...names,
          ...board,
          ...game.opponents.map((p) => p.opponent),
          game.guest,
          ...(game.offers ?? []).map((r) => r.name),
          ...(game.games ?? []).flatMap((r) => [r.white, r.black]),
        ].filter((n): n is string => !!n)
      ),
    ]
    if (this.players.length) game.showPlayer(this.players[0])
    return true
  }

  command(game: FicsGame, sheet: FicsSheet, key: string) {
    const stored = sheet === 'stored'
    if (key === 'player-next' || key === 'player-prev' || key === 'right' || key === 'left') {
      const change = key === 'player-next' || key === 'right' ? 1 : -1
      this.selection = step(this.selection, stored ? game.stored.length : this.players.length, change)
      if (!stored && this.players.length) game.showPlayer(this.players[this.selection])
      this.pastPage = 0
    } else if (stored) {
      if (key === 'stored-refresh') this.open(game, sheet)
      const current = game.stored[this.selection]
      if (current && key === 'continue-' + current.opponent && game.resumeStored(current)) return 'lobby'
    } else if (game.player) {
      if (key === 'favourite' && game.guest !== game.player) game.rivals.toggle(game.account, game.player)
      if (key === 'past-more') this.pastPage = step(this.pastPage, Math.ceil(game.past.length / 4), 1)
    }
  }

  page(game: FicsGame, sheet: FicsSheet): Page {
    const lines: string[] = []
    const actions: Item[][] = []
    const footer: Item[] = [['Close', 'dismiss']]
    if (sheet === 'stored') {
      const item = game.stored[this.selection]
      if (!item) lines.push('No stored games listed yet.', 'Only FICS can restore a game.')
      else {
        lines.push(
          item.opponent + '   ·   ' + (this.selection + 1) + ' of ' + game.stored.length,
          'You play ' + item.side + '   ·   ' + item.control + (item.rated ? ' rated' : ' unrated'),
          item.online ? 'Request to resume with this player.' : 'Your opponent is offline.'
        )
        if (item.online) footer.push(['Resume', 'continue-' + item.opponent])
      }
      if (game.stored.length > 1) actions.push(navigation)
      footer.unshift(['Refresh', 'stored-refresh'])
    } else if (game.player && this.players.length) {
      const name = game.player
      const r = game.rivals.get(game.account, name)
      const favourite = game.favourite(name)
      lines.push((favourite ? '* ' : '') + name + '   ·   ' + (this.selection + 1) + ' of ' + this.players.length)
      if (r?.games)
        lines.push('You ' + r.won + 'W ' + r.lost + 'L ' + r.drew + 'D   ·   Series ' + r.you + '-' + r.them)
      else lines.push(name === game.guest ? 'My FICS history' : 'No games together on this device.')
      if (!game.past.length) lines.push('No public results received.')
      for (const row of game.past.slice(4 * this.pastPage, 4 * (this.pastPage + 1)))
        lines.push(
          [row.outcome, row.opponent, row.rating, row.control + (row.rated ? ' rated' : ' unrated')].join('  ')
        )
      if (this.players.length > 1) actions.push(navigation)
      if (game.past.length > 4) footer.push(['More results', 'past-more'])
      if (name !== game.guest) footer.push([favourite ? 'Unstar' : 'Favourite', 'favourite'])
    } else lines.push('Connect to FICS to see players.')
    actions.push(footer)
    return { lines, actions }
  }
}
