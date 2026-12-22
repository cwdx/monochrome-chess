import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { isNormal } from 'chessops/types'
import { parseUci } from 'chessops/util'
import { createTestApp } from 'tui'
import { sequence } from './animation.ts'
import { options } from './app.ts'
import { Game } from './game.ts'
import { K, P, Surface, TWILL } from './ink.ts'
import { introDuration, paintIntro, paintIntroRGBA, skipIntroAt, splashDuration } from './intro.ts'
import { introRate, introSamples, playIntroAudio, prepareIntroAudio } from './intro-audio.ts'
import { Scene } from './scene.ts'
import { Table } from './table.ts'

test('the title starts once on its own and replay goes straight to the first beat', () => {
  const game = new Game()
  const table = new Table()
  const events: string[] = []
  table.opening = 'wait'
  table.post = (action) => {
    if (action.type === 'intro') events.push(action.event)
  }
  const opts = options(game, undefined, undefined, undefined, undefined, undefined, undefined, table)
  const app = createTestApp({ ...opts, columns: 80, rows: 27, graphics: true })
  app.advance(splashDuration - 1)
  assert.deepEqual(events, ['ready'])
  app.advance(1)
  assert.deepEqual(events, ['ready', 'play'])
  app.advance(introDuration)
  assert.deepEqual(events, ['ready', 'play', 'done'])
  opts.invoke('intro')
  app.settle()
  app.press('space')
  app.advance(introDuration)
  assert.deepEqual(events, ['ready', 'play', 'done', 'play', 'skip'])
  assert.equal(game.history.length, 0)
})

test('the splash and show are seekable monochrome images in portrait and landscape', () => {
  for (const [width, height] of [
    [418, 720],
    [640, 432],
  ]) {
    const frame = new Surface(width, height)
    // Exercise the byte path with an unaligned crop as well as the packed RGBA path.
    const offset = width === 418 ? 1 : 0
    const actual = new Uint8Array(width * height * 4 + offset).subarray(offset)
    const expected = new Uint8Array(actual.length)
    for (const t of [-1, 1450, 3500, introDuration]) {
      frame.bits.fill(P)
      actual.fill(255)
      paintIntro(frame, t)
      paintIntroRGBA(actual, width, height, t)
      assert.ok(frame.bits.every((pixel) => pixel === K || pixel === P))
      assert.equal(frame.bits.includes(K), t < introDuration)
      frame.rgba(expected)
      assert.deepEqual(actual, expected)
    }
    paintIntro(frame, -1)
    const splash = frame.bits.slice()
    paintIntro(frame, 0)
    assert.notDeepEqual(frame.bits, splash)
    paintIntro(frame, -1)
    assert.deepEqual(frame.bits, splash)
  }
})

test('the title counts down and Skip stays in place throughout the show', () => {
  const still = new Surface(512, 342)
  const running = new Surface(512, 342)
  const next = new Surface(512, 342)
  paintIntro(still, -splashDuration)
  paintIntro(next, -1000)
  paintIntro(running, 2500)
  assert.notDeepEqual(still.bits, next.bits)
  assert.deepEqual(still.bits.slice(0, 295 * 512), running.bits.slice(0, 295 * 512))
  assert.deepEqual(still.bits.slice(327 * 512), running.bits.slice(327 * 512))
  const row = (s: Surface) => s.bits.subarray(301 * 512, 302 * 512)
  assert.ok(
    row(still)
      .slice(287, 347)
      .every((pixel) => pixel === K)
  )
  assert.deepEqual(row(still).slice(287, 347), row(running).slice(287, 347))
  assert.notDeepEqual(row(still).slice(169, 259), row(running).slice(169, 259))
  // A finger can land just above or below the visible Skip outline.
  assert.ok(skipIntroAt(272, 289, 512, 342))
  assert.ok(skipIntroAt(361, 332, 512, 342))
  assert.ok(!skipIntroAt(268, 311, 512, 342))
  assert.ok(!skipIntroAt(317, 270, 512, 342))
})

test('Skip tracks the painted title on a cropped phone, a small window and enlarged displays', () => {
  for (const [width, height, play, skip, y] of [
    [418, 720, 167, 270, 500],
    [390, 844, 156, 253, 554],
    [286, 174, 122, 174, 158],
    [640, 432, 278, 381, 356],
    [1280, 864, 556, 762, 712],
  ]) {
    assert.ok(skipIntroAt(skip, y, width, height))
    assert.ok(!skipIntroAt(play, y, width, height))
    assert.ok(!skipIntroAt(skip, height / 2, width, height))
  }
})

