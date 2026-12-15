import { createConnection, type TcpSocketConnectOpts } from 'node:net'
import { Chess, normalizeMove } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import type { Color, NormalMove } from 'chessops/types'
import { makeUci } from 'chessops/util'
import { Game } from './game.ts'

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
    whiteTime: +f[24], blackTime: +f[25], san: f[29],
    ticking: f[31] === '1' || (f[31] === undefined && +f[26] > 1),
  }
}

export class FicsGame extends Game {
  override mode = 'FICS' as const
  phase: 'connecting' | 'idle' | 'seeking' | 'playing' | 'ended' | 'offline' = 'connecting'
  message = 'Connecting to FICS…'
  guest?: string
  id?: number
  side?: Color
  private snapshot?: ReturnType<typeof parseStyle12>
  private received = 0
  private pending = false
  send = (_: string) => {}
  reconnect = () => {}

  override status() {
    return this.phase === 'playing' ? (this.pending ? 'Waiting for FICS…' : this.pos.turn !== this.side ? 'Opponent to move' : undefined) : this.message
  }

  seek() {
    if (this.phase === 'offline') return this.reconnect()
    if (this.phase !== 'idle' && this.phase !== 'ended') return
    this.phase = 'seeking'
    this.message = 'Finding a 5+0 game… Esc cancels'
    this.send('seek 5 0 unrated formula')
  }

  cancelSeek() {
    if (this.phase !== 'seeking') return
    this.send('unseek')
    this.phase = 'idle'
    this.message = 'FICS guest · O to play 5+0'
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

  clocks() {
    if (!this.snapshot || this.phase !== 'playing') return
    const s = this.snapshot
    const elapsed = s.ticking ? (performance.now() - this.received) / 1000 : 0
    const time = (n: number) => {
      n = Math.max(0, Math.ceil(n))
      return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
    }
    return 'W ' + time(s.whiteTime - (this.pos.turn === 'white' ? elapsed : 0)) +
      '  B ' + time(s.blackTime - (this.pos.turn === 'black' ? elapsed : 0))
  }

  receive(line: string) {
    const s = parseStyle12(line)
    if (s && this.guest && Math.abs(s.relation) === 1) {
      const side = s.white === this.guest ? 'white' : s.black === this.guest ? 'black' : undefined
      if (!side) return
      const initial = this.id !== s.id || this.phase !== 'playing'
      const changed = makeFen(this.pos.toSetup()) !== makeFen(s.pos.toSetup())
      if (initial) {
        this.reset()
        this.id = s.id
        this.side = side
        this.flip = side === 'black'
      }
      if (initial || changed) {
        this.pending = false
        this.selected = this.promotion = undefined
        const last = initial ? undefined : parseSan(this.pos, s.san)
        if (last && 'from' in last) {
          // The server's snapshot is authoritative. Animate only a move that
          // recreates it exactly; a resync must never manufacture a move.
          const next = this.pos.clone()
          next.play(last)
          if (makeFen(next.toSetup()) === makeFen(s.pos.toSetup())) super.play(last, true)
          else this.history = []
        } else if (!initial) this.history = []
        this.pos = s.pos
      }
      this.snapshot = s
      this.received = performance.now()
      this.phase = 'playing'
      return
    }
    const result = /^\{Game (\d+) .*\}\s+(1-0|0-1|1\/2-1\/2|\*)$/.exec(line)
    if (result && +result[1] === this.id && this.phase === 'playing') {
      this.phase = 'ended'
      this.pending = false
      this.message = ({ '1-0': 'White wins', '0-1': 'Black wins', '1/2-1/2': 'Draw', '*': 'Game aborted' })[result[2]] + ' · O to play again'
    } else if (/^(Illegal move|It is not your move)/i.test(line)) this.pending = false
    else if (this.phase === 'seeking' && /^(You cannot (seek|post)|You must .*seek|You cannot issue)/i.test(line)) {
      this.phase = 'idle'
      this.message = 'FICS declined the seek · O to retry'
    }
  }
}

export function connectFics(game: FicsGame, redraw: () => void, endpoint: TcpSocketConnectOpts = { host: 'freechess.org', port: 5000 }) {
  let socket: ReturnType<typeof createConnection> | undefined
  let stopped = false
  game.reconnect = () => {
    if (stopped || (socket && !socket.destroyed)) return
    game.phase = 'connecting'
    game.message = 'Connecting to FICS…'
    const wire = socket = createConnection(endpoint)
    let stage: 'login' | 'confirm' | 'prompt' | 'ready' = 'login'
    let buffer = ''
    // Decline optional Telnet modes; accept text only and never render raw
    // protocol/chat bytes into the terminal.
    let telnet = 0, verb = 0
    const timeout = setTimeout(() => wire.destroy(new Error('login timeout')), 10000)
    game.send = (line) => { if (!wire.destroyed) wire.write(line + '\n') }
    wire.on('data', (chunk: Buffer) => {
      for (const byte of chunk) {
        if (telnet === 1) {
          if (byte >= 251 && byte <= 254) { verb = byte; telnet = 2 }
          else telnet = byte === 250 ? 3 : 0
        } else if (telnet === 2) {
          if (verb === 251 || verb === 253) wire.write(Buffer.from([255, verb === 251 ? 254 : 252, byte]))
          telnet = 0
        } else if (telnet === 3) {
          if (byte === 255) telnet = 4
        } else if (telnet === 4) telnet = byte === 240 ? 0 : 3
        else if (byte === 255) telnet = 1
        else if (byte === 10 || (byte >= 32 && byte < 127)) buffer += String.fromCharCode(byte)
      }
      if (stage === 'login' && /login:\s*$/i.test(buffer)) {
        stage = 'confirm'
        buffer = ''
        game.send('guest')
      }
      if (stage === 'confirm') {
        const guest = /Press return to enter the server as ["']?(Guest[A-Za-z0-9]+)["']?\s*:/i.exec(buffer)
        if (guest) {
          game.guest = guest[1]
          stage = 'prompt'
          buffer = ''
          game.send('')
        }
      }
      if (stage === 'prompt' && /fics%/i.test(buffer)) {
        clearTimeout(timeout)
        stage = 'ready'
        buffer = ''
        game.phase = 'idle'
        game.message = 'FICS guest · O to play 5+0'
        game.send('set style 12')
        game.send('set formula !computer')
      }
      if (stage === 'ready') {
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines) game.receive(line.replace(/^(?:\s*fics%\s*)+/i, '').trim())
      }
      if (buffer.length > 32768) wire.destroy(new Error('oversized FICS line'))
      redraw()
    })
    wire.on('error', () => {})
    wire.on('close', () => {
      clearTimeout(timeout)
      if (stopped) return
      game.phase = 'offline'
      game.message = 'FICS disconnected · O to reconnect'
      redraw()
    })
    redraw()
  }
  game.reconnect()
  return () => { stopped = true; socket?.destroy() }
}
