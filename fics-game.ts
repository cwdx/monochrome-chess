import { attacks, pawnAttacks } from 'chessops/attacks'
import { castlingSide, Chess, equalsIgnoreMoves } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import type { Color, NormalMove, Square } from 'chessops/types'
import { makeUci, parseUci, squareRank } from 'chessops/util'
import {
  halfMoves,
  parseHistory,
  parseStored,
  Rivals,
  ScoreRequest,
  type PastGame,
  type StoredGame,
} from './fics-history.ts'
import { formatClock, Game, promotes, promotions } from './game.ts'
import {
  category,
  handle,
  parseMatchInfo,
  parseRating,
  parseWatchGame,
  rating,
  type MatchInfo,
  type Rating,
  type WatchGame,
} from './fics-profile.ts'
export type { WatchGame } from './fics-profile.ts'

export function isFicsHandle(name: string) {
  return /^(?:Guest[a-zA-Z0-9]{4}|[a-zA-Z]{3,17})$/i.test(name) && !/^guest$/i.test(name)
}
export type Offer = {
  id: number
  name: string
  control: BlitzControl
  manual: boolean
  rating?: string
  rated?: boolean
}
type Invite = { id: number; name: string; control: BlitzControl; rated: boolean; color?: string }

// A reply can span packets and overlap other requests. Ignore rows until
// the matching player's header and stop at the table boundary.
function table(player: string, header: RegExp, limit: number, read: (line: string) => boolean) {
  let left = 0
  return (line: string) => {
    const match = header.exec(line)
    if (match) left = match[1].toLowerCase() === player.toLowerCase() ? limit : 0
    else if (left) return read(line) || --left === 0
  }
}

export function parseStyle12(line: string) {
  const f = line.trim().split(/\s+/)
  if (f[0] !== '<12>' || f.length < 31 || !f.slice(1, 9).every((rank) => /^[prnbqkPRNBQK-]{8}$/.test(rank))) return
  const [side, ep, ...castling] = f.slice(9, 15)
  if (!/^[WB]$/.test(side) || !/^(-1|[0-7])$/.test(ep) || !castling.every((n) => /^[01]$/.test(n))) return
  if (!/^-?\d+$/.test(f[19]) || ![16, 20, 21, 24, 25, 26].every((i) => /^\d+$/.test(f[i]))) return
  if (!f.slice(17, 19).every((name) => handle.test(name))) return
  const board = f
    .slice(1, 9)
    .map((rank) => rank.replace(/-+/g, (s) => String(s.length)))
    .join('/')
  const rights =
    'KQkq'
      .split('')
      .filter((_, i) => castling[i] === '1')
      .join('') || '-'
  const target = ep === '-1' ? '-' : 'abcdefgh'[+ep] + (side === 'W' ? '6' : '3')
  const setup = parseFen(`${board} ${side.toLowerCase()} ${rights} ${target} ${f[15]} ${f[26]}`)
  if (setup.isErr) return
  const position = Chess.fromSetup(setup.value)
  if (position.isErr) return
  // The FICS example sends base minutes, while other servers follow
  // the published seconds convention. Game headers disambiguate long games.
  const base = +f[20]
  return {
    pos: position.value,
    id: +f[16],
    white: f[17],
    black: f[18],
    relation: +f[19],
    control: (base % 60 === 0 ? base / 60 : base) + '+' + f[21],
    whiteTime: +f[24],
    blackTime: +f[25],
    san: f[29],
    verbose: f[27],
    ticking: f[31] === '1' || (f[31] === undefined && +f[26] > 1),
  }
}

export const blitzControls = ['2+1', '3+0', '3+2', '5+0'] as const
export type BlitzControl = (typeof blitzControls)[number]
export function isBlitzControl(value: string): value is BlitzControl {
  return blitzControls.some((control) => control === value)
}

type Snapshot = NonNullable<ReturnType<typeof parseStyle12>>
function matches(info: MatchInfo, s: Snapshot) {
  return (
    (info.id === undefined || info.id === s.id) &&
    (info.white === undefined || (info.white === s.white && info.black === s.black))
  )
}

