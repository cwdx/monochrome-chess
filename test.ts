import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSquare as sq, parseUci } from 'chessops/util'
import { isNormal, ROLES } from 'chessops/types'
import { createTestApp } from 'tui'
import { Game } from './game.ts'
import { options } from './app.ts'
import { sequence, sample } from './animation.ts'
import { center, file, hit, orient, project, row, W, H } from './projection.ts'
import { Scene } from './scene.ts'
import { sprite } from './sprites.ts'
import { CLEAR } from './ink.ts'
import { samples } from './examples.ts'

function play(game: Game, ...moves: string[]) {
  for (const uci of moves) {
    const move = parseUci(uci)
    assert.ok(move && isNormal(move) && game.play(move), uci)
  }
  return game.history.at(-1)!
}

test('projection and picking are exact inverses up to all four edges, from both sides', () => {
  for (const flipped of [false, true])
    for (let i = 0; i < 64; i++) {
      const s = orient(i, flipped)
      for (const u of [0.001, 0.5, 0.999])
        for (const v of [0.001, 0.5, 0.999]) {
          const { x, y } = project(file(s) + u, row(s) + v)
          assert.equal(hit(x, y), s)
          assert.equal(orient(hit(x, y)!, flipped), i)
        }
    }
  for (const [u, v] of [
    [-0.01, 5],
    [4, -0.01],
    [8.01, 5],
    [3, 8.01],
  ]) {
    const p = project(u, v)
    assert.equal(hit(p.x, p.y), undefined)
  }
})

test('standing feet follow the center of the file and their shadows stay on the square', () => {
  const game = new Game()
  const scene = new Scene()
  const pieces = [...game.pos.board]
  game.pos.board.clear()
  const empty = scene.paint(game).bits.slice()
  for (const flip of [false, true]) {
    game.flip = flip
    for (const [sq, piece] of pieces) {
      // Render in isolation so the rank in front cannot hide the feet.
      game.pos.board.set(sq, piece)
      scene.paint(game)
      game.pos.board.take(sq)
      const cell = orient(sq, flip)
      const bottom = Math.floor(scene.ids.lastIndexOf(sq) / W)
      const a = project(file(cell) + 0.5, row(cell))
      const b = project(file(cell) + 0.5, row(cell) + 1)
      const mid = a.x + ((bottom - a.y) / (b.y - a.y)) * (b.x - a.x)
      assert.equal(hit(Math.round(mid), bottom), cell)
      // Measure the contact patch, including both pairs of hooves.
      let left = W,
        right = -1
      for (let i = (bottom - 4) * W; i < (bottom + 1) * W; i++) {
        if (scene.ids[i] !== sq) continue
        left = Math.min(left, i % W)
        right = Math.max(right, i % W)
      }
      assert.ok(Math.abs((left + right) / 2 - mid) <= 1.5, piece.role + ' on ' + cell)
      // Only the shadow can darken the ground outside the pickable sprite.
      for (let i = 0; i < scene.bits.length; i++) {
        if (scene.ids[i] < 0 && scene.bits[i] < empty[i]) assert.equal(hit(i % W, Math.floor(i / W)), cell)
      }
    }
  }
})

test('the two liveries stay distinct in one bit on near and distant ranks', () => {
  const g = new Game()
  g.pos.board.clear()
  const scene = new Scene()
  for (const role of ROLES)
    for (const cell of [sq('d1'), sq('e4'), sq('d8')]) {
      for (const back of [true, false]) {
        const paper = (color: 'white' | 'black') => {
          g.flip = back !== (color === 'white')
          const square = orient(cell, g.flip)
          g.pos.board.set(square, { color, role })
          scene.paint(g)
          g.pos.board.take(square)
          let lit = 0,
            area = 0
          for (let i = 0; i < scene.ids.length; i++) {
            if (scene.ids[i] !== square) continue
            const value = scene.bits[i]
            assert.ok(value === 0 || value === 1)
            lit += value
            area++
          }
          return lit / area
        }
        // Compare visible figure pixels only, excluding the floor and shadow.
        const light = paper('white'),
          dark = paper('black')
        assert.ok(light - dark > 0.12, [role, cell, back, light, dark].join(' '))
      }
    }
})

