import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseSan } from 'chessops/san'
import { Study, copyBoard } from './companion/study.ts'
import { FicsGame } from './fics-game.ts'
import { Game } from './game.ts'
import {
  addEntry,
  entry,
  exportPGN,
  finishLink,
  importPGN,
  loadGame,
  parseLink,
  readEntries,
  type Entry,
} from './library.ts'
import { defaults, preferenceCookie, readPreferences } from './preferences.ts'
import { Table, type HostAction } from './table.ts'
import { appointment, remark, verdict } from './vizier.ts'

const recorded =
  '[White "Marian"]\n[Black "John"]\n[Date "1994.08.12"]\n\n' +
  '1. e4 e5 2. Nf3 {Watch e5.} Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O 1-0'
const promotion = '[FEN "7k/P7/8/8/8/8/7p/K7 w - - 0 1"]\n\n1. a8='
const mate = 'f3 e5 g4 Qh4#'

function play(line: string, game = new Game()) {
  for (const san of line.split(' ')) {
    const move = parseSan(game.pos, san)
    assert.ok(move && 'from' in move && game.play(move), san)
  }
  return game
}

function session() {
  const table = new Table()
  const posts: HostAction[] = []
  table.post = (action) => posts.push(structuredClone(action))
  return { table, posts }
}

test('PGN preserves players, date, a move note, castling and an agreed result', () => {
  const item = importPGN(recorded)!
  assert.equal(item.date, '1994-08-12')
  assert.equal(item.ply, 3)
  assert.equal(item.note, 'Watch e5.')
  assert.equal(item.score, '1-0')
  assert.equal(item.board.moves.at(-1), 'e1h1')
  assert.deepEqual(importPGN(exportPGN(item)), item)
  const knight = importPGN(promotion + 'N *')!
  assert.deepEqual(knight.board.moves, ['a7a8n'])
  assert.deepEqual(importPGN(exportPGN(knight)), knight)
  assert.equal(importPGN('1. e4 Ke6 *'), undefined)
  assert.equal(importPGN('[Variant "Atomic"]\n\n1. e4 *'), undefined)
  assert.equal(importPGN('1. e4 *' + ' '.repeat(200000)), undefined)
})

test('the library skips corrupt positions and out-of-range bookmarks on restore', () => {
  const item = entry(play('e4'))
  const invalid = [
    null,
    { ...item, score: 'checkmate' },
    { ...item, star: 'true' },
    { ...item, date: '2026-02-31' },
    { ...item, ply: -1 },
    { ...item, ply: 2 },
    { ...item, ply: 1, board: { ...item.board, moves: {} } },
    { ...item, board: { ...item.board, moves: [null] } },
    { ...item, board: { ...item.board, moves: ['e2e6'] } },
    { ...item, board: { ...item.board, fen: 'broken' } },
  ]
  assert.deepEqual(readEntries([...invalid, item]), [item])
  assert.deepEqual(readEntries({}), [])
})

test('saving again moves the game to the front, keeps its bookmark and evicts an unstarred game first', () => {
  const items: Entry[] = []
  const saved = entry(play('e4'))
  addEntry(items, { ...saved, star: true, note: 'The centre.', ply: 1 })
  for (let i = 0; i < 40; i++) addEntry(items, { ...saved, white: 'Player ' + i })
  assert.equal(items.length, 40)
  assert.ok(!items.some((e) => e.white === 'Player 0'))
  addEntry(items, saved)
  assert.equal(items.length, 40)
  assert.deepEqual(items[0], { ...saved, star: true, note: 'The centre.', ply: 1 })
  addEntry(items, { ...saved, date: '1991-01-01' })
  assert.equal(items[0].star, false)
})

