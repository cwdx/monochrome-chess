import { Chess, equalsIgnoreMoves } from 'chessops/chess'
import { parseSan } from 'chessops/san'
import { Game } from './game.ts'
import { handle, type WatchGame } from './fics-profile.ts'

export const halfMoves = (pos: Chess) => (pos.fullmoves - 1) * 2 + Number(pos.turn === 'black')

// "moves <id>" may arrive in many packets, interleaved with further
// style-12 updates. Only splice in the prefix after replaying every move
// legally and reproducing the exact position at the time of the request.
export class ScoreRequest {
  private id: number
  private anchor: Chess
  private game = new Game()
  private started = false
  private left = 550

  constructor(id: number, anchor: Chess) {
    this.id = id
    this.anchor = anchor.clone()
  }

  read(line: string) {
    if (--this.left <= 0) return false
    if (/^Movelist for game /i.test(line))
      this.started = new RegExp('^Movelist for game ' + this.id + ':?$', 'i').test(line)
    if (!this.started) return
    if (/^\{/.test(line)) return false
    const row = /^(\d+)\.\s+(.+)$/.exec(line)
    if (!row) return
    if (+row[1] !== this.game.pos.fullmoves || this.game.pos.turn !== 'white') return false
    const moves = row[2]
      .replace(/\([^)]*\)/g, '')
      .trim()
      .split(/\s+/)
    if (moves.length > 2) return false
    for (const san of moves) {
      const move = parseSan(this.game.pos, san)
      if (!move || !('from' in move) || !this.game.play(move, true)) return false
      if (this.game.history.length === halfMoves(this.anchor))
        return equalsIgnoreMoves(this.game.pos, this.anchor) ? this.game.history : false
    }
  }
}

export function parseStored(line: string) {
  const m = /^\d+:\s+([WB])\s+(\w+)\s+([YN])\s+\[\s*p?[bls]([ru])\s+(\d{1,3})\s+(\d{1,3})\s*\]/.exec(line)
  if (!m || !handle.test(m[2])) return
  return {
    side: m[1] === 'W' ? 'White' : 'Black',
    opponent: m[2],
    online: m[3] === 'Y',
    rated: m[4] === 'r',
    control: m[5] + '+' + m[6],
  }
}

export function parseHistory(line: string) {
  const m =
    /^\d+:\s+([+=-])\s+(?:\d{1,4}[EP]?|----|\+{4})\s+([WB])\s+(\d{1,4}[EP]?|----|\+{4})\s+(\w+)\s+\[\s*[bls]([ru])\s+(\d{1,3})\s+(\d{1,3})\s*\]/.exec(
      line
    )
  if (!m || !handle.test(m[4])) return
  return {
    outcome: m[1] === '+' ? 'Won' : m[1] === '-' ? 'Lost' : 'Drew',
    opponent: m[4],
    rating: m[3],
    rated: m[5] === 'r',
    control: m[6] + '+' + m[7],
  }
}

export type StoredGame = NonNullable<ReturnType<typeof parseStored>>
export type PastGame = NonNullable<ReturnType<typeof parseHistory>>
type Rival = {
  account: string
  opponent: string
  star: boolean
  won: number
  lost: number
  drew: number
  games: number
  you: number
  them: number
}
type Target = Pick<WatchGame, 'id' | 'white' | 'black' | 'control'>
const maxPlayers = 128

// Local to this device. A series survives changing opponents, switching
// accounts or restarting the app. Guest aliases are not durable identities.
export class Rivals {
  private players: Rival[] = []
  private watching?: Target
  save = (_data: unknown) => {}

  load(data: unknown) {
    if (!data || typeof data !== 'object') return
    if ('players' in data && Array.isArray(data.players)) {
      this.players = data.players
        .slice(0, maxPlayers)
        .filter(
          (r) =>
            r &&
            typeof r.account === 'string' &&
            handle.test(r.account) &&
            typeof r.opponent === 'string' &&
            handle.test(r.opponent) &&
            typeof r.star === 'boolean' &&
            [r.won, r.lost, r.drew, r.games].every((n) => Number.isSafeInteger(n) && n >= 0) &&
            r.games <= 5 &&
            [r.you, r.them].every((n) => typeof n === 'number' && n >= 0 && Number.isInteger(n * 2)) &&
            r.you + r.them === r.games
        )
    }
    if ('watching' in data && data.watching) {
      const { id, white, black, control } = data.watching as Target
      if (
        Number.isInteger(id) &&
        id > 0 &&
        id < 1e7 &&
        typeof white === 'string' &&
        handle.test(white) &&
        typeof black === 'string' &&
        handle.test(black) &&
        typeof control === 'string' &&
        /^\d{1,3}\+\d{1,3}$/.test(control)
      )
        this.watching = { id, white, black, control }
    }
  }

  get lastWatch() {
    return this.watching
  }

  remember(game?: Target) {
    this.watching = game && { id: game.id, white: game.white, black: game.black, control: game.control }
    this.save({ players: this.players, watching: this.watching })
  }

  list(account: string) {
    return this.players.filter((p) => p.account === account).sort((a, b) => Number(b.star) - Number(a.star))
  }

  get(account: string, opponent: string) {
    return this.players.find((p) => p.account === account && p.opponent === opponent)
  }

  private update(account: string, opponent: string, edit: (r: Rival) => void) {
    if (!handle.test(account) || !handle.test(opponent) || account === opponent) return
    const r = this.get(account, opponent) ?? {
      account,
      opponent,
      star: false,
      won: 0,
      lost: 0,
      drew: 0,
      games: 0,
      you: 0,
      them: 0,
    }
    edit(r)
    this.players = [r, ...this.players.filter((p) => p !== r)]
    if (this.players.length > maxPlayers) {
      const last = this.players.findLastIndex((p) => !p.star)
      this.players.splice(last > 0 ? last : maxPlayers, 1)
    }
    this.save({ players: this.players, watching: this.watching })
    return r
  }

  toggle(account: string, opponent: string) {
    return this.update(account, opponent, (r) => {
      r.star = !r.star
    })
  }

  result(account: string, opponent: string, points: number) {
    return this.update(account, opponent, (r) => {
      if (r.games >= 5 || r.you > 2.5 || r.them > 2.5) r.games = r.you = r.them = 0
      r.games++
      r.you += points
      r.them += 1 - points
      if (points === 1) r.won++
      else if (points === 0) r.lost++
      else r.drew++
    })
  }
}
