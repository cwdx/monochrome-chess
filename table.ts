import type { TerminalView } from './terminal-view.ts'
import { Game } from './game.ts'
import { notesFor, saveVariation, addEntry, entry, loadGame, findEntry, type Entry, resultCode } from './library.ts'
import { defaults, type Preferences } from './preferences.ts'
import { Rivals } from './fics-history.ts'
import { FicsGame, type BlitzControl } from './fics-game.ts'
import { appointment, remark } from './vizier.ts'

export function canChangeAccount(game: FicsGame) {
  return (
    !game.seeking &&
    !game.watchingPending &&
    !game.challenger &&
    (['idle', 'ended', 'offline'].includes(game.phase) || (game.phase === 'connecting' && !game.needsLogin))
  )
}

export type HostAction =
  | { type: 'account'; action: 'login' | 'logout' | 'register' }
  | { type: 'save-library'; entries: Entry[] }
  | { type: 'share'; hash: string }
  | { type: 'pgn'; text: string }
  | { type: 'import' | 'platform' | 'reset' }
  | { type: 'note'; text: string }
  | { type: 'intro'; event: 'play' | 'skip' | 'done' | 'ready' }
  | { type: 'sound'; name: string }
  | { type: 'say'; text: string }
  | { type: 'modal'; active: boolean }

export class Table {
  readonly local = new Game()
  prefs: Preferences = { ...defaults }
  entries: Entry[] = []
  selected = 0
  invitation?: { name: string; control: BlitzControl }
  reviewAfterDisconnect?: Game
  native?: TerminalView
  touch = false
  formOpen = false
  onConnect?: 'account' | 'invite' | 'offers' | 'watch'
  opening: 'wait' | 'play' | 'off' = 'off'
  post = (_action: HostAction) => {}
  notice = ''
  private previous?: Game['history'][number]
  private lastGame?: Game
  private lastMatch?: number
  private ended = false
  private saved?: Game['history'][number]
  rivals = new Rivals()
  private duel?: { opponent: string; games: number; you: number; them: number }
  groom = false

  canReset(game: Game) {
    return !this.invitation && (!(game instanceof FicsGame) || (!game.interrupted && canChangeAccount(game)))
  }

  configure(prefs: Preferences) {
    this.prefs = prefs
    const { localMode, cpuSide, depth, flip, flat, battle } = prefs
    Object.assign(this.local, { mode: localMode, cpuSide, depth, flip, flat, battle })
  }

  newOnline() {
    const { flat, battle, control } = this.prefs
    return Object.assign(new FicsGame(), { flat, battle, control })
  }

  preferences(online: FicsGame | undefined, desk: boolean) {
    const { local, prefs } = this
    const { cpuSide, depth, flip } = local
    const { flat, battle } = online ?? local
    local.flat = flat
    local.battle = battle
    if (online) prefs.control = online.control
    Object.assign(prefs, {
      mode: online ? 'fics' : 'otb',
      desk,
      flat,
      battle,
      cpuSide,
      depth,
      flip,
      localMode: local.mode,
    })
    return prefs
  }

  playFrom(board: Game) {
    const { local } = this
    if (local.history.length) this.save(local)
    local.setClock()
    local.reset()
    const { pos, history, flip, cursor } = board
    Object.assign(local, { mode: '2P', pos, history, flip, cursor })
  }

  import(item?: Entry) {
    if (!item) return
    const board = loadGame(item)
    if (board) this.store(item)
    return board
  }

  itemFor(game: Game): Entry {
    const item = entry(game)
    const saved = findEntry(this.entries, item)
    if (!saved) return item
    return { ...saved, board: item.board, score: item.score === '*' ? saved.score : item.score }
  }

  private store(item: Entry) {
    addEntry(this.entries, item)
    this.selected = 0
    this.persist()
  }

  save(game: Game) {
    this.store(this.itemFor(game))
  }

  persist() {
    this.post({ type: 'save-library', entries: this.entries })
  }

  annotation(game: Game, ply: number, note: string) {
    const item = this.itemFor(game)
    // Long games store their last 512 moves. Bookmarks are relative to that record.
    const index = ply - (game.history.length - item.board.moves.length)
    if (!Number.isInteger(index) || index < 0 || index > item.board.moves.length) return
    const notes = notesFor(item)
    const value = note.trim().slice(0, 100)
    if (value) notes[index] = value
    else delete notes[index]
    const active = value ? index : Number(Object.keys(notes)[0] ?? 0)
    this.store({ ...item, ply: active, note: notes[active], notes })
  }

  exercise(game: Game, index: number, line: string[]) {
    const item = this.itemFor(game)
    const ply = index - (game.history.length - item.board.moves.length)
    if (ply >= 0 && ply < item.board.moves.length) this.store({ ...item, exercise: { ply, line } })
  }

  variation(game: Game, ply: number, line: string[]) {
    const item = saveVariation(this.itemFor(game), ply, line)
    if (!item) return false
    this.store(item)
    return true
  }

  get score() {
    const d = this.duel
    return d ? 'You ' + d.you + '   ' + d.opponent + ' ' + d.them + '    ·    ' + d.games + '/5' : ''
  }

  follow(game: Game) {
    const tail = game.history.at(-1)
    const result = game.result()
    const same = game === this.lastGame
    const match = game instanceof FicsGame && game.phase === 'playing' ? game.id : undefined
    const sound = (name: string) => this.post({ type: 'sound', name })
    if (match !== undefined && match !== this.lastMatch) sound('match')
    this.lastMatch = match
    if (!same || tail !== this.previous) {
      this.notice = ''
      if (same && tail && (!this.previous || game.history.includes(this.previous))) {
        const { san } = tail
        if (san.endsWith('#')) sound('mate')
        else if (san.includes('=')) sound('promotion')
        else if (san.startsWith('O-O')) sound('castle')
        else sound(san.includes('x') ? 'capture' : 'move')
        if (san.endsWith('+')) sound('check')
        if (this.prefs.commentary) {
          this.notice = remark(game) ?? ''
          if (this.notice) this.post({ type: 'say', text: this.notice })
        }
      }
      this.lastGame = game
      this.previous = tail
    }
    if (same && result && !this.ended && !tail?.san.endsWith('#')) sound('result')
    this.ended = !!result
    if (!tail || !result || this.saved === tail) return result
    this.saved = tail
    this.save(game)
    this.groom ||= appointment(game)
    this.duel = undefined
    if (!(game instanceof FicsGame) || !game.side || resultCode(game) === '*') return result
    const opponent = game.side === 'white' ? game.black : game.white
    if (!opponent) return result
    const points = result.title === 'Draw' ? 0.5 : result.title === 'You won' ? 1 : 0
    this.duel = this.rivals.result(game.account, opponent, points)
    return result
  }
}
