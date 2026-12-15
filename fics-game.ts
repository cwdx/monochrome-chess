import { attacks, pawnAttacks } from 'chessops/attacks'
import { Chess, equalsIgnoreMoves, normalizeMove } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import type { Color, NormalMove, Square } from 'chessops/types'
import { makeUci, parseUci, squareRank } from 'chessops/util'
import { Game, promotes, promotions } from './game.ts'

export function parseStyle12(line: string) {
  const f = line.trim().split(/\s+/)
  if (f[0] !== '<12>' || f.length < 31 || !f.slice(1, 9).every((rank) => /^[prnbqkPRNBQK-]{8}$/.test(rank))) return
  const [side, ep, ...castling] = f.slice(9, 15)
  if (!/^[WB]$/.test(side) || !/^(-1|[0-7])$/.test(ep) || !castling.every((n) => /^[01]$/.test(n))) return
  if (!/^-?\d+$/.test(f[19]) || ![16, 24, 25, 26].every((i) => /^\d+$/.test(f[i]))) return
  const board = f.slice(1, 9).map((rank) => rank.replace(/-+/g, (s) => String(s.length))).join('/')
  const rights = 'KQkq'.split('').filter((_, i) => castling[i] === '1').join('') || '-'
  const target = ep === '-1' ? '-' : 'abcdefgh'[+ep] + (side === 'W' ? '6' : '3')
  const setup = parseFen(`${board} ${side.toLowerCase()} ${rights} ${target} ${f[15]} ${f[26]}`)
  if (setup.isErr) return
  const position = Chess.fromSetup(setup.value)
  if (position.isErr) return
  return {
    pos: position.value, id: +f[16], white: f[17], black: f[18], relation: +f[19],
    whiteTime: +f[24], blackTime: +f[25], san: f[29], verbose: f[27],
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
  phase: 'connecting' | 'idle' | 'seeking' | 'playing' | 'ended' | 'offline' = 'connecting'
  message = 'Connecting to FICS…'
  control: BlitzControl = '3+2'
  guest?: string
  id?: number
  side?: Color
  private ads = new Map<number, { name: string; control: BlitzControl }>()
  private hasSeekFeed = false
  private ending?: { title: string; detail: string }
  interrupted = false
  private snapshot?: ReturnType<typeof parseStyle12>
  private received = 0
  private pending = false
  get awaitingMove() { return this.pending }
  send = (_: string) => {}
  reconnect = () => {}

  override status() {
    return this.phase === 'playing' ? (this.pending ? 'Waiting for FICS…' : this.pos.turn !== this.side ? 'Opponent to move' : undefined) : this.message
  }

  override result() {
    return this.interrupted ? { title: 'Game interrupted', detail: 'Last confirmed position' } : this.phase === 'ended' ? this.ending : undefined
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

  openOffers(control = this.control) {
    if (!this.hasSeekFeed || (this.phase !== 'idle' && this.phase !== 'seeking' && this.phase !== 'ended')) return
    return new Set([...this.ads.values()].filter((ad) => ad.control === control).map((ad) => ad.name)).size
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
    const data = new Map(fields.slice(2).filter((part) => part.includes('=')).map((part) => part.split('=', 2) as [string, string]))
    const name = data.get('w')
    const control = data.get('t') + '+' + data.get('i')
    if (name && name !== this.guest && data.get('r') === 'u' &&
        /^(blitz|lightning)$/.test(data.get('tp') ?? '') && /^[0-9a-f]{2}$/i.test(data.get('ti') ?? '') &&
        !(parseInt(data.get('ti')!, 16) & 2) && isBlitzControl(control))
      this.ads.set(id, { name, control })
  }

  disconnect() {
    if (this.phase === 'playing') this.interrupted = true
    this.resetSeekFeed()
    this.phase = 'offline'
    this.pending = false
    this.clearInput()
    this.message = 'FICS disconnected'
  }

  seek(control = this.control) {
    if (this.phase === 'offline') {
      this.control = control
      return this.reconnect()
    }
    if (this.phase !== 'idle' && this.phase !== 'ended') return
    this.control = control
    if (this.interrupted) this.reset()
    this.interrupted = false
    this.clearInput()
    this.phase = 'seeking'
    this.message = `Looking for a ${control} game…`
    this.send('seek ' + control.replace('+', ' ') + ' unrated formula')
  }

  cancelSeek() {
    if (this.phase !== 'seeking') return
    this.send('unseek')
    this.phase = 'idle'
    this.message = 'Connected as a guest'
  }

  resign() {
    if (this.phase === 'playing') this.send('resign')
  }

  override play(input: NormalMove) {
    if (this.status() || !this.pos.isLegal(input)) return false
    const move = normalizeMove(this.pos, input) as NormalMove
    const castles = this.pos.board.king.has(move.from) && this.pos.board[this.pos.turn].has(move.to)
    const wire = castles ? (move.to < move.from ? 'O-O-O' : 'O-O') : makeUci(move)
    this.pending = true
    this.selected = this.promotion = undefined
    this.send(wire.length === 5 ? wire.slice(0, 4) + '=' + wire[4].toUpperCase() : wire)
    return true
  }

  clocks(now = performance.now()) {
    if (!this.snapshot || this.phase !== 'playing') return
    const s = this.snapshot
    const elapsed = s.ticking ? (now - this.received) / 1000 : 0
    const time = (n: number) => {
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
    const s = parseStyle12(line)
    if (s && this.guest && Math.abs(s.relation) === 1) {
      const side = s.white === this.guest ? 'white' : s.black === this.guest ? 'black' : undefined
      if (!side || (this.phase === 'ended' && this.id === s.id)) return
      const initial = this.id !== s.id || this.phase !== 'playing'
      const changed = makeFen(this.pos.toSetup()) !== makeFen(s.pos.toSetup())
      if (initial) {
        this.reset()
        this.ending = undefined
        this.interrupted = false
        this.resetSeekFeed()
        this.id = s.id
        this.side = side
        this.flip = side === 'black'
      }
      if (initial || changed) {
        this.pending = false
        const { selected, promotion } = this
        const last = initial ? undefined : this.confirmedReply(s)
        if (last) {
          super.play(last, true)
          this.selected = selected !== undefined && s.pos.board[side].has(selected) ? selected : undefined
          this.promotion = promotion && s.pos.turn === side && s.pos.isLegal({ ...promotion, promotion: 'queen' })
            ? promotion : undefined
        } else if (!initial) {
          this.history = []
          this.clearInput()
        }
        this.pos = s.pos
      }
      this.snapshot = s
      this.received = performance.now()
      this.phase = 'playing'
      return
    }
    const result = /^\{Game (\d+) \([^)]+\)\s*([^}]*)\}\s+(1-0|0-1|1\/2-1\/2|\*)$/.exec(line)
    if (result && +result[1] === this.id && this.phase === 'playing') {
      this.phase = 'ended'
      this.pending = false
      this.clearInput()
      const resultCode = result[3]
      const won = (resultCode === '1-0' && this.side === 'white') || (resultCode === '0-1' && this.side === 'black')
      const title = resultCode === '*' ? 'Game aborted' : resultCode === '1/2-1/2' ? 'Draw' : won ? 'You won' : 'You lost'
      this.ending = { title, detail: result[2].replace(/[^ -~]/g, '').trim().slice(0, 43) }
      this.message = title
      this.send('iset seekinfo 1')
    } else if (/^(Illegal move|It is not your move)/i.test(line)) this.pending = false
    else if (this.phase === 'seeking' && /^(You cannot (seek|post)|You must .*seek|You cannot issue)/i.test(line)) {
      this.phase = 'idle'
      this.message = 'FICS declined the search'
    }
  }
}
