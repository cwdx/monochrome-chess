import { controls } from './intents.ts'
import { makeSan } from 'chessops/san'
import type { NormalMove, Role } from 'chessops/types'
import { makeSquare, makeUci, roleToChar } from 'chessops/util'
import { moves, promotes, promotions, type Game } from '../game.ts'
import { FicsGame, isBlitzControl } from '../fics-game.ts'

const numbers: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  for: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  zero: '0',
}
const files: Record<string, string> = {
  alpha: 'a',
  ay: 'a',
  bee: 'b',
  be: 'b',
  bravo: 'b',
  see: 'c',
  sea: 'c',
  charlie: 'c',
  dee: 'd',
  delta: 'd',
  ee: 'e',
  echo: 'e',
  eff: 'f',
  foxtrot: 'f',
  gee: 'g',
  golf: 'g',
  aitch: 'h',
  hotel: 'h',
}
export function clean(input: string) {
  return input
    .toLowerCase()
    .replace(/[,.!?]+/g, ' ')
    .replace(/\bplay (?:the )?vizier\b/g, 'play computer')
    .replace(/\b(please|(?:hey )?(?:the )?vizier)\b/g, ' ')
    .replace(/\b(night|nite)\b/g, 'knight')
    .replace(/\b(captures?|take[s]?)\b/g, 'x')
    .replace(/\bplus\b/g, '+')
    .replace(/\b[a-z]+\b/g, (word) => (Object.hasOwn(numbers, word) ? numbers[word] : word))
    .replace(/\s+/g, ' ')
    .trim()
}

export function seekTime(input: string) {
  const valueText = clean(input).replace(/^seek (\d) (\d)$/, 'seek $1+$2')
  const time = valueText.match(
    /^(?:(?:find|play|start|seek|pair)(?: me)?(?: an?)? )?(?:live |blitz )*(\d) *\+ *(\d)(?: (?:game|blitz|match))*$/
  )
  const value = time && time[1] + '+' + time[2]
  return value && isBlitzControl(value) ? value : undefined
}

const commands = new Map<string, string>()
for (const [id, names] of Object.entries({
  ...controls,
  two: ['two players', 'local', 'over the board', '2p'],
  cancel: ['cancel', 'cancel search', 'cancel premove'],
  'stop-watch': ['stop watching'],
  'stop-mic': ['stop listening'],
  'save-line': ['save line'],
  'play-from-here': ['play from here'],
  save: ['save game'],
  export: ['export pgn'],
  prev: ['previous'],
  home: ['help', 'return'],
  new: ['new game'],
})) {
  for (const name of names) commands.set(clean(name), id)
}
for (const id of ['back', 'next', 'variation', 'alternative', 'study', 'history', 'undo']) commands.set(id, id)

export function exactCommand(value: string) {
  const control = /^(?:switch to |show |use )?(2 ?d|3 ?d|flat|perspective)(?: board)?$/.exec(value)
  return control ? (/2|flat/.test(control[1]) ? 'flat' : 'court') : commands.get(value)
}

export const liveControls = {
  player: 'player',
  two: 'two',
  voice: 'audio-settings',
  preferences: 'prefs',
  offers: 'offers',
  lobby: 'g',
  watch: 'watch',
  invite: 'invite',
  account: 'account',
  both: 'both',
  flat: '2',
  court: '3',
  flip: 'f',
  record: 'h',
  cancel: 'escape',
  'stop-watch': 'stop-watch',
  'stop-mic': 'stop-mic',
}
const common = ['seek 2+1', 'seek 3+0', 'seek 3+2', 'seek 5+0', 'sound off', 'sound on', 'voice off', 'voice on']
export function completions(prefix: string, locked: boolean) {
  const items = locked ? [...common] : [...common, 'clock 3+2', 'claim draw', 'why']
  for (const [name, id] of commands) {
    if (!locked || Object.hasOwn(liveControls, id)) items.push(name === 'play computer' ? controls.player[0] : name)
  }
  return items.filter((cmd) => cmd.toLowerCase().startsWith(prefix.toLowerCase()))
}