test('a finish link contains only a legal mating sequence and replays independently', () => {
  const item = { ...entry(play(mate)), white: 'Marian', black: 'Sheriff', note: 'Private', ply: 1 }
  const game = loadGame(item)!
  const hash = finishLink(game)!
  assert.equal(decodeURIComponent(hash), '#finish=' + [item.board.fen, ...item.board.moves].join('|'))
  const parsed = parseLink(hash)
  assert.ok(parsed?.kind === 'finish')
  assert.ok(parsed.game.pos.isCheckmate())
  assert.deepEqual(entry(parsed.game).board, item.board)
  assert.equal(entry(parsed.game).note, undefined)
  parsed.game.undo()
  assert.equal(finishLink(parsed.game), undefined)
  assert.ok(game.pos.isCheckmate())
  for (const invalid of [
    hash.replace('d8h4', 'd8d1'),
    hash.replace('d8h4', 'd8e7'),
    '#finish=bad%7Ce2e4',
    hash + 'x'.repeat(4096),
  ])
    assert.equal(parseLink(invalid), undefined)
})

test('PGN keeps player ratings with the record, omitting missing and non-numeric fields', () => {
  const item = importPGN('[WhiteElo "1764P"]\n[BlackElo "Guest"]\n' + recorded)!
  assert.equal(item.whiteElo, '1764')
  assert.equal(item.blackElo, undefined)
  const saved = readEntries(JSON.parse(JSON.stringify([item])))[0]
  const pgn = exportPGN(entry(loadGame(saved)!))
  assert.match(pgn, /\[WhiteElo "1764"\]/)
  assert.doesNotMatch(pgn, /BlackElo/)
  assert.equal(importPGN(pgn)?.whiteElo, '1764')
})

test('invitations require one FICS handle and one supported clock, literal or encoded', () => {
  for (const clock of ['3+2', '3%2B2'])
    assert.deepEqual(parseLink('#challenge=GuestA12B,' + clock), { kind: 'invite', name: 'GuestA12B', control: '3+2' })
  assert.deepEqual(parseLink('#challenge=Rival,3+2'), { kind: 'invite', name: 'Rival', control: '3+2' })
  for (const hash of [
    '#challenge=Guest,3+2',
    '#challenge=Rival%0Aquit,3+2',
    '#challenge=GuestA12B,1+3',
    '#challenge=GuestA12B,3+2,x',
    '!challenge=GuestA12B,3+2',
    '#challenge=GuestA12B,3+2&finish=x',
  ])
    assert.equal(parseLink(hash), undefined)
})

test('a study saves one annotated record, exports the latest note and keeps variations independent', () => {
  const { table, posts } = session()
  const original = { ...importPGN(recorded)!, star: true }
  table.entries = [original]
  const loaded = loadGame(original)!
  const review = new Study('Review', loaded)
  review.go(2)
  assert.deepEqual(entry(review.record), original)
  table.annotation(review.record, review.index, '  Keep the bishop.  ')
  const revised = { ...original, ply: 2, note: 'Keep the bishop.', notes: { 2: 'Keep the bishop.', 3: 'Watch e5.' } }
  assert.deepEqual(posts, [{ type: 'save-library', entries: [revised] }])
  assert.deepEqual(table.itemFor(loaded), revised)
  assert.deepEqual(importPGN(exportPGN(table.itemFor(review.record))), { ...revised, star: false })
  table.save(review.record)
  assert.deepEqual(table.entries, [revised])
  table.annotation(review.record, 0, '  ' + 'x'.repeat(110))
  const opening = importPGN(exportPGN(table.itemFor(review.record)))!
  assert.equal(opening.note, 'x'.repeat(100))
  assert.equal(opening.ply, 0)
  const branch = copyBoard(review.record)
  branch.undo()
  play('d3', branch)
  assert.equal(entry(branch).score, '*')
  assert.equal(entry(branch).note, undefined)
  assert.equal(entry(branch).white, 'White')
})

