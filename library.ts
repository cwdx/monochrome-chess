import { type Node, defaultGame, extend, makePgn, parsePgn, setStartingPosition, type PgnNodeData } from 'chessops/pgn'
import { parseSan } from 'chessops/san'
import { INITIAL_FEN } from 'chessops/fen'
import { captureBoard, restoreBoard } from './recovery.ts'
import type { FicsGame } from './fics-game.ts'
import { isBlitzControl, isFicsHandle } from './fics-profile.ts'
import { Game } from './game.ts'

export type Entry = {
  board: ReturnType<typeof captureBoard>
  date: string
  white: string
  black: string
  whiteElo?: string
  blackElo?: string
  score: string
  star: boolean
  note?: string
  ply?: number
  exercise?: { ply: number; line: string[] }
  notes?: Record<number, string>
  // A validated PGN move tree preserves nested alternatives and annotation
  // glyphs. Plain games need only their compact UCI sequence.
  variations?: string
}

function online(game: Game): game is FicsGame {
  return game.mode === 'FICS'
}

export function resultCode(game: Game) {
  const result = game.result()?.title
  if (result === 'White wins') return '1-0'
  if (result === 'Black wins') return '0-1'
  if (result === 'Draw') return '1/2-1/2'
  if (online(game) && (result === 'You won' || result === 'You lost'))
    return (game.side === 'white') === (result === 'You won') ? '1-0' : '0-1'
  return '*'
}

function player(g: Game, color: 'white' | 'black') {
  if (online(g)) return g[color] ?? '?'
  if (g.mode === 'CPU') return g.cpuSide === color ? 'The Vizier' : 'You'
  return color === 'white' ? 'White' : 'Black'
}

// A review uses a local two-player board. Keep the original names, result
// and annotation only while the copy has the same starting position and moves.
const originals = new WeakMap<Game, Entry>()

function sameBoard(a: Entry['board'], b: Entry['board']) {
  return a.fen === b.fen && a.moves.length === b.moves.length && a.moves.every((m, i) => m === b.moves[i])
}

export function shareMetadata(source: Game, copy: Game) {
  if (source.history.length === copy.history.length) originals.set(copy, entry(source))
}

// PGN ratings are numeric. FICS can mark guests, unrated players,
// provisional and estimated ratings in the same column.
function elo(value?: string) {
  return typeof value === 'string' ? /^([1-9]\d{0,3})[EP]?$/.exec(value)?.[1] : undefined
}

export function entry(g: Game): Entry {
  const board = captureBoard(g)
  const original = originals.get(g)
  if (original && sameBoard(original.board, board)) return { ...original, board }
  return {
    date: new Date().toISOString().slice(0, 10),
    board,
    white: player(g, 'white'),
    black: player(g, 'black'),
    ...(online(g) && {
      whiteElo: elo(g.whiteRating),
      blackElo: elo(g.blackRating),
    }),
    score: resultCode(g),
    star: false,
  }
}

export function loadGame(value: Entry) {
  const game = new Game()
  game.mode = '2P'
  if (!restoreBoard(game, value.board)) return
  originals.set(game, value)
  return game
}

function clean(s: string) {
  return s
    .replace(/[{}]/g, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
    .slice(0, 100)
}

function validDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const date = new Date(s)
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === s
}

export function notesFor(item: Entry): Record<number, string> {
  return { ...(item.note && item.ply !== undefined ? { [item.ply]: item.note } : {}), ...item.notes }
}

function playTree(root: Node<PgnNodeData>, game: Game) {
  const pending = [{ node: root, position: game.pos, depth: 0 }]
  const notes: Record<number, string> = {}
  let count = 0,
    branching = false
  while (pending.length) {
    const { node, position, depth } = pending.pop()!
    if (node.children.length > 1) branching = true
    // Fork alternatives first. The first child can then advance its parent
    // in place, recording the main line directly in the game.
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i]
      if (++count > 2048 || depth >= 512) return
      const move = parseSan(position, child.data.san)
      if (!move || !('from' in move)) return
      if (child.data.nags?.length || child.data.startingComments?.length || (child.data.comments?.length ?? 0) > 1)
        branching = true
      const next = i ? position.clone() : position
      if (next === game.pos) {
        if (!game.play(move, true)) return
        if (child.data.comments?.length) notes[depth + 1] = clean(child.data.comments[0])
      } else next.play(move)
      pending.push({ node: child, position: next, depth: depth + 1 })
    }
  }
  return { branching, notes }
}

