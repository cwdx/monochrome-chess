import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSan } from 'chessops/san'
import { Game } from './game.ts'
import { DeskWindow } from './desktop.ts'
import { arrange, fitImage, paired } from './layout.ts'
import { MenuBar } from './menu.ts'
import { Surface } from './ink.ts'
import { Scene } from './scene.ts'
import { center, flatCell, flatCenter, flatHit, hit } from './projection.ts'

test('Classic uses a native one-bit frame and every man is visible and pickable in both views', () => {
  const view = { width: 512, height: 342 }
  const game = new Game()
  for (const flat of [false, true]) {
    const frame = arrange(view, flat, false)
    assert.deepEqual(frame.board, view)
    const { width, height } = frame.board
    const scene = new Scene(width, height)
    assert.equal(flatCell(width, height), 36)
    game.flat = flat
    for (const flip of [false, true]) {
      game.flip = flip
      scene.paint(game)
      assert.ok(scene.bits.every((bit) => bit === 0 || bit === 1))
      assert.ok(scene.ids.slice(0, width * 20).every((id) => id < 0))
      for (const [sq] of game.pos.board) {
        if (!flat) assert.ok(scene.ids.includes(sq), 'missing piece ' + sq)
      }
      for (let n = 0; n < 64; n++) {
        const { x, y } = flat ? flatCenter(n, width, height) : center(n, view)
        assert.equal(flat ? flatHit(x, y, width, height) : hit(x, y, view), n)
      }
    }
  }
})

test('zooming, sizing and moving the adviser preserve the board and allow docking again', () => {
  const frame = arrange({ width: 1280, height: 864 }, true, true)
  const dock = frame.desk!
  const board = { ...frame.board }
  const win = new DeskWindow(dock)
  win.paint(new Surface(dock.width, dock.height), dock.width - 110)
  function drag(x: number, y: number, dx = 0, dy = 0) {
    assert.equal(win.pointer(frame, x, y, 'press'), true)
    win.pointer(frame, x + dx, y + dy, 'move')
    win.pointer(frame, x + dx, y + dy, 'release')
    assert.deepEqual(frame.board, board)
  }
  assert.equal(win.pointer(frame, dock.x + 14, 10, 'press'), false)
  assert.equal(win.pointer(frame, frame.width - 50, 10, 'press'), false)
  drag(frame.width - 125, 10)
  assert.ok(frame.desk!.width > dock.width)
  drag(16 + dock.width - 125, 40)
  assert.equal(frame.desk, dock)
  drag(frame.width - 7, frame.height - 7, -12, -100)
  assert.equal(frame.desk!.height, dock.height - 100)
  drag(dock.x + 90, 10, -120, 60)
  assert.equal(frame.desk!.x, dock.x - 120)
  assert.equal(frame.desk!.y, 60)
  drag(frame.desk!.x + dock.width - 125, 70)
  assert.equal(frame.desk, dock)
})

test('a dragged dialog brings its close box along, and a slide off cancels', () => {
  const menu = new MenuBar(),
    game = new Game(),
    screen = new Surface(640, 432)
  const paint = () => menu.draw(screen, game, new Date(), false)
  menu.sheet = 'help'
  paint()
  menu.pointer(game, 320, 128, 'press')
  menu.pointer(game, 420, 170, 'move')
  paint()
  assert.equal(menu.pointer(game, 420, 170, 'release'), '')
  menu.pointer(game, 260, 170, 'press')
  assert.equal(menu.pointer(game, 0, 10, 'release'), '')
  menu.pointer(game, 260, 170, 'press')
  assert.equal(menu.pointer(game, 260, 170, 'release'), 'escape')
})

test('44 CSS pixel targets on the folded screen keep adjacent white and black moves distinct', () => {
  const view = { width: 344, height: 728 },
    frame = arrange(view, true, false)
  const { width, height } = frame.board
  const menu = new MenuBar(),
    game = new Game(),
    screen = new Surface(width, height)
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']) {
    const move = parseSan(game.pos, san)!
    assert.ok('from' in move && game.play(move))
  }
  menu.sheet = 'record'
  menu.table.touch = true
  menu.touchSpan = Math.ceil((44 * frame.width) / fitImage(view, frame).width)
  menu.draw(screen, game, new Date(), false)
  function tap(x: number, y: number) {
    menu.pointer(game, x, y, 'press')
    return menu.pointer(game, x, y, 'release')
  }
  const y = 23 + 34 + ((menu.touchSpan - 19) >> 1) + 5
  for (let n = 0; n < 3; n++) {
    for (const offset of [-24, 0, 24]) {
      assert.equal(tap(110, y + n * menu.touchSpan + offset), 'ply:' + (2 * n + 1))
      assert.equal(tap(210, y + n * menu.touchSpan + offset), 'ply:' + (2 * n + 2))
    }
  }
  assert.equal(tap(73, 43), 'escape')
})

test('a half-open tablet gives both boards a comparable playable area', () => {
  for (const desk of [false, true]) {
    const frame = paired({ width: 768, height: 919 }, desk)
    const diagram = frame.second!
    const { size } = center(0, frame.board)
    assert.ok(flatCell(diagram.width, diagram.height) >= 0.9 * size)
  }
})
