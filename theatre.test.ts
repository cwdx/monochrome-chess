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
import { Scene } from './scene.ts'
import { Table } from './table.ts'
import { courtTitles } from './vizier.ts'

function mate() {
  const g = new Game()
  g.mode = '2P'
  for (const san of 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#'.split(' ')) {
    const m = parseSan(g.pos, san)
    assert.ok(m && 'from' in m && g.play(m))
  }
  return g
}

test('the gallery has exactly one legal, seekable encounter per pairing', () => {
  const names = new Set<string>()
  const pairs = new Set<string>()
  const scene = new Scene()
  for (let i = 0; i < pairCount; i++) {
    const { game, title } = encounter(i)
    const move = game.history[0]
    const clip = sequence(move, true)
    assert.ok(clip.duel && clip.victim !== undefined)
    names.add(title)
    pairs.add(clip.actor.piece.role + '/' + move.pos.board.get(clip.victim)!.role)
    game.flip = i % 2 === 1
    const frame = (ms: number) => scene.paint(game, false, clip, ms).bits.slice()
    const impact = frame(clip.travel + 560)
    assert.notDeepEqual(impact, frame(clip.travel + 480))
    assert.deepEqual(frame(clip.duration), scene.paint(game).bits)
    assert.deepEqual(frame(clip.travel + 560), impact)
    assert.equal(
      impact.some((c) => c > 1),
      false
    )
  }
  assert.equal(names.size, 30)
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

test('quiet previews stay still and let a visitor inspect all opponents without playing a game', () => {
  const t = new Table()
  t.prefs.motion = t.prefs.commentary = false
  t.touch = true
  t.post = () => assert.fail('quiet preview emitted a sound')
  const g = new Game()
  const preview = new Replay(g, t, true, true)
  assert.ok(preview.done)
  assert.match(preview.heading, /1\/30 +Pawn takes pawn$/)
  preview.key('left')
  assert.match(preview.heading, /30\/30 +King takes queen$/)
  preview.key('down')
  assert.match(preview.heading, /5\/30 +Pawn takes queen$/)
  const show = (now: number) => {
    const buf = new Uint8Array(344 * 728 * 4)
    preview.paint(buf, 344, 728, now)
    return buf
  }
  const first = show(0)
  assert.deepEqual(show(5000), first)
  preview.key('up')
  assert.notDeepEqual(show(6000), first)
  assert.equal(g.history.length, 0)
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
  const movie = Buffer.from(film(hash))
  assert.equal(movie.toString('ascii', 0, 6), 'GIF89a')
  assert.equal(movie.readUInt16LE(6), 640)
  assert.equal(movie.readUInt16LE(8), 432)
  assert.equal(movie.at(-1), 59)
  assert.equal(movie.includes('NETSCAPE'), false)
  let i = 19,
    frames = 0
  while (movie[i] === 33) {
    assert.equal(movie[i + 8], 44)
    i += 19
    while (movie[i]) i += movie[i] + 1
    frames++
    i++
  }
  assert.equal(i, movie.length - 1)
  assert.equal(frames, Math.ceil(finish(mate()).duration / 100) + 1)
})

test('appointments come from saved games and the existing secret stays hidden', () => {
  const saved = { ...entry(mate()), star: true }
  assert.ok(courtTitles([saved], false).includes('Royal Archivist'))
  assert.ok(!courtTitles([], false).includes('Royal Archivist'))
  assert.ok(!courtTitles([saved], false).includes('Groom of the Stool'))
  assert.ok(courtTitles([saved], true).includes('Groom of the Stool'))
})
