import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSan } from 'chessops/san'
import { sequence } from './animation.ts'
import { encounter, pairCount } from './examples.ts'
import { film } from './film.ts'
import { gameSheet } from './game-sheet.ts'
import { Game } from './game.ts'
import { entry, finishLink } from './library.ts'
import { finish, Replay } from './replay.ts'
import { Table } from './table.ts'

function mate() {
  const g = new Game()
  g.mode = '2P'
  for (const san of 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#'.split(' ')) {
    const m = parseSan(g.pos, san)
    assert.ok(m && 'from' in m && g.play(m))
  }
  return g
}

test('each gallery pairing starts with a legal capture', () => {
  const pairs = new Set<string>()
  for (let i = 0; i < pairCount; i++) {
    const move = encounter(i).game.history[0]
    const clip = sequence(move, true)
    assert.ok(clip.duel && clip.victim !== undefined)
    pairs.add(clip.actor.piece.role + '/' + move.pos.board.get(clip.victim)!.role)
  }
  assert.equal(pairs.size, 30)
})

test('pause, scrub, quarter speed and flipping leave the original moves and camera intact', () => {
  const g = mate()
  const record = entry(g)
  const table = new Table()
  const replay = new Replay(g, table)
  const output = new Uint8Array(640 * 432 * 4)
  replay.paint(output, 640, 432, 0)
  replay.key('space')
  assert.equal(replay.advance(5000).elapsed, 0)
  replay.key('s')
  replay.key('f')
  replay.key('enter')
  assert.equal(replay.advance(5500).game.flip, true)
  assert.equal(replay.advance(5900).elapsed, 100)
  replay.pointer(488, 389, 'press')
  replay.pointer(162, 389, 'move')
  replay.pointer(162, 389, 'release')
  assert.ok(replay.done)
  replay.key('home')
  assert.equal(replay.textBoard(6100).history.length, 3)
  replay.key('right')
  assert.equal(replay.textBoard(6200).history.length, 4)
  replay.key('left')
  assert.equal(replay.textBoard(6500).history.length, 3)
  replay.key('end')
  assert.ok(replay.textBoard(6700).pos.isCheckmate())
  assert.equal(replay.key('escape'), false)
  assert.equal(g.flip, false)
  assert.deepEqual(entry(g), record)
  assert.equal(finish(g).shots.length, 4)
})

test('the printable score and silent GIF come from a validated mate link', () => {
  const url = 'https://example.org/'
  const hash = finishLink(mate())!
  const html = gameSheet(url + '?private-note' + hash)
  assert.ok(html.includes('href="' + url + hash + '"'))
  assert.match(html, /Qxf7#.+1–0/)
  assert.match(html, /data:image\/gif;base64,R0lGODlh/)
  assert.doesNotMatch(html, /private-note|<script/)
  assert.throws(() => gameSheet('javascript:play()' + hash))
  assert.throws(() => film('#challenge=GuestXXXX,3+2'))
})