export class FicsGame extends Game {
  override mode = 'FICS' as const
  phase: 'connecting' | 'idle' | 'seeking' | 'playing' | 'watching' | 'ended' | 'offline' = 'connecting'
  message = 'Connecting to FICS…'
  control: BlitzControl = '3+2'
  guest?: string
  registered = false
  needsLogin = false
  authError?: string
  rated = false
  myRatings: Rating[] = []
  private profileReply?: ReturnType<typeof table>
  private nextMatch?: MatchInfo
  private match?: MatchInfo
  get myRating() {
    return this.myRatings.find((r) => r.category === category(this.control))?.rating
  }
  get whiteRating() {
    return this.match?.whiteRating
  }
  get blackRating() {
    return this.match?.blackRating
  }
  get matchControl() {
    return this.match?.control ?? this.control
  }
  get matchRated() {
    return this.match?.rated
  }
  get rematchLabel() {
    if (!this.side || this.interrupted || !isBlitzControl(this.matchControl)) return
    return this.matchRated && this.registered ? 'Rated rematch' : 'Unrated rematch'
  }
  get matchType() {
    return this.match?.category
  }
  id?: number
  side?: Color
  rivals = new Rivals()
  get account() {
    return this.registered && this.guest ? this.guest : 'Guest'
  }

  get opponents() {
    return this.rivals.list(this.account)
  }

  favourite(name: string) {
    return !!this.rivals.get(this.account, name)?.star
  }

  // Ask for history only on explicit request. Parse public orthodox
  // results for the selected player, ignoring private games and chat.
  player?: string
  past: PastGame[] = []
  stored: StoredGame[] = []
  private historyReply?: ReturnType<typeof table>
  private storedReply?: ReturnType<typeof table>

  showPlayer(name: string) {
    if (!handle.test(name)) return
    this.player = name
    this.past = []
    if (this.phase === 'offline' || this.phase === 'connecting') return
    this.historyReply = table(name, /^History (?:for|of) (\w+)(?:\([A-Z*]+\))*:?$/i, 24, (line) => {
      const row = parseHistory(line)
      if (row) this.past.push(row)
      return this.past.length >= 10 || (!line && this.past.length > 0)
    })
    this.send('history ' + name)
  }

  loadStored() {
    if (!this.guest || !this.registered || !this.available) return false
    this.stored = []
    this.storedReply = table(this.guest, /^Stored games of (\w+):$/i, 100, (line) => {
      const row = parseStored(line)
      if (row && !this.stored.some((r) => r.opponent === row.opponent)) this.stored.push(row)
      return !line && this.stored.length > 0
    })
    this.send('refresh')
    this.send('stored')
    return true
  }

  resumeStored(game: StoredGame) {
    if (!this.registered || !this.stored.includes(game) || !game.online || !handle.test(game.opponent)) return false
    // Bare "resume" would challenge every online opponent.
    return this.find(
      isBlitzControl(game.control) ? game.control : this.control,
      'invite',
      'Resuming with ' + game.opponent + '…',
      'resume ' + game.opponent,
      game.rated
    )
  }

  private scoreRequest?: ScoreRequest
  private pausedAt?: number
  get partial() {
    return halfMoves(this.pos) !== this.history.length
  }
  get watchIndex() {
    return this.pausedAt === undefined ? this.history.length : this.pausedAt - halfMoves(this.pos) + this.history.length
  }
  get paused() {
    return this.phase === 'watching' && this.pausedAt !== undefined
  }

  // Only the presentation rewinds. The game, clocks, score, FICS parser
  // and coaching lock always follow the authoritative position.
  get rewound(): FicsGame | undefined {
    if (!this.paused) return
    const at = this.watchIndex
    if (!this.history[at]) return
    const board: FicsGame = Object.create(this)
    board.history = this.history.slice(0, at)
    board.pos = this.history[at].pos
    return board
  }

  jump(index: number) {
    if (this.phase !== 'watching' || !Number.isInteger(index)) return
    const behind = Math.max(0, this.history.length - Math.max(0, index))
    this.pausedAt = behind ? halfMoves(this.pos) - behind : undefined
  }

  get watchStatus() {
    if (this.paused) {
      const n = halfMoves(this.snapshot!.pos) - this.pausedAt!
      return n + (n === 1 ? ' ply' : ' plies') + ' behind · Esc for Live'
    }
    return this.partial ? 'Live · partial record' : 'Live · full record'
  }

  private requestScore(s: Snapshot) {
    this.pausedAt = this.scoreRequest = undefined
    if (halfMoves(s.pos) > 0 && halfMoves(s.pos) <= 1024) {
      this.scoreRequest = new ScoreRequest(s.id, s.pos)
      this.send('moves ' + s.id)
    }
  }

