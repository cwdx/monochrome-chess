import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSan } from 'chessops/san'
import { Game, moves } from './game.ts'
import { Engine, playerSkill, turningPoint, continuation } from './engine.ts'
import { nativeEngine } from './native-engine.ts'
import { Table } from './table.ts'
import { FicsGame } from './fics-game.ts'
import { alternatives, entry, importPGN, loadGame, readEntries, exportPGN, notesFor } from './library.ts'
import { Desk } from './companion/desk.ts'
import { Study, lessonsByOpening, mateInOne, puzzles } from './companion/study.ts'
import { drill, firstMove, markAttempt } from './companion/drills.ts'

function play(g: Game, line: string) {
  for (const san of line.split(' ')) {
    const move = parseSan(g.pos, san)
    assert.ok(move && 'from' in move && g.play(move), san)
  }
}
function fixture() {
  const g = new Game()
  g.mode = '2P'
  const table = new Table()
  const desk = new Desk({
    game: () => g,
    table,
    native: true,
    draw() {},
    sync() {},
    post() {},
    mode() {},
    command() {},
  })
  desk.toggle(true)
  return { g, table, desk }
}

test('threefold may be claimed by announcing a move without committing it, fivefold is automatic', () => {
  const { g, desk } = fixture()
  const cycle = 'Nf3 Nf6 Ng1 Ng8'
  play(g, cycle + ' Nf3 Nf6 Ng1')
  assert.equal(g.claimReason(), undefined)
  desk.submit('claim draw Ng8')
  assert.equal(g.history.length, 7)
  assert.equal(g.result()?.detail, 'Threefold repetition')
  g.reset()
  for (let i = 0; i < 4; i++) play(g, cycle)
  assert.equal(g.result()?.detail, 'Fivefold repetition')
  g.reset()
  g.pos.halfmoves = 99
  play(g, 'Nf3')
  assert.equal(g.status(), undefined)
  assert.equal(g.claimReason(), 'Fifty-move rule')
  g.pos.halfmoves = 149
  play(g, 'Nf6')
  assert.equal(g.result()?.detail, 'Seventy-five-move rule')
})

test('a local clock charges elapsed time once, survives a reload and cannot accept moves after flag fall', (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const { g, desk } = fixture()
  desk.submit('clock 3+2')
  now += 10000
  assert.equal(g.clocks()?.white, '3:00')
  play(g, 'e4')
  assert.equal(g.clocks()?.white, '3:02')
  now += 3500
  play(g, 'e5')
  assert.equal(g.clocks()?.black, '2:59')
  g.undo()
  assert.equal(g.clocks()?.black, '2:57')
  const saved = g.saveClock()!
  g.restoreClock({ ...saved, running: Date.now() - 10000 })
  assert.equal(g.clocks()?.black, '2:47')
  now += 180000
  assert.equal(g.result()?.title, 'White wins')
  assert.equal(g.play({ from: 52, to: 36 }), false)
  g.reset()
  assert.equal(g.clocks()?.ticking, false)
  const server = new FicsGame()
  server.setClock('3+2')
  assert.equal(server.timeControl, undefined)
})

test('two notes, main line and nested variations round trip and a new branch stays independent', () => {
  const pgn = '1. e4 {Alpha} (1. d4 d5 (1... Nf6) 2. c4) e5 2. Nf3 {Beta} Nc6 *'
  const { table } = fixture()
  const game = loadGame(importPGN(pgn)!)!
  table.annotation(game, 2, 'Gamma')
  assert.equal(table.variation(game, 2, ['Bc4', 'Nf6']), true)
  assert.equal(table.variation(game, 2, ['Qh8']), false)
  const stored = readEntries(JSON.parse(JSON.stringify(table.entries)))[0]
  const text = exportPGN(stored)
  assert.match(text, /Nf6/)
  assert.match(text, /d5 \(\s*1\.\.\. Nf6\s*\)/)
  const item = importPGN(text)!
  assert.deepEqual(notesFor(item), { 1: 'Alpha', 2: 'Gamma', 3: 'Beta' })
  assert.deepEqual(alternatives(item, 2), [['Bc4', 'Nf6']])
  assert.deepEqual(item.board.moves, entry(game).board.moves)
  assert.equal(importPGN('1. e4 (1. e5) e5 *'), undefined)
})