test('every step and strike has space around it for its one-pixel outline', () => {
  for (const role of ROLES)
    for (const back of [false, true])
      for (const black of [false, true]) {
        const phases = [0, 0.25, 0.5, 0.75, 1]
        for (const strike of back ? [0] : phases) {
          for (const step of strike ? [0] : [-1, -0.5, 0, 0.5, 1]) {
            const poses =
              role === 'rook'
                ? (strike ? [1] : phases).map((awake) => ({ awake }))
                : role === 'pawn'
                  ? [{ profile: true }, { profile: false }]
                  : [{}]
            for (const pose of poses) {
              const { bits, width } = sprite(role, { back, black, step, strike, ...pose })
              for (let i = 0; i < bits.length; i++) {
                if (bits[i] === CLEAR) continue
                const x = i % width,
                  y = Math.floor(i / width)
                if (x < 2 || x > 92 || y < 1 || y > 100) assert.fail(role + ' at ' + [x, y, step, strike])
              }
            }
          }
        }
      }
})

test('motion clocks can seek or replay through approach, attack, fall and arrival', () => {
  const game = new Game()
  const capture = play(game, 'e2e4', 'd7d5', 'e4d5')
  const seq = sequence(capture, true)
  assert.equal(seq.victim, sq('d5'))
  const t = seq.travel
  const at = (elapsed: number) => sample(seq, t + elapsed)
  assert.deepEqual(
    [-1, 0, 220, 390, 770, 1050].map((ms) => at(ms).phase),
    ['walk', 'windup', 'attack', 'impact', 'settle', 'done'],
  )
  assert.equal(at(390).strike, 1)
  assert.equal(at(390).fall, 0)
  assert.equal(at(770).fall, 1)
  assert.equal(at(1050).settle, 1)
  assert.equal(sample(sequence(capture, false), t).phase, 'done')
  const s = new Scene()
  const a = s.paint(game, false, seq, t + 360).bits.slice()
  const done = s.paint(game, false, seq, seq.duration).bits.slice()
  assert.deepEqual(done, s.paint(game).bits)
  assert.notDeepEqual(done, a)
  assert.deepEqual(s.paint(game, false, seq, t + 360).bits, a)
})

test('rook unfolds before travel, stays awake at impact and returns to stone on arrival', () => {
  const g = new Game()
  g.pos = Chess.fromSetup(parseFen('k7/8/8/3p4/8/8/3R4/6K1 w - - 0 1').unwrap()).unwrap()
  const capture = play(g, 'd2d5')
  const seq = sequence(capture, true)
  const { travel, duration } = seq
  const at = (elapsed: number) => sample(seq, elapsed)
  assert.equal(at(100).progress, 0)
  assert.deepEqual(
    [0, 100, 200, travel, travel + 390, duration - 100, duration].map((ms) => at(ms).awake),
    [0, 0.5, 1, 1, 1, 0.5, 0],
  )
  assert.ok(at(travel - 100).progress < 1)
  assert.equal(at(travel).progress, 1)
  const flat = sequence(capture, true, true)
  assert.equal(sample(flat, flat.travel / 2).awake, 0)
})

test('falls, spells and transformations redraw exactly when scrubbed backwards', () => {
  const scene = new Scene()
  for (const [board, from] of samples) {
    const g = new Game()
    g.pos = Chess.fromSetup(parseFen(board + ' w - - 0 1').unwrap()).unwrap()
    const seq = sequence(play(g, from + 'd5'), true)
    const frame = (t: number) => scene.paint(g, false, seq, t).bits.slice()
    const times = [seq.travel + 365, seq.travel + 575, seq.travel + 740]
    const frames = times.map(frame)
    assert.deepEqual(frame(seq.duration), scene.paint(g).bits)
    for (let i = times.length - 1; i >= 0; i--) {
      assert.ok(frames[i].every((n) => n === 0 || n === 1))
      assert.deepEqual(frame(times[i]), frames[i])
      assert.notDeepEqual(frames[i], frames[(i + 1) % times.length])
    }
  }
})