  private ads = new Map<number, Offer>()
  private queued?: { control: BlitzControl; name?: string }
  private search?: 'post' | 'reply' | 'invite' | 'accept'
  private reply?: Offer
  private invite?: Invite
  private requestId?: number
  private drawId?: number
  private watchList?: WatchGame[]
  private watchRequested = false
  private observing?: WatchGame
  get seeking() {
    return !!this.queued || this.phase === 'seeking'
  }
  get watchingPending() {
    return !!this.observing && this.phase !== 'watching'
  }
  get challenger() {
    return this.invite?.name
  }
  get challengeControl() {
    return this.invite?.control
  }
  get challengeRated() {
    return this.invite?.rated
  }
  get drawOffered() {
    return this.drawId !== undefined
  }
  get white() {
    return this.snapshot?.white
  }
  get black() {
    return this.snapshot?.black
  }
  private hasSeekFeed = false
  private ending?: { title: string; detail: string }
  interrupted = false
  private snapshot?: ReturnType<typeof parseStyle12>
  private received = 0
  private pending = false
  get awaitingMove() {
    return this.pending
  }
  send = (_: string) => {}
  reconnect = () => {}

  override status() {
    if (this.paused) return 'Watching. ' + this.watchStatus
    return this.phase === 'playing'
      ? this.pending
        ? 'Confirming move…'
        : this.pos.turn !== this.side
          ? 'Opponent to move'
          : undefined
      : this.message
  }

  override result() {
    return this.interrupted
      ? { title: 'Game interrupted', detail: 'Last confirmed position' }
      : this.phase === 'ended'
        ? this.ending
        : undefined
  }

  override canSelect() {
    return this.phase === 'playing' && !this.pending
  }

  override canPick(square: Square) {
    return this.side !== undefined && this.pos.board[this.side].has(square)
  }

  private get waiting() {
    return this.side !== undefined && this.pos.turn !== this.side
  }

  override destinations(from: Square) {
    if (!this.canSelect()) return []
    if (!this.waiting) return super.destinations(from)
    const piece = this.pos.board.get(from)
    if (!piece || !this.side || piece.color !== this.side) return []
    const board = this.pos.board
    const own = board[this.side]
    if (piece.role === 'pawn') {
      const step = this.side === 'white' ? 8 : -8
      const squares = [...pawnAttacks(this.side, from).diff(own)]
      if (!own.has(from + step)) {
        squares.push(from + step)
        if (squareRank(from) === (step > 0 ? 1 : 6) && !own.has(from + 2 * step)) squares.push(from + 2 * step)
      }
      return squares
    }
    // An opposing blocker can move out of the way before this fires.
    const squares = [...attacks(piece, from, own).diff(own)]
    if (piece.role === 'king' && (from === 4 || from === 60)) {
      for (const delta of [-4, 3]) {
        const rook = from + delta
        if (this.pos.castles.castlingRights.has(rook)) squares.push(from + (delta < 0 ? -2 : 2), rook)
      }
    }
    return squares
  }

  override choose(to: Square) {
    if (!this.canSelect() || this.promotion || !this.side) return
    if (!this.waiting) return super.choose(to)

    this.cursor = to
    const from = this.selected
    if (from !== undefined && this.destinations(from).includes(to)) {
      if (promotes(this.pos, from, to)) this.promotion = { from, to }
      else this.queue({ from, to })
    } else if (this.pos.board[this.side].has(to)) {
      this.premove = undefined
      this.selected = from === to ? undefined : to
    } else {
      this.clearInput()
    }
  }

  override promote(role: (typeof promotions)[number]) {
    if (this.waiting && this.promotion) this.queue({ ...this.promotion, promotion: role })
    else super.promote(role)
  }

  private queue(move: NormalMove) {
    this.premove = move
    this.selected = this.promotion = undefined
  }

  private clearAccount() {
    this.profileReply = this.historyReply = this.storedReply = undefined
    this.stored = []
    this.past = []
    this.player = undefined
    this.registered = this.rated = false
    this.myRatings = []
    this.nextMatch = this.match = undefined
  }

  // Keep a single cancellable intention while the handshake is in flight.
  // Automatic reconnect always starts idle. Never replay an old challenge.
  connecting() {
    this.phase = 'connecting'
    this.clearAccount()
    this.needsLogin = false
    this.authError = undefined
    this.guest = undefined
    this.message = this.queued ? 'Connecting to find a game…' : 'Connecting to FICS…'
  }

