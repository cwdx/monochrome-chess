import type { TerminalView } from './terminal-view.ts'
import type { Game } from './game.ts'
import { notesFor, saveVariation, addEntry, entry, findEntry, type Entry, resultCode } from './library.ts'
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
  | { type: 'import' }
  | { type: 'note'; text: string }
  | { type: 'intro'; event: 'play' | 'skip' | 'done' | 'ready' }
  | { type: 'sound'; name: string }
  | { type: 'say'; text: string }
  | { type: 'modal'; active: boolean }

export class Table {
  prefs: Preferences = { ...defaults }
  entries: Entry[] = []
  selected = 0
  invitation?: { name: string; control: BlitzControl }
  reviewAfterDisconnect?: Game
  native?: TerminalView
  touch = false
  onConnect?: 'account' | 'invite' | 'offers' | 'watch'
  opening: 'wait' | 'play' | 'off' = 'off'
  post = (_action: HostAction) => {}
  notice = ''
  private previous?: Game['history'][number]
  private lastGame?: Game
  private saved?: Game['history'][number]
  rivals = new Rivals()
  private duel?: { opponent: string; games: number; you: number; them: number }
  groom = false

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
    if (game !== this.lastGame || tail !== this.previous) {
      this.notice = ''
      if (
        game === this.lastGame &&
        tail &&
        this.prefs.commentary &&
        (!this.previous || game.history.includes(this.previous))
      ) {
        this.notice = remark(game) ?? ''
        if (this.notice) this.post({ type: 'say', text: this.notice })
      }
      this.lastGame = game
      this.previous = tail
    }
    if (!tail || !result || this.saved === tail) return
    this.saved = tail
    this.save(game)
    this.groom ||= appointment(game)
    this.duel = undefined
    if (!(game instanceof FicsGame) || !game.side || resultCode(game) === '*') return
    const opponent = game.side === 'white' ? game.black : game.white
    if (!opponent) return
    const points = result.title === 'Draw' ? 0.5 : result.title === 'You won' ? 1 : 0
    this.duel = this.rivals.result(game.account, opponent, points)
  }
}