test('knight leap, en passant and both castling paths', () => {
  const knight = sequence(play(new Game(), 'g1f3'), true)
  assert.equal(sample(knight, knight.travel / 2).leap, 1)
  const ep = sequence(play(new Game(), 'e2e4', 'h7h5', 'e4e5', 'd7d5', 'e5d6'), true)
  assert.equal(ep.victim, sq('d5'))
  assert.equal(ep.actor.to, sq('d6'))
  for (const [end, rook] of [
    ['g1', 'f1'],
    ['c1', 'd1'],
  ] as const) {
    const g = new Game()
    g.pos = Chess.fromSetup(parseFen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1').unwrap()).unwrap()
    const seq = sequence(play(g, 'e1' + end), true)
    assert.equal(seq.actor.to, sq(end))
    assert.equal(seq.rook!.to, sq(rook))
    assert.equal(seq.duel, false)
    assert.equal(sample(seq, seq.travel / 2).awake, 1)
    assert.equal(sample(seq, seq.travel).awake, 0)
  }
})

const fixed = () => new Date(1993, 3, 17, 21, 28)
function terminal(g: Game) {
  const opts = options(g, fixed)
  const app = createTestApp({ ...opts, columns: 80, rows: 27, graphics: true, cellSize: { width: 8, height: 16 } })
  function tap(x: number, y: number) {
    opts.pointer(x, y, 'press')
    opts.pointer(x, y, 'release')
    app.settle()
  }
  return { app, tap, opts }
}

test('the terminal transmits real two-color RGBA through Kitty and stays idle between frames', () => {
  const { app } = terminal(new Game())
  const initial = app.graphics()
  assert.match(initial, /a=t,f=32,s=640,v=432/)
  assert.match(initial, /a=p,U=1,.*c=80,r=27/)
  const data = Buffer.from(Array.from(initial.matchAll(/m=[01];([^\x1b]+)/g), (m) => m[1]).join(''), 'base64')
  assert.equal(data.length, W * H * 4)
  for (let i = 0; i < data.length; i += 4) {
    assert.ok(
      (data[i] === 0 || data[i] === 255) && data[i] === data[i + 1] && data[i] === data[i + 2] && data[i + 3] === 255,
    )
  }
  app.advance(1000)
  assert.equal(app.graphics(), '')
  app.press('enter')
  assert.match(app.graphics(), /a=t,f=32/)
})

test('a press and release on the e2 sprite over e3 selects only, then e4 works', () => {
  const g = new Game()
  const { tap, app } = terminal(g)
  assert.equal(hit(364, 305), sq('e3'))
  tap(364, 305)
  assert.equal(g.selected, sq('e2'))
  assert.equal(g.history.length, 0)
  tap(352, 258)
  assert.equal(g.history[0].san, 'e4')
  app.advance(500)
  assert.equal(g.history.length, 1)
  app.advance(300)
  assert.equal(g.history.length, 2)
  app.press('u')
  app.advance(2000)
  assert.equal(g.history.length, 0)
})

test('settings, flipped drag and keyboard moves work with the same session', () => {
  const g = new Game()
  const { app, opts, tap } = terminal(g)
  tap(130, 10)
  tap(145, 50)
  assert.equal(g.mode, '2P')
  app.press('f')
  for (const [square, action] of [
    ['e2', 'press'],
    ['e4', 'release'],
  ] as const) {
    const p = center(orient(sq(square), true))
    opts.pointer(Math.round(p.x), Math.round(p.y), action)
  }
  app.settle()
  assert.equal(g.history[0].san, 'e4')
  app.advance(1000)
  g.cursor = sq('d7')
  for (const k of ['enter', 'up', 'up', 'enter']) app.press(k)
  assert.equal(g.history[1].san, 'd5')
  app.advance(500)
  app.press('n')
  app.press('enter')
  assert.equal(g.history.length, 0)
})

test('releasing a captured drag beyond the image cannot wrap into another sprite', () => {
  const g = new Game()
  g.mode = '2P'
  play(g, 'e2e4', 'd7d5')
  const { opts, app } = terminal(g)
  const e4 = center(sq('e4'))
  opts.pointer(Math.round(e4.x), Math.round(e4.y), 'press')
  assert.equal(g.selected, sq('e4'))
  opts.pointer(914, 143, 'release')
  app.settle()
  assert.equal(g.history.length, 2)
})