  ready() {
    const queued = this.queued
    this.queued = undefined
    this.phase = 'idle'
    this.message = this.connectedMessage
    if (this.registered) this.send('iset defprompt 1')
    this.send('set style 12')
    if (!this.registered) this.send('set formula !computer')
    this.send('iset pendinfo 1')
    this.send('iset gameinfo 1')
    this.enableSeekFeed()
    this.refreshProfile()
    if (queued?.name) this.challenge(queued.name, queued.control)
    else if (queued) this.seek(queued.control)
    else if (this.watchRequested) this.listGames()
  }

  get connectedMessage() {
    return this.registered ? 'Signed in as ' + this.guest : 'Connected as a guest'
  }

  private refreshProfile() {
    if (!this.registered || !this.guest || !isFicsHandle(this.guest)) return
    this.myRatings = []
    // Never retain notes, addresses, login information or raw profile text.
    this.profileReply = table(
      this.guest,
      /^(?:Finger of|Statistics for) (\w+)(?:\([A-Za-z*]+\))*:?(?:\s|$)/,
      12,
      (line) => {
        const row = parseRating(line)
        if (row && !this.myRatings.some((r) => r.category === row.category)) this.myRatings.push(row)
        return this.myRatings.length === 3 || /^Timeseal\b/.test(line)
      }
    )
    this.send('finger ' + this.guest + ' /bls r')
  }

  enableSeekFeed() {
    this.resetSeekFeed()
    this.send('iset seekremove 1')
    this.send('iset seekinfo 1')
    this.send('set seek 1')
  }

  private resetSeekFeed() {
    this.hasSeekFeed = false
    this.ads.clear()
  }

  get offers() {
    if (!this.hasSeekFeed || !['idle', 'seeking', 'ended'].includes(this.phase)) return
    return [...this.ads.values()].filter((ad) => ad.rated === (this.registered && this.rated))
  }

  openOffers(control = this.control) {
    const offers = this.offers
    if (!offers) return
    return new Set(offers.filter((ad) => ad.control === control).map((ad) => ad.name)).size
  }

  private seekUpdate(line: string) {
    if (line === '<sc>') {
      this.ads.clear()
      this.hasSeekFeed = true
      return
    }
    const fields = line.split(/\s+/)
    if (fields[0] === '<sr>') {
      for (const id of fields.slice(1)) this.ads.delete(Number(id))
      return
    }
    if (fields[0] !== '<s>' || !/^\d+$/.test(fields[1])) return
    this.hasSeekFeed = true
    const id = Number(fields[1])
    this.ads.delete(id)
    const data = new Map(
      fields
        .slice(2)
        .filter((part) => part.includes('='))
        .map((part) => part.split('=', 2) as [string, string])
    )
    const name = data.get('w')
    const control = data.get('t') + '+' + data.get('i')
    const rated = data.get('r') === 'r'
    const titles = parseInt(data.get('ti') ?? '', 16)
    if (
      name &&
      handle.test(name) &&
      Number.isSafeInteger(id) &&
      name.toLowerCase() !== this.guest?.toLowerCase() &&
      (data.get('r') === 'u' || (rated && this.registered && !(titles & 1))) &&
      /^(blitz|lightning)$/.test(data.get('tp') ?? '') &&
      /^[0-9a-f]{2}$/i.test(data.get('ti') ?? '') &&
      !(titles & 2) &&
      isBlitzControl(control)
    )
      this.ads.set(id, {
        id,
        name,
        control,
        manual: data.get('a') === 'f',
        rating: rating(data.get('rt'), !!(titles & 1)),
        rated,
      })
  }

  private clearRequests() {
    this.queued = this.search = this.reply = this.invite = this.requestId = this.drawId = undefined
    this.watchRequested = false
    this.observing = this.watchList = undefined
    this.nextMatch = undefined
    this.scoreRequest = this.pausedAt = undefined
    this.storedReply = undefined
    this.stored = []
  }

  disconnect() {
    if (this.phase === 'playing') this.interrupted = true
    if (this.registered) {
      this.needsLogin = true
      this.guest = undefined
    }
    this.clearAccount()
    this.clearRequests()
    this.resetSeekFeed()
    this.phase = 'offline'
    this.pending = false
    this.clearInput()
    this.message = 'FICS disconnected'
  }

