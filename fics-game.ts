import { attacks, pawnAttacks } from 'chessops/attacks'
import { Chess, equalsIgnoreMoves, normalizeMove } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import type { Color, NormalMove, Square } from 'chessops/types'
import { makeUci, parseUci, squareRank } from 'chessops/util'
import { Game, promotes, promotions } from './game.ts'

const handle = /^[a-zA-Z][a-zA-Z0-9_]{0,16}$/
const guestName = /^Guest[a-zA-Z0-9]{4}$/
export type Offer = { id: number; name: string; control: BlitzControl; manual: boolean }
export type WatchGame = { id: number; white: string; black: string; control: string }
type Invite = { id: number; name: string; control: BlitzControl }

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
  return {
    pos: position.value,
    id: +f[16],
    white: f[17],
    black: f[18],
    relation: +f[19],
    control: +f[20] / 60 + '+' + f[21],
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

export class FicsGame extends Game {
  override mode = 'FICS' as const
  phase: 'connecting' | 'idle' | 'seeking' | 'playing' | 'watching' | 'ended' | 'offline' = 'connecting'
  message = 'Connecting to FICS…'
  control: BlitzControl = '3+2'
  guest?: string
  id?: number
  side?: Color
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

  // Keep a single cancellable intention while the guest handshake is in flight.
  // Automatic reconnect always starts idle. Never replay an old challenge.
  connecting() {
    this.phase = 'connecting'
    this.guest = undefined
    this.message = this.queued ? 'Connecting to find a game…' : 'Connecting to FICS…'
  }

  ready() {
    const queued = this.queued
    this.queued = undefined
    this.phase = 'idle'
    this.message = 'Connected as a guest'
    this.send('set style 12')
    this.send('set formula !computer')
    this.send('iset pendinfo 1')
    this.enableSeekFeed()
    if (queued?.name) this.challenge(queued.name, queued.control)
    else if (queued) this.seek(queued.control)
    else if (this.watchRequested) this.listGames()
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
    return [...this.ads.values()]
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
    if (
      name &&
      handle.test(name) &&
      Number.isSafeInteger(id) &&
      name !== this.guest &&
      data.get('r') === 'u' &&
      /^(blitz|lightning)$/.test(data.get('tp') ?? '') &&
      /^[0-9a-f]{2}$/i.test(data.get('ti') ?? '') &&
      !(parseInt(data.get('ti')!, 16) & 2) &&
      isBlitzControl(control)
    )
      this.ads.set(id, { id, name, control, manual: data.get('a') === 'f' })
  }

  private clearRequests() {
    this.queued = this.search = this.reply = this.invite = this.requestId = this.drawId = undefined
    this.watchRequested = false
    this.observing = this.watchList = undefined
  }

  disconnect() {
    if (this.phase === 'playing') this.interrupted = true
    this.clearRequests()
    this.resetSeekFeed()
    this.phase = 'offline'
    this.pending = false
    this.clearInput()
    this.message = 'FICS disconnected'
  }

  private find(
    control: BlitzControl,
    kind: NonNullable<FicsGame['search']>,
    message: string,
    command: string,
    reply?: Offer
  ) {
    if (this.watchingPending || (this.phase !== 'idle' && this.phase !== 'ended')) return false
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
    return this.find(
      control,
      'post',
      'Looking for a ' + control + ' game…',
      'seek ' + control.replace('+', ' ') + ' unrated formula'
    )
  }

  acceptOffer(offer: Offer) {
    // Object identity also protects against an expired number being reused.
    if (this.ads.get(offer.id) !== offer) return false
    const message = offer.manual ? 'Waiting for ' + offer.name + '…' : 'Joining ' + offer.name + '…'
    return this.find(offer.control, 'reply', message, 'play ' + offer.id, offer)
  }

  challenge(name: string, control: BlitzControl) {
    if (!guestName.test(name) || !isBlitzControl(control)) return false
    if (this.phase === 'offline' || this.phase === 'connecting') return this.queueSearch(control, name)
    if (name.toLowerCase() === this.guest?.toLowerCase()) {
      this.message = 'This is your own invitation.'
      return false
    }
    return this.find(
      control,
      'invite',
      'Waiting for ' + name + '…',
      'match ' + name + ' ' + control.replace('+', ' ') + ' unrated'
    )
  }

  answerChallenge(accept: boolean) {
    const offer = this.invite
    if (!offer) return false
    if (accept) return this.find(offer.control, 'accept', 'Joining ' + offer.name + '…', 'accept ' + offer.id)
    this.invite = undefined
    this.send('decline ' + offer.id)
    return true
  }

  rematch() {
    const opponent = this.side === 'white' ? this.black : this.white
    if (!opponent || !this.side || this.phase !== 'ended' || this.interrupted) return false
    if (this.invite?.name === opponent && this.invite.control === this.control) return this.answerChallenge(true)
    // Guests need not have a server history. Target the confirmed opponent.
    const color = this.side === 'white' ? 'black' : 'white'
    return this.find(
      this.control,
      'invite',
      'Rematch with ' + opponent + '…',
      'match ' + opponent + ' ' + this.control.replace('+', ' ') + ' unrated ' + color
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
    this.endSearch('Connected as a guest')
    if (cancel) this.send(cancel)
  }

  private endSearch(message: string) {
    this.phase = 'idle'
    this.message = message
    this.requestId = this.search = this.reply = undefined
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
    if (this.seeking || this.observing || this.phase === 'playing') return
    this.watchRequested = true
    this.watchList = undefined
    if (this.phase === 'offline') return this.reconnect()
    if (this.phase !== 'connecting') this.send('games /bls')
  }

  watch(game: WatchGame) {
    if (
      !this.watchList?.includes(game) ||
      this.seeking ||
      this.observing ||
      (this.phase !== 'idle' && this.phase !== 'ended')
    )
      return false
    this.invite = undefined
    this.observing = game
    this.message = 'Opening game ' + game.id + '…'
    this.send('observe ' + game.id)
    return true
  }

  stopWatching() {
    if (!this.observing) return
    this.send('unobserve ' + this.observing.id)
    this.observing = undefined
    if (this.phase === 'watching') {
      this.phase = 'idle'
      this.send('iset seekinfo 1')
    }
    this.message = 'Connected as a guest'
  }

  private watchUpdate(line: string) {
    if (/^(?:No games|There are no games|\d+ games? displayed)/i.test(line)) {
      this.watchRequested = false
      this.watchList ??= []
      return
    }
    // Public, orthodox games only. Private matches use a leading p in [].
    const m = /^(\d{1,7})\s+[+\d-]+\s+(\w+)\s+[+\d-]+\s+(\w+)\s+\[\s*[bls][ur]\s+(\d+)\s+(\d+)\]/.exec(line)
    if (!m || !handle.test(m[2]) || !handle.test(m[3])) return
    this.watchList ??= []
    if (this.watchList.length < 500 && !this.watchList.some((g) => g.id === +m[1]))
      this.watchList.push({ id: +m[1], white: m[2], black: m[3], control: m[4] + '+' + m[5] })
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
    } else if (!this.invite && !this.observing && (this.phase === 'idle' || this.phase === 'ended')) {
      const request =
        /^(\w+)\s+\([0-9+EP -]+\)\s+(?:\[(?:white|black)\]\s+)?(\w+)\s+\([0-9+EP -]+\)\s+unrated (?:blitz|lightning) (\d+) (\d+)$/.exec(
          params
        )
      if (!request || request[1] !== name || !guestName.test(name) || request[2] !== this.guest) return
      const clock = request[3] + '+' + request[4]
      if (isBlitzControl(clock)) this.invite = { id: +id, name, control: clock }
    }
  }

  resign() {
    if (this.phase === 'playing') this.send('resign')
  }

  override play(input: NormalMove) {
    if (!this.canSelect() || this.pos.turn !== this.side || !this.pos.isLegal(input)) return false
    const move = normalizeMove(this.pos, input) as NormalMove
    const castles = this.pos.board.king.has(move.from) && this.pos.board[this.pos.turn].has(move.to)
    const wire = castles ? (move.to < move.from ? 'O-O-O' : 'O-O') : makeUci(move)
    this.pending = true
    this.selected = this.promotion = undefined
    this.send(wire.length === 5 ? wire.slice(0, 4) + '=' + wire[4].toUpperCase() : wire)
    return true
  }

  clocks(now = performance.now()) {
    if (!this.snapshot || (this.phase !== 'playing' && this.phase !== 'watching')) return
    const s = this.snapshot
    const elapsed = s.ticking ? Math.max(0, now - this.received) / 1000 : 0
    const time = (n: number) => {
      const tenths = Math.max(0, Math.ceil(n * 10))
      if (tenths < 100) return '0:0' + (tenths / 10).toFixed(1)
      n = Math.max(0, Math.ceil(n))
      return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
    }
    const white = time(s.whiteTime - (this.pos.turn === 'white' ? elapsed : 0))
    const black = time(s.blackTime - (this.pos.turn === 'black' ? elapsed : 0))
    return { white, black, ticking: s.ticking, turn: this.pos.turn }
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

  private confirmedReply(snapshot: NonNullable<ReturnType<typeof parseStyle12>>) {
    // FICS can supply SAN or a coordinate move. Its counters needn't match
    // chessops exactly, but the ply and full playable position have to match.
    const ply = (pos: Chess) => 2 * pos.fullmoves + Number(pos.turn === 'black')
    if (ply(snapshot.pos) !== ply(this.pos) + 1) return
    const notation = /^(?:[PNBRQK]\/)?([a-h][1-8])-([a-h][1-8])(?:=([QRBN]))?$/i.exec(snapshot.verbose)
    const coordinates = notation && parseUci(notation[1] + notation[2] + (notation[3]?.toLowerCase() ?? ''))
    for (const move of [parseSan(this.pos, snapshot.san), coordinates]) {
      if (!move || !('from' in move) || !this.pos.isLegal(move)) continue
      const next = this.pos.clone()
      next.play(move)
      if (equalsIgnoreMoves(next, snapshot.pos)) return move
    }
  }

  private parse(line: string) {
    if (line.startsWith('<s')) return this.seekUpdate(line)
    if (line.startsWith('<p')) return this.pendingOffer(line)
    if (this.watchRequested) this.watchUpdate(line)
    const s = parseStyle12(line)
    if (s && this.guest && (Math.abs(s.relation) === 1 || s.relation === 0)) {
      const watching = s.relation === 0
      const side = s.white === this.guest ? 'white' : s.black === this.guest ? 'black' : undefined
      if (watching) {
        if (!this.observing || this.observing.id !== s.id) return
        if (this.observing.white !== s.white || this.observing.black !== s.black) {
          this.stopWatching()
          this.message = 'That game ended.'
          return
        }
      } else if (
        !side ||
        (this.phase === 'ended' && this.id === s.id) ||
        (this.phase === 'playing' && (s.id !== this.id || s.white !== this.white || s.black !== this.black))
      )
        return
      const phase = watching ? 'watching' : 'playing'
      const initial = this.id !== s.id || this.phase !== phase
      const changed = makeFen(this.pos.toSetup()) !== makeFen(s.pos.toSetup())
      if (initial) {
        if (!watching) this.clearRequests()
        this.reset()
        this.ending = undefined
        this.interrupted = false
        this.resetSeekFeed()
        this.id = s.id
        this.side = watching ? undefined : side
        if (!watching && isBlitzControl(s.control)) this.control = s.control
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
      }
      this.snapshot = s
      this.received = performance.now()
      this.phase = phase
      if (watching) this.message = 'Watching ' + s.white + ' · ' + s.black
      return
    }
    const result = /^\{Game (\d+) \([^)]+\)\s*([^}]*)\}\s+(1-0|0-1|1\/2-1\/2|\*)$/.exec(line)
    if (result && +result[1] === this.id && (this.phase === 'playing' || this.phase === 'watching')) {
      this.clearRequests()
      this.phase = 'ended'
      this.pending = false
      this.clearInput()
      const resultCode = result[3]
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
        detail: result[2]
          .replace(/[^ -~]/g, '')
          .trim()
          .slice(0, 43),
      }
      this.message = title
      this.send('iset seekinfo 1')
    } else if (/^(Illegal move|It is not your move)/i.test(line)) this.pending = false
    else if (
      this.watchingPending &&
      /^(?:No such game|There is no game|That game is private|You cannot observe|Game .*does not exist)/i.test(line)
    ) {
      this.observing = undefined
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
    if (/^(seek|match|play|accept|observe) /.test(line) && (game.seeking || game.watchingPending)) {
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