function treeFor(item: Entry, game: Game) {
  const record = defaultGame<PgnNodeData>()
  if (item.variations) {
    const saved = parsePgn(item.variations)[0]
    if (saved) record.moves = saved.moves
  }
  if (!record.moves.children.length)
    extend(
      record.moves,
      game.history.map(({ san }) => ({ san }))
    )
  return record
}

export function alternatives(item: Entry, index: number) {
  if (!item.variations) return []
  let node = parsePgn(item.variations)[0]?.moves
  for (let i = 0; i < index && node; i++) node = node.children[0]
  return node?.children.slice(1).map((c) => [c.data.san, ...Array.from(c.mainline(), (m) => m.san)]) ?? []
}

export function saveVariation(item: Entry, index: number, line: string[]): Entry | undefined {
  const game = loadGame(item)
  if (!game || index < 0 || index >= game.history.length || !line.length) return
  const record = treeFor(item, game)
  let node = record.moves
  for (let i = 0; i < index; i++) node = node.children[0]
  if (node.children.some((c) => c.data.san === line[0])) return
  extend(
    node,
    line.map((san) => ({ san }))
  )
  const start = game.history[0].pos
  const replay = new Game()
  replay.pos = start.clone()
  if (!playTree(record.moves, replay)) return
  setStartingPosition(record.headers, start)
  const variations = makePgn(record)
  if (variations.length <= 200000) return { ...item, variations }
}

export function exportPGN(item: Entry) {
  const g = loadGame(item)
  if (!g) throw new Error('Invalid game')
  const record = treeFor(item, g)
  const h = record.headers
  h.set('Event', 'ChessDuel 64')
  h.set('White', clean(item.white))
  h.set('Black', clean(item.black))
  h.set('Date', item.date.replaceAll('-', '.'))
  h.set('Result', item.score)
  if (item.whiteElo && elo(item.whiteElo)) h.set('WhiteElo', item.whiteElo)
  if (item.blackElo && elo(item.blackElo)) h.set('BlackElo', item.blackElo)
  setStartingPosition(h, g.history[0]?.pos ?? g.pos)
  const notes = notesFor(item)
  if (notes[0]) record.comments = [clean(notes[0])]
  let ply = 0
  for (const move of record.moves.mainline()) {
    const note = notes[++ply]
    if (note && clean(move.comments?.[0] ?? '') !== note)
      move.comments = [clean(note), ...(move.comments?.slice(1) ?? [])]
    else if (!note) move.comments = undefined
  }
  return makePgn(record)
}

export function importPGN(text: string): Entry | undefined {
  if (text.length > 200000) return
  const parsed = parsePgn(text)[0]
  if (!parsed || !/^(standard|chess|normal)$/i.test(parsed.headers.get('Variant') ?? 'standard')) return
  const g = new Game()
  g.mode = '2P'
  if (!restoreBoard(g, { fen: parsed.headers.get('FEN') ?? INITIAL_FEN, moves: [] })) return
  const tree = playTree(parsed.moves, g)
  if (!tree || !g.history.length) return
  const { notes } = tree
  if (parsed.comments?.length) notes[0] = clean(parsed.comments[0])
  const item = entry(g)
  const tag = (key: string) => clean(parsed.headers.get(key) ?? '').slice(0, 22)
  item.white = tag('White') || item.white
  item.black = tag('Black') || item.black
  const whiteElo = elo(tag('WhiteElo')),
    blackElo = elo(tag('BlackElo'))
  if (whiteElo) item.whiteElo = whiteElo
  if (blackElo) item.blackElo = blackElo
  const date = tag('Date').replaceAll('.', '-')
  if (validDate(date)) item.date = date
  if (tree.branching) item.variations = makePgn(parsed)
  const keys = Object.keys(notes)
  if (keys.length) Object.assign(item, { note: notes[+keys[0]], ply: +keys[0] })
  if (keys.length > 1) item.notes = notes
  const score = parsed.headers.get('Result')
  if (item.score === '*' && score && ['1-0', '0-1', '1/2-1/2'].includes(score)) item.score = score
  return item
}