  private get available() {
    return !this.observing && (this.phase === 'idle' || this.phase === 'ended')
  }

  private find(
    control: BlitzControl,
    kind: NonNullable<FicsGame['search']>,
    message: string,
    command: string,
    rated = this.registered && this.rated,
    reply?: Offer
  ) {
    if (!this.available) return false
    this.rated = rated
    this.control = control
    if (this.interrupted) this.reset()
    this.interrupted = false
    this.clearRequests()
    this.clearInput()
    this.search = kind
    this.reply = reply
    this.phase = 'seeking'
    this.message = message
    this.send(command)
    return true
  }

  private queueSearch(control: BlitzControl, name?: string) {
    if (this.needsLogin) return false
    this.control = control
    this.queued = { control, name }
    this.watchRequested = false
    this.message = 'Connecting to find a game…'
    if (this.phase === 'offline') this.reconnect()
    return true
  }

  seek(control = this.control) {
    if (!isBlitzControl(control)) return false
    if (this.phase === 'offline' || this.phase === 'connecting') return this.queueSearch(control)
    const kind = this.registered && this.rated ? 'rated' : 'unrated'
    return this.find(
      control,
      'post',
      'Looking for a ' + control + ' game…',
      'seek ' + control.replace('+', ' ') + ' ' + kind + ' formula'
    )
  }

  acceptOffer(offer: Offer) {
    // Object identity also protects against an expired number being reused.
    if (this.ads.get(offer.id) !== offer || offer.rated !== (this.registered && this.rated)) return false
    const message = offer.manual ? 'Waiting for ' + offer.name + '…' : 'Joining ' + offer.name + '…'
    return this.find(offer.control, 'reply', message, 'play ' + offer.id, offer.rated, offer)
  }

  challenge(name: string, control: BlitzControl) {
    if (!isFicsHandle(name) || !isBlitzControl(control)) return false
    if (this.phase === 'offline' || this.phase === 'connecting') return this.queueSearch(control, name)
    if (name.toLowerCase() === this.guest?.toLowerCase()) {
      this.message = 'This is your own invitation.'
      return false
    }
    return this.find(
      control,
      'invite',
      'Waiting for ' + name + '…',
      'match ' + name + ' ' + control.replace('+', ' ') + ' unrated',
      false
    )
  }

  answerChallenge(accept: boolean) {
    const offer = this.invite
    if (!offer) return false
    if (accept)
      return this.find(offer.control, 'accept', 'Joining ' + offer.name + '…', 'accept ' + offer.id, offer.rated)
    this.invite = undefined
    this.send('decline ' + offer.id)
    return true
  }

  rematch() {
    const opponent = this.side === 'white' ? this.black : this.white
    if (!opponent || !this.side || this.phase !== 'ended' || this.interrupted) return false
    if (!isBlitzControl(this.matchControl) || !handle.test(opponent)) return false
    const rated = this.registered && this.matchRated === true
    const offer = this.invite
    if (
      offer?.name === opponent &&
      offer.control === this.matchControl &&
      offer.rated === rated &&
      (!offer.color || offer.color === this.side)
    )
      return this.answerChallenge(true)
    const color = this.side === 'white' ? 'black' : 'white'
    return this.find(
      this.matchControl,
      'invite',
      'Rematch with ' + opponent + '…',
      'match ' + opponent + ' ' + this.matchControl.replace('+', ' ') + (rated ? ' rated ' : ' unrated ') + color,
      rated
    )
  }

  cancelSeek() {
    this.watchRequested = false
    if (this.watchingPending) this.stopWatching()
    if (this.queued) {
      this.queued = undefined
      this.message = this.phase === 'offline' ? 'FICS disconnected' : 'Connecting to FICS…'
    }
    if (this.phase !== 'seeking') return
    const cancel =
      this.search === 'post'
        ? 'unseek'
        : this.search === 'accept'
          ? undefined
          : this.requestId !== undefined
            ? 'withdraw ' + this.requestId
            : 'withdraw t match'
    this.endSearch(this.connectedMessage)
    if (cancel) this.send(cancel)
  }

  private endSearch(message: string) {
    this.phase = 'idle'
    this.message = message
    this.requestId = this.search = this.reply = undefined
    this.nextMatch = undefined
  }

  offerDraw() {
    if (this.phase !== 'playing' || this.pending) return false
    this.send(this.drawId === undefined ? 'draw' : 'accept ' + this.drawId)
    this.drawId = undefined
    return true
  }