export function isLive(g: Game) {
  return g instanceof FicsGame && (g.phase !== 'ended' || g.interrupted || g.watchingPending || g.seeking)
}

function candidates(g: Game) {
  if (!(g instanceof FicsGame) || !g.side || g.pos.turn === g.side) return moves(g.pos)
  const options: NormalMove[] = []
  for (const from of g.pos.board[g.side]) {
    for (const to of g.destinations(from)) {
      if (promotes(g.pos, from, to)) {
        for (const promotion of promotions) options.push({ from, to, promotion })
      } else options.push({ from, to })
    }
  }
  return options
}

export type Choice = { move: NormalMove; label: string }

// Only resolve the words the player gave us. In particular, an omitted origin
// or promotion is a question if more than one legal move matches.
export function resolveMove(g: Game, input: string): Choice[] | undefined {
  let value = clean(input)
    .replace(/^(?:play |move |premove |go |the )+/, '')
    .replace(/^light (to |takes |x )(?=[a-h])/, 'knight $1')
    .replace(/\b(knight|rook|queen|bishop|king|pawn) 2 (?=[a-h])/, '$1 to ')
    .replace(/\b([a-z]+) (?=[1-8])/g, (_, w) => (Object.hasOwn(files, w) ? files[w] : w + ' '))
    .replace(/\b([a-h]) (?:to|too)$/, '$12')
    .replace(/\b(?:from|to|on|the|at|promotes?|promotion|into|checkmate|check)\b/g, '')
    .replace(/[\s=+#-]/g, '')
    .replace(/0/g, 'o')
  const castle = /^(?:castle(?:kingside|short)?|shortcastle|oo)$/.test(value)
    ? 1
    : /^(?:castle(?:queenside|long)|longcastle|ooo)$/.test(value)
      ? -1
      : 0
  value = value.replace(/knight|queen|rook|bishop|king|pawn/g, (word) => roleToChar(word as Role))
  // A square at the start of a coordinate pair is always an origin (B1 C3).
  if (/^[a-h][1-8]x?[a-h][1-8]/.test(value)) value = '@' + value
  const match = value.match(/^(@|[kqrnbp])?([a-h][1-8]|[a-h1-8])?(x)?([a-h][1-8])([qrbn])?$/)
  if (!match && !castle) return
  const waiting = g instanceof FicsGame && g.side !== g.pos.turn
  const choices: Choice[] = []
  for (const move of candidates(g)) {
    const piece = g.pos.board.get(move.from)!
    const from = makeSquare(move.from)
    const isCastle = piece.role === 'king' && Math.abs(move.to - move.from) >= 2 && move.from >> 3 === move.to >> 3
    const final = isCastle ? (move.to < move.from ? 'c' : 'g') + from[1] : makeSquare(move.to)
    const san = waiting ? makeUci(move) : makeSan(g.pos, move)
    if (castle) {
      if (!isCastle || Math.sign(move.to - move.from) !== castle) continue
    } else if (match) {
      let [, role, origin, takes, dest, promotion] = match
      if (role === '@') role = ''
      // bxc3 is a pawn file. Bxc3 is a bishop.
      if (role === 'b' && !origin && takes && !input.trim().startsWith('B') && !/bishop/i.test(input)) {
        origin = 'b'
        role = ''
      }
      if (dest !== final && dest !== makeSquare(move.to)) continue
      if (origin && !from.includes(origin)) continue
      if (role ? roleToChar(piece.role) !== role : origin?.length !== 2 && piece.role !== 'pawn') continue
      if (promotion && (!move.promotion || roleToChar(move.promotion) !== promotion)) continue
      if (takes && !waiting && !san.includes('x')) continue
    }
    if (!choices.some((c) => c.move.from === move.from && c.move.promotion === move.promotion))
      choices.push({ move, label: san })
  }
  return choices
}