// Links are self-contained. Never include handles, private notes, a conversation or a session identifier.
export function finishLink(game: Game) {
  if (!game.pos.isCheckmate() || !game.history.length) return
  const { fen, moves } = captureBoard(game)
  return '#finish=' + encodeURIComponent([fen, ...moves].join('|'))
}

export function parseLink(hash: string) {
  if (!hash.startsWith('#') || hash.length > 8192) return
  // Accept both 3+2 and 3%2B2 without decoding a clock as form whitespace.
  const params = new URLSearchParams(hash.slice(1).replaceAll('+', '%2B'))
  if (params.size !== 1) return
  const target = params.get('challenge')?.split(',')
  if (target?.length === 2 && isFicsHandle(target[0]) && isBlitzControl(target[1]))
    return { kind: 'invite' as const, name: target[0], control: target[1] }
  const payload = params.get('finish')
  if (!payload) return
  const [fen, ...moves] = payload.split('|')
  const g = new Game()
  if (moves.length && restoreBoard(g, { fen, moves }) && g.pos.isCheckmate())
    return { kind: 'finish' as const, game: g }
}

export function readEntries(data: unknown): Entry[] {
  if (!Array.isArray(data)) return []
  return data
    .slice(0, 40)
    .filter(
      (e) =>
        e &&
        typeof e === 'object' &&
        typeof e.date === 'string' &&
        validDate(e.date) &&
        typeof e.star === 'boolean' &&
        typeof e.white === 'string' &&
        typeof e.black === 'string' &&
        e.whiteElo === elo(e.whiteElo) &&
        e.blackElo === elo(e.blackElo) &&
        ['1-0', '0-1', '1/2-1/2', '*'].includes(e.score) &&
        (e.note === undefined || (typeof e.note === 'string' && e.note.length <= 100)) &&
        restoreBoard(new Game(), e.board) &&
        (e.exercise === undefined ||
          (e.exercise &&
            Number.isInteger(e.exercise.ply) &&
            e.exercise.ply >= 0 &&
            e.exercise.ply < e.board.moves.length &&
            Array.isArray(e.exercise.line) &&
            e.exercise.line.length <= 6 &&
            e.exercise.line.every((m: unknown) => typeof m === 'string' && m.length <= 12))) &&
        (e.notes === undefined ||
          (e.notes &&
            typeof e.notes === 'object' &&
            !Array.isArray(e.notes) &&
            Object.entries(e.notes).every(
              ([k, v]) =>
                /^(0|[1-9]\d*)$/.test(k) && +k <= e.board.moves.length && typeof v === 'string' && v.length <= 100
            ))) &&
        (e.variations === undefined ||
          (typeof e.variations === 'string' &&
            sameBoard(e.board, importPGN(e.variations)?.board ?? { fen: '', moves: [] }))) &&
        (e.ply === undefined || (Number.isInteger(e.ply) && e.ply >= 0 && e.ply <= e.board.moves.length))
    )
}

export function findEntry(entries: Entry[], next: Entry) {
  return entries.find(
    (e) => e.white === next.white && e.black === next.black && e.date === next.date && sameBoard(e.board, next.board)
  )
}

export function addEntry(entries: Entry[], next: Entry) {
  const prior = findEntry(entries, next)
  if (prior) entries.splice(entries.indexOf(prior), 1)
  entries.unshift({ ...prior, ...next, star: prior?.star ?? next.star })
  if (entries.length > 40) {
    const last = entries.findLastIndex((e) => !e.star)
    entries.splice(last > 0 ? last : entries.length - 1, 1)
  }
}
