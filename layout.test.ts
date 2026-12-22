import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSan } from 'chessops/san'
import { Game } from './game.ts'
import { arrange, fitImage, paired } from './layout.ts'
import { FicsGame } from './fics-game.ts'
import { MenuBar, menus } from './menu.ts'
import { Surface } from './ink.ts'
import { center, flatCenter, flatHit, hit } from './projection.ts'

test('Classic and folded layouts fit the screen and every square can be reached', () => {
  for (const [width, height] of [
    [512, 342],
    [344, 882],
    [768, 919],
    [882, 344],
    [280, 1344],
    [1400, 260],
  ]) {
    const view = { width, height }
    for (const desk of [false, true])
      for (const mode of ['flat', 'court', 'both']) {
        const flat = mode === 'flat'
        const frame = mode === 'both' ? paired(view, desk) : arrange(view, flat, desk)
        const image = fitImage(view, frame)
        assert.ok(image.x >= -1e-6 && image.y >= -1e-6)
        assert.equal(!!frame.desk, desk)
        assert.equal(!!frame.second, mode === 'both')
        if (width === 512 && !desk && !frame.second) assert.deepEqual(frame.board, view)
        for (const area of [{ x: 0, y: 0, ...frame.board }, frame.second, frame.desk, frame.record]) {
          if (!area) continue
          assert.ok(
            area.x >= 0 && area.y >= 0 && area.x + area.width <= frame.width && area.y + area.height <= frame.height
          )
          if (area === frame.desk || area === frame.record) continue
          const diagram: boolean = flat || area === frame.second
          for (let sq = 0; sq < 64; sq++) {
            const { x, y }: { x: number; y: number } = diagram
              ? flatCenter(sq, area.width, area.height)
              : center(sq, area)
            assert.ok(x >= 0 && x < area.width && y >= 20 && y < area.height)
            assert.equal(diagram ? flatHit(x, y, area.width, area.height) : hit(x, y, area), sq)
          }
        }
      }
  }
})

test('folded live menus keep network actions and clocks in reach', () => {
  const g = new FicsGame()
  const menu = new MenuBar()
  const commands = () =>
    menus(g, 320, menu.table, false)
      .built.find((m) => m.title === 'Game')!
      .items.map(([, key]) => key)
  g.phase = 'playing'
  for (const action of ['draw', 'r', 'players', 'a']) assert.ok(commands().includes(action))
  g.phase = 'watching'
  for (const action of ['stop-watch', 'players', 'a']) assert.ok(commands().includes(action))
  const clocks = { white: '0:03.4', black: '0:08.3', ticking: true, turn: 'white' } as const
  menu.draw(new Surface(320, 320), g, new Date(), false, clocks)
  assert.equal(menu.pointer(g, menu.deskLeft - 76, 9, 'press'), 'g')
  assert.equal(menu.pointer(g, menu.deskLeft + 8, 9, 'press'), 'desk')
})

test('a lifted finger on the extra touch area does not select the first menu item', () => {
  for (const y of [10, 22, 31]) {
    const g = new FicsGame()
    g.phase = 'idle'
    const menu = new MenuBar()
    const screen = new Surface(320, 322)
    menu.table.touch = true
    const draw = () => menu.draw(screen, g, new Date(), false)
    draw()
    menu.pointer(g, 45, y, 'press')
    draw()
    assert.equal(menu.pointer(g, 45, y, 'release'), '')
    assert.ok(menu.open >= 0)
    menu.pointer(g, 45, 31, 'press')
    assert.equal(menu.pointer(g, 45, 31, 'release'), 'local')
  }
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