test('the shutters reveal the current board, including changes made during playback', () => {
  const frame = (t: number, c: number) => {
    const s = new Surface(512, 342)
    s.bits.fill(c)
    paintIntro(s, t)
    return s.bits
  }
  const black = frame(3500, K)
  const white = frame(3500, P)
  assert.ok(black.some((c, i) => c === white[i]))
  assert.ok(black.some((c, i) => c !== white[i]))
  assert.ok(frame(introDuration, K).every((c) => c === K))
  assert.ok(frame(introDuration + 1, P).every((c) => c === P))
})

test('the score and foley have independent switches and share one 8-bit track', () => {
  const all = prepareIntroAudio()
  assert.equal(all.length, introRate * 5)
  assert.equal(prepareIntroAudio(), all)
  assert.ok(all.every((sample) => Number.isInteger(sample * 128) && Math.abs(sample) < 1))
  const music = introSamples({ sounds: false })
  const effects = introSamples({ music: false })
  assert.ok(introSamples({ sounds: false, music: false }).every((sample) => sample === 0))
  const shutter = (track: Float32Array) => track.slice(3.3 * introRate, 3.8 * introRate).some(Boolean)
  assert.ok(shutter(effects) && shutter(all))
  assert.ok(!shutter(music))
  assert.ok(music.slice(4 * introRate).some(Boolean))
  assert.ok(!effects.slice(4.3 * introRate).some(Boolean))
})

test('audio joins on the current beat, skips once and never starts after the board appears', (t) => {
  const offsets: number[] = []
  let stops = 0
  const fake = Object.assign(new EventTarget(), {
    state: 'running',
    createBuffer: () => ({ copyToChannel() {} }),
    createBufferSource: () => ({
      start(_when: number, offset: number) {
        offsets.push(offset)
      },
      stop() {
        stops++
      },
      connect() {},
    }),
  })
  const context = fake as unknown as AudioContext
  playIntroAudio(context, 0, { sounds: false, music: false })()
  playIntroAudio(context, 5000)()
  const skip = playIntroAudio(context, 1250)
  skip()
  skip()
  assert.deepEqual(offsets, [1.25])
  assert.equal(stops, 1)
  let now = 0
  t.mock.method(performance, 'now', () => now)
  fake.state = 'suspended'
  const finished = playIntroAudio(context)
  finished(true)
  const resumed = playIntroAudio(context)
  now = 350
  fake.state = 'running'
  fake.dispatchEvent(new Event('statechange'))
  assert.deepEqual(offsets, [1.25, 0.35])
  resumed(true)
  assert.equal(stops, 1, 'let the last chord ring on natural completion')
})

test('the diagonal court screen repeats on an eight pixel grid', () => {
  const s = new Surface(16, 8)
  s.rect(0, 0, 16, 8, TWILL)
  assert.equal(s.bits.filter((c) => c === K).length, 88)
  for (let y = 0; y < 8; y++) assert.deepEqual(s.bits.slice(y * 16, y * 16 + 8), s.bits.slice(y * 16 + 8, y * 16 + 16))
})

test('the bolting horse, flying roof and lost crown settle onto the actual position from either side', () => {
  for (const target of ['n', 'r', 'q']) {
    const game = new Game()
    const pawn = target === 'q'
    const fen = 'k7/8/8/3' + target + '4/' + (pawn ? '4P3/8' : '8/5Q2') + '/8/6K1 w - - 0 1'
    game.pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
    const move = parseUci(pawn ? 'e4d5' : 'f3d5')
    assert.ok(move && isNormal(move) && game.play(move))
    const seq = sequence(game.history.at(-1)!, true)
    assert.ok(seq.duel)
    const scene = new Scene()
    for (const flip of [true, false]) {
      game.flip = flip
      const still = scene.paint(game).bits.slice()
      const impact = scene.paint(game, false, seq, seq.travel + 555).bits.slice()
      assert.notDeepEqual(still, impact)
      assert.deepEqual(scene.paint(game, false, seq, seq.duration).bits, still)
      assert.deepEqual(scene.paint(game, false, seq, seq.travel + 555).bits, impact)
    }
  }
})