  get games() {
    return this.watchList
  }

  listGames() {
    if (this.needsLogin || this.seeking || this.observing || this.phase === 'playing') return
    this.watchRequested = true
    this.watchList = undefined
    if (this.phase === 'offline') return this.reconnect()
    if (this.phase !== 'connecting') this.send('games /bls')
  }

  watch(game: WatchGame) {
    if (!this.available || (!this.watchList?.includes(game) && this.rivals.lastWatch !== game)) return false
    this.invite = undefined
    this.nextMatch = undefined
    this.observing = game
    this.message = 'Opening game ' + game.id + '…'
    this.send('observe ' + game.id)
    return true
  }

  rewatch() {
    const game = this.rivals.lastWatch
    if (!game) return false
    const listed = this.watchList?.find((row) => row.id === game.id)
    if (listed && (listed.white !== game.white || listed.black !== game.black)) {
      this.rivals.remember()
      this.message = 'That game ended.'
      return false
    }
    return this.watch(listed ?? game)
  }

  stopWatching() {
    if (!this.observing) return
    this.scoreRequest = this.pausedAt = undefined
    this.send('unobserve ' + this.observing.id)
    this.observing = undefined
    this.nextMatch = undefined
    if (this.phase === 'watching') {
      this.match = undefined
      this.phase = 'idle'
      this.send('iset seekinfo 1')
    }
    this.message = this.connectedMessage
  }

  private watchUpdate(line: string) {
    if (/^(?:No games|There are no games|\d+ games? displayed)/i.test(line)) {
      this.watchRequested = false
      this.watchList ??= []
      return
    }
    const game = parseWatchGame(line)
    if (!game) return
    this.watchList ??= []
    if (this.watchList.length < 500 && !this.watchList.some((g) => g.id === game.id)) this.watchList.push(game)
  }

  private pendingOffer(line: string) {
    const removed = /^<pr> (\d+)$/.exec(line)
    if (removed) {
      const id = +removed[1]
      if (this.drawId === id) this.drawId = undefined
      if (this.invite?.id === id) this.invite = undefined
      if (this.requestId === id && this.phase === 'seeking') this.endSearch('Challenge closed.')
      return
    }
    const match = /^<p([ft])> (\d{1,10}) w=(\w+)(?:\([A-Z*]+\))* t=(draw|match) p=(.*)$/.exec(line)
    if (!match) return
    const [, direction, id, name, type, params] = match
    if (direction === 't') {
      if (type === 'match' && this.phase === 'seeking' && this.search !== 'post') this.requestId = +id
    } else if (type === 'draw') {
      if (this.phase === 'playing' && name === (this.side === 'white' ? this.black : this.white)) this.drawId = +id
    } else if (!this.invite && this.available) {
      const request =
        /^(\w+)\s+\([0-9+EP -]+\)\s+(?:\[(white|black)\]\s+)?(\w+)\s+\([0-9+EP -]+\)\s+(rated|unrated) (?:blitz|lightning) (\d+) (\d+)$/.exec(
          params
        )
      if (!request) return
      const [, challenger, color, recipient, kind, minutes, increment] = request
      if (challenger !== name || !isFicsHandle(name) || recipient !== this.guest) return
      const rated = kind === 'rated'
      if (rated && !this.registered) return
      const clock = minutes + '+' + increment
      if (isBlitzControl(clock)) this.invite = { id: +id, name, control: clock, rated, color }
    }
  }

  resign() {
    if (this.phase === 'playing') this.send('resign')
  }

  override play(input: NormalMove) {
    if (!this.canSelect() || this.pos.turn !== this.side || !this.pos.isLegal(input)) return false
    const castle = castlingSide(this.pos, input)
    const wire = castle ? (castle === 'a' ? 'O-O-O' : 'O-O') : makeUci(input)
    this.pending = true
    this.selected = this.promotion = undefined
    this.send(input.promotion ? wire.slice(0, 4) + '=' + wire[4].toUpperCase() : wire)
    return true
  }

  override clocks(now = performance.now()) {
    if (!this.snapshot || (this.phase !== 'playing' && this.phase !== 'watching')) return
    const s = this.snapshot
    const elapsed = s.ticking ? Math.max(0, now - this.received) : 0
    const white = formatClock(s.whiteTime * 1000 - (s.pos.turn === 'white' ? elapsed : 0))
    const black = formatClock(s.blackTime * 1000 - (s.pos.turn === 'black' ? elapsed : 0))
    return { white, black, ticking: s.ticking, turn: s.pos.turn }
  }