test('a stopped search keeps the last proven line and a weaker opponent can still pick a different move', async () => {
  const e = new Engine((line) => ({
    close() {},
    send(cmd) {
      if (cmd === 'uci') line('uciok')
      if (!cmd.startsWith('go ')) return
      line('info depth 7 seldepth 9 multipv 1 score cp 52 nodes 1000 pv e2e4 e7e5')
      line('info depth 8 seldepth 9 multipv 1 score cp 80 upperbound nodes 1200 pv d2d4')
      line('bestmove d2d4')
    },
  }))
  const g = new Game()
  assert.deepEqual((await e.search(g.pos))?.line, ['e4', 'e5'])
  assert.deepEqual((await e.search(g.pos, { skill: 5 }))?.line, ['d4'])
  assert.equal(continuation(g.pos, ['e2e4', 'e7e4']), undefined)
  assert.ok(playerSkill(2, ['1-0'], 'white') > playerSkill(2, ['0-1'], 'white'))
  e.close()
})

test('the bundled engine finds a real retry, can review the next game and stops on request', async () => {
  const e = new Engine(nativeEngine)
  const signal = new AbortController()
  try {
    for (const san of ['f3 e5 g4 Qh4#', 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#']) {
      const g = new Game()
      play(g, san)
      const point = await turningPoint(e, g, signal.signal)
      assert.ok(point)
      assert.equal(point.index, g.history.length - 2)
      assert.notEqual(point.best.line[0], g.history[point.index].san)
      assert.equal(point.scores.length, g.history.length + 1)
      const practice = drill(g, point.index, point.best.line, 'Try again.')!
      play(practice.game, point.best.line[0])
      assert.equal(markAttempt(practice), true)
      assert.ok(g.pos.isCheckmate())
    }
    const pending = e.search(new Game().pos, { nodes: 10000000, signal: signal.signal })
    await Promise.resolve()
    signal.abort()
    assert.equal(await pending, undefined)
  } finally {
    e.close()
  }
})

test('all 90 longer exercises admit a winning move against every legal defence', () => {
  let count = 0
  for (let i = 0; i < puzzles.length; i++) {
    if (!puzzles[i].startsWith('2:')) continue
    const puzzle = new Study('Puzzle', new Game(), i)
    const answer = firstMove(puzzle.game)
    assert.ok(answer)
    play(puzzle.game, answer)
    for (const reply of moves(puzzle.game.pos)) {
      const p = puzzle.game.pos.clone()
      p.play(reply)
      assert.ok(mateInOne(p))
    }
    assert.ok(markAttempt(puzzle))
    play(puzzle.game, mateInOne(puzzle.game.pos)!.san)
    assert.ok(markAttempt(puzzle))
    assert.ok(puzzle.solved)
    count++
  }
  assert.equal(count, 90)
})

test('repertoire drills either side, rejects a different line and leaves the actual game alone', () => {
  const { g, desk, table } = fixture()
  play(g, 'e4 e5 Nf3 Nc6 Bc4 Bc5')
  table.entries = [{ ...entry(g), star: true }]
  desk.submit('repertoire')
  desk.action('train:black')
  desk.submit('c5')
  assert.equal(desk.board.history.length, 1)
  desk.submit('e5')
  assert.equal(desk.board.history.at(-1)?.san, 'Nf3')
  desk.submit('Nc6')
  desk.submit('Bc5')
  assert.equal(desk.study?.solved, true)
  assert.equal(g.history.length, 6)
  desk.action('lessons')
  desk.draw(370)
  for (let i = 0; i < lessonsByOpening.length; i++) {
    desk.action('lesson:' + i)
    assert.equal(desk.study?.lesson, lessonsByOpening[i])
  }
})

test('watching and playing never call the engine', () => {
  let starts = 0
  const { desk } = fixture()
  desk.port.engine = new Engine(() => {
    starts++
    throw new Error()
  })
  const f = new FicsGame()
  desk.port.game = () => f
  for (const phase of ['playing', 'watching'] as const) {
    f.phase = phase
    desk.changed()
    for (const cmd of ['hint', 'analyse', 'turning point', 'retry', 'practice']) desk.submit(cmd)
    assert.equal(desk.study, undefined)
  }
  assert.equal(starts, 0)
})
