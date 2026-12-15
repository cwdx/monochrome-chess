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

export const blitzControls = ['2+1', '3+0', '3+2', '5+0'] as const
export type BlitzControl = (typeof blitzControls)[number]
export function isBlitzControl(value: string): value is BlitzControl {
  return blitzControls.some((control) => control === value)
}

export class FicsGame extends Game {
  override mode = 'FICS' as const
  phase: 'connecting' | 'idle' | 'seeking' | 'playing' | 'ended' | 'offline' = 'connecting'
  message = 'Connecting to FICS…'
  control: BlitzControl = '5+0'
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

  seek(control = this.control) {
    if (this.phase === 'offline') return this.reconnect()
    if (this.phase !== 'idle' && this.phase !== 'ended') return
    this.phase = 'seeking'
    this.message = `Finding a ${control} game… Esc cancels`
    this.send('seek ' + control.replace('+', ' ') + ' unrated formula')
  }

  cancelSeek() {
    if (this.phase !== 'seeking') return
    this.send('unseek')
    this.phase = 'idle'
    this.message = 'FICS guest · choose a game'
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