  receive(line: string) {
    this.receiveBatch([line])
  }

  receiveBatch(lines: string[]) {
    for (const line of lines) this.parse(line)
    if (this.phase === 'playing' && this.pos.turn === this.side && this.premove) {
      const next = this.premove
      this.premove = undefined
      this.play(next)
    }
  }

  private confirmedReply(snapshot: Snapshot) {
    // FICS can supply SAN or a coordinate move. Its counters needn't match
    // chessops exactly, but the ply and full playable position have to match.
    if (halfMoves(snapshot.pos) !== halfMoves(this.pos) + 1) return
    const notation = /^(?:[PNBRQK]\/)?([a-h][1-8])-([a-h][1-8])(?:=([QRBN]))?$/i.exec(snapshot.verbose)
    const coordinates = notation && parseUci(notation[1] + notation[2] + (notation[3]?.toLowerCase() ?? ''))
    for (const move of [parseSan(this.pos, snapshot.san), coordinates]) {
      if (!move || !('from' in move) || !this.pos.isLegal(move)) continue
      const next = this.pos.clone()
      next.play(move)
      if (equalsIgnoreMoves(next, snapshot.pos)) return move
    }
  }

  // FICS can send gameinfo on either side of the first style-12 frame.
  // Only attach it to a confirmed board. Never change the lobby clock
  // while watching, even when the game uses a supported blitz control.
  private setMatch(s: Snapshot, info?: MatchInfo) {
    const watching = s.relation === 0
    const control = info?.control ?? s.control
    const type = info?.category ?? category(control)
    const own = this.myRatings.find((r) => r.category === type)?.rating
    const playerRating = (name: string) => {
      if (watching) return
      if (name === this.guest) return this.registered ? own : 'Guest'
      if (this.reply?.name === name && this.reply.control === control) return this.reply.rating
    }
    this.match = {
      control,
      category: type,
      rated:
        info?.rated ??
        (!this.registered && !watching ? false : (this.reply?.rated ?? (this.search ? this.rated : undefined))),
      whiteRating: info?.whiteRating ?? playerRating(s.white),
      blackRating: info?.blackRating ?? playerRating(s.black),
    }
    if (!watching && isBlitzControl(control)) this.control = control
  }