test('the court speaks once per event, stays silent on undo, and honours commentary off', () => {
  const { table, posts } = session()
  const g = play('e4 e5 Qh5 Nf6 Qxh7')
  g.mode = '2P'
  table.follow(g)
  table.follow(play('Nxh7', g))
  table.follow(g)
  assert.match(table.notice, /THE QUEEN!/)
  assert.deepEqual(posts, [{ type: 'say', text: table.notice }])
  g.undo()
  table.follow(g)
  assert.equal(table.notice, '')
  table.prefs.commentary = false
  table.follow(play('Nxh7', g))
  assert.equal(posts.length, 1)
})

test('promotions earn a shout while ordinary moves, live play and mate stay quiet', () => {
  function promotionLine(san: string) {
    const item = importPGN(promotion + san + ' *')
    assert.ok(item)
    const game = loadGame(item)
    assert.ok(game)
    return remark(game) ?? ''
  }
  assert.match(promotionLine('Q+'), /A PEASANT IS NOW A QUEEN!/)
  assert.match(promotionLine('N'), /A PROMOTION!/)
  assert.equal(remark(play('e4 e5 Nf3')), undefined)
  const g = play('e4 e5 Qh5 Nf6 Qxh7 Nxh7')
  assert.match(remark(g)!, /THE QUEEN!/)
  g.mode = 'FICS'
  assert.equal(remark(g), undefined)
  const end = play(mate)
  assert.equal(remark(end), undefined)
  assert.match(verdict(end), /THE KING IS DEAD!/)
})

test('a quick Vizier win awards the appointment and autosaves the result only once', () => {
  const { table, posts } = session()
  const winner = play('Nf3 Nf6 Ng1 Ng8 ' + mate)
  assert.ok(appointment(winner))
  table.follow(winner)
  table.follow(winner)
  assert.ok(table.groom)
  assert.equal(posts.length, 1)
  assert.equal(table.entries[0].score, '0-1')
  assert.equal(table.entries[0].black, 'The Vizier')
  winner.depth = 1
  assert.ok(!appointment(winner))
  winner.depth = 3
  winner.cpuSide = 'white'
  assert.ok(!appointment(winner))
  assert.ok(!appointment(play('Nf3 Nf6 Ng1 Ng8 a3 a6 ' + mate)))
  const white = play('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#')
  white.cpuSide = 'white'
  assert.ok(appointment(white))
  white.mode = '2P'
  assert.ok(!appointment(white))
})

test('the table waits for a server result and credits the right player from the black seat', () => {
  const { table, posts } = session()
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const head = '<12> rnbqkbnr pppppppp -------- -------- '
  const tail = ' -1 1 1 1 1 0 42 Rival GuestABCD -1 300 0 39 39 299 298 1 none (0:00) '
  game.receive(head + '-------- -------- PPPPPPPP RNBQKBNR W' + tail + 'none 0 0')
  game.receive(head + '----P--- -------- PPPP-PPP RNBQKBNR B' + tail + 'e4 0 0')
  table.follow(game)
  assert.equal(posts.length, 0)
  game.receive('{Game 42 (Rival vs. GuestABCD) Rival resigns} 0-1')
  table.follow(game)
  table.follow(game)
  assert.equal(posts.length, 1)
  assert.equal(table.entries[0].score, '0-1')
  assert.match(table.score, /You 1\s+Rival 0.*1\/5/)
})

test('quiet settings and local seat survive reload while partial older cookies inherit defaults', () => {
  const prefs = {
    ...defaults,
    localMode: 'CPU',
    cpuSide: 'white',
    intro: false,
    music: false,
    motion: false,
    ticks: false,
    commentary: false,
    record: false,
    markers: false,
    both: true,
    info: true,
  } as const
  assert.deepEqual(readPreferences('other=value; ' + preferenceCookie(prefs)), prefs)
  const older = { flip: true, depth: 9, localMode: 'CPU', cpuSide: 'grey', music: 'yes', commentary: 0, alien: true }
  assert.deepEqual(readPreferences('rook-crown=' + encodeURIComponent(JSON.stringify(older))), {
    ...defaults,
    flip: true,
    localMode: 'CPU',
  })
  assert.deepEqual(readPreferences('rook-crown=null'), defaults)
})