  private parse(line: string) {
    if (line.startsWith('<s')) return this.seekUpdate(line)
    if (line.startsWith('<p')) return this.pendingOffer(line)
    if (this.storedReply?.(line)) this.storedReply = undefined
    if (this.historyReply?.(line)) this.historyReply = undefined
    if (this.profileReply?.(line)) this.profileReply = undefined
    if (this.scoreRequest) {
      const score = this.scoreRequest.read(line)
      if (score !== undefined) {
        this.scoreRequest = undefined
        if (score && score.length + this.history.length === halfMoves(this.pos))
          this.history = [...score, ...this.history]
      }
    }
    const info = parseMatchInfo(line)
    if (info) {
      if (this.snapshot && (this.phase === 'playing' || this.phase === 'watching')) {
        if (matches(info, this.snapshot)) this.setMatch(this.snapshot, info)
      } else if (!this.observing || this.observing.id === info.id) this.nextMatch = info
      return
    }
    if (this.watchRequested) this.watchUpdate(line)
    const s = parseStyle12(line)
    if (s && this.guest && (Math.abs(s.relation) === 1 || s.relation === 0)) {
      const watching = s.relation === 0
      const side = s.white === this.guest ? 'white' : s.black === this.guest ? 'black' : undefined
      const header = this.nextMatch && matches(this.nextMatch, s) ? this.nextMatch : undefined
      if (watching) {
        if (!this.observing || this.observing.id !== s.id) return
        if (this.observing.white !== s.white || this.observing.black !== s.black) {
          if (this.rivals.lastWatch?.id === s.id) this.rivals.remember()
          this.stopWatching()
          this.message = 'That game ended.'
          return
        }
      } else if (
        !side ||
        (this.phase === 'ended' && this.id === s.id && !header) ||
        (this.phase === 'playing' && (s.id !== this.id || s.white !== this.white || s.black !== this.black))
      )
        return
      const phase = watching ? 'watching' : 'playing'
      const initial = this.id !== s.id || this.phase !== phase
      const changed = this.pos.fullmoves !== s.pos.fullmoves || !equalsIgnoreMoves(this.pos, s.pos)
      if (initial) {
        this.setMatch(s, header ?? (watching ? this.observing : undefined))
        if (watching && this.observing) this.rivals.remember(this.observing)
        this.nextMatch = undefined
        if (!watching) this.clearRequests()
        this.reset()
        this.ending = undefined
        this.interrupted = false
        this.resetSeekFeed()
        this.id = s.id
        this.side = watching ? undefined : side
        this.flip = this.side === 'black'
      }
      if (initial || changed) {
        this.pending = false
        const { selected, promotion } = this
        const last = initial ? undefined : this.confirmedReply(s)
        if (last) {
          super.play(last, true)
          this.selected = side && selected !== undefined && s.pos.board[side].has(selected) ? selected : undefined
          this.promotion =
            promotion && s.pos.turn === side && s.pos.isLegal({ ...promotion, promotion: 'queen' })
              ? promotion
              : undefined
        } else if (!initial) {
          this.history = []
          this.clearInput()
        }
        this.pos = s.pos
        if (!last && (watching || this.registered)) this.requestScore(s)
      }
      this.snapshot = s
      this.received = performance.now()
      this.phase = phase
      if (watching) this.message = 'Watching ' + s.white + ' · ' + s.black
      return
    }
    const result = /^\{Game (\d+) \((\w+) vs\. (\w+)\)\s*([^}]*)\}\s+(1-0|0-1|1\/2-1\/2|\*)$/.exec(line)
    if (result && +result[1] === this.id && (this.phase === 'playing' || this.phase === 'watching')) {
      const [, , white, black, detail, resultCode] = result
      if (white !== this.white || black !== this.black) return
      if (this.phase === 'watching') this.rivals.remember()
      this.clearRequests()
      this.phase = 'ended'
      this.pending = false
      this.clearInput()
      const won = (resultCode === '1-0' && this.side === 'white') || (resultCode === '0-1' && this.side === 'black')
      const title =
        resultCode === '*'
          ? 'Game aborted'
          : resultCode === '1/2-1/2'
            ? 'Draw'
            : !this.side
              ? resultCode === '1-0'
                ? 'White wins'
                : 'Black wins'
              : won
                ? 'You won'
                : 'You lost'
      this.ending = {
        title,
        detail: detail
          .replace(/[^ -~]/g, '')
          .trim()
          .slice(0, 43),
      }
      this.message = title
      this.send('iset seekinfo 1')
      if (this.side) this.refreshProfile()
    } else if (/^(Illegal move|It is not your move)/i.test(line)) this.pending = false
    else if (
      this.watchingPending &&
      /^(?:No such game|There is no game|That game is private|You cannot observe|Game .*does not exist)/i.test(line)
    ) {
      if (this.rivals.lastWatch?.id === this.observing?.id) this.rivals.remember()
      this.observing = undefined
      this.nextMatch = undefined
      this.message = 'That game is unavailable.'
    } else if (this.phase === 'seeking') {
      if (/^(?:Bad index given|No such ad|That ad|No such offer|There are no .*offers)/i.test(line)) {
        if (this.reply && this.ads.get(this.reply.id) === this.reply) this.ads.delete(this.reply.id)
        this.endSearch('That game was taken.')
      } else if (
        /^(?:You cannot|You must .*seek|You do not meet|You are (?:not|on)|No user|No player|Sorry,|\w+ (?:declines|is not|is already|does not|has a formula))/i.test(
          line
        )
      )
        this.endSearch('Game unavailable. Try another offer.')
    }
  }
}

// A silent server must not trap either client in a join or observation request.
// This timer only manages requests. It cannot end an authoritative game.
export function bindSender(game: FicsGame, send: (line: string) => void, redraw: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  game.send = (line: string) => {
    if (/^(seek|match|resume|play|accept|observe) /.test(line) && (game.seeking || game.watchingPending)) {
      clearTimeout(timer)
      timer = setTimeout(
        () => {
          if (!game.seeking && !game.watchingPending) return
          const watching = game.watchingPending
          game.cancelSeek()
          game.message = watching ? 'Game unavailable. Refresh the list.' : 'No opponent yet. Try another game.'
          redraw()
        },
        game.watchingPending ? 12000 : 45000
      )
    }
    send(line)
  }
  return () => clearTimeout(timer)
}
