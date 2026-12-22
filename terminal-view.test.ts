import assert from 'node:assert/strict'
import test from 'node:test'
import { createTestApp } from 'tui'
import { options } from './app.ts'
import { Desk } from './companion/desk.ts'
import { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'
import { Table } from './table.ts'
import { TerminalView } from './terminal-view.ts'

function terminal(game = new Game(), graphics = false, intro = false, force = false) {
  const table = new Table()
  game.mode = game instanceof FicsGame ? 'FICS' : '2P'
  game.flat = true
  if (intro) table.opening = 'wait'
  const events: string[] = []
  table.post = (a) => events.push(a.type === 'intro' ? a.event : a.type)
  const desk: Desk = new Desk({
    game: () => game,
    native: true,
    draw: () => opts.invalidate(),
    mode: () => {},
    post: () => {},
    command: (key) => opts.invoke(key),
    sync: (before) => opts.sync(before, true),
  })
  const view = (table.native = new TerminalView(table, game, desk, force))
  const opts = options(
    game,
    undefined,
    undefined,
    () => desk.changed(),
    () => {},
    desk,
    undefined,
    table
  )
  const app = createTestApp({ ...opts, graphics, columns: 80, rows: 24, cellSize: { width: 9, height: 18 } })
  const screen = () => app.screen().join('\n')
  return { app, game, table, desk, view, screen, opts, events }
}

test('plain terminal splash starts the intro, Escape skips, keyboard moves and Vizier commands share the board', () => {
  const { app, game, screen, events } = terminal(new Game(), false, true)
  assert.match(screen(), /Starts in 2s/)
  app.advance(2100)
  assert.match(screen(), /Any key skips/)
  app.press('escape')
  assert.match(screen(), /White to move/)
  assert.deepEqual(
    events.filter((x) => x !== 'modal'),
    ['ready', 'play', 'skip']
  )
  app.input('\r\x1b[A\x1b[A\r')
  assert.equal(game.history.at(-1)?.san, 'e4')
  app.input('/e5\r')
  assert.equal(game.history.at(-1)?.san, 'e5')
  app.input('both boards\r')
  app.press('escape')
  for (const [columns, rows] of [
    [40, 16],
    [80, 24],
    [50, 32],
    [120, 36],
  ]) {
    app.resize(columns, rows)
    const output = screen()
    assert.doesNotMatch(output, /Enlarge board/)
    assert.equal(
      output
        .split('\n')
        .filter((row) => /^\s*8 /.test(row))
        .reduce((n, row) => n + (row.match(/r/g)?.length ?? 0), 0),
      4
    )
  }
  assert.equal(app.graphics(), '')
})

test('the menu survives switching to and from graphics, and --text always wins', () => {
  const { app, screen } = terminal(new Game(), true)
  assert.match(app.graphics(), /a=t,f=32/)
  app.press('tab')
  assert.match(screen(), /\[Game\]/)
  app.press('escape')
  assert.match(app.graphics(), /a=t,f=32/)
  const forced = terminal(new Game(), true, false, true)
  assert.match(forced.screen(), /White to move/)
  assert.equal(forced.app.graphics(), '')
})

test('click-to-move, replay and typed notes never leak into another control', () => {
  const { app, game, screen, opts, view } = terminal()
  const rows = app.screen()
  const y = rows.findIndex((l) => l.trimStart().startsWith('2 '))
  const x = Array.from(rows[y].matchAll(/P/g))[4].index!
  app.click(x, y)
  assert.equal(game.selected, 12)
  app.click(x, y - 4)
  assert.equal(game.history.at(-1)?.san, 'e4')
  opts.invoke('replay')
  app.advance(2500)
  assert.match(screen(), /Replay/)
  app.press('escape')
  let value = ''
  view.prompt('A note', (s) => {
    value = s
  })
  app.input('quick\r')
  assert.equal(value, 'quick')
  assert.equal(game.history.length, 1)
})

test('native account -> watch -> clocks -> stop stays keyboard accessible without a GUI', () => {
  const g = new FicsGame()
  const out: string[] = []
  g.send = (l) => out.push(l)
  g.guest = 'Knight'
  g.registered = true
  g.ready()
  g.receiveBatch(['Finger of Knight:', 'Blitz 1260 350.0 2 2 0 4'])
  const { app, screen, opts } = terminal(g)
  app.press('a')
  assert.match(screen(), /Blitz\s+1260/)
  app.press('g')
  app.press('w')
  assert.equal(out.at(-1), 'games /bls')
  g.receiveBatch(['42 1586 Earl 1999 Duke [ br 3 2] 2:00 - 1:43 (39-39) W: 1', '1 game displayed.'])
  opts.sync(undefined)
  app.press('down')
  app.press('enter')
  assert.equal(out.at(-1), 'observe 42')
  g.receiveBatch([
    '<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 42 Earl Duke 0 3 2 39 39 120 103 1 none (0:00) none 0 0',
  ])
  opts.sync(undefined)
  assert.match(screen(), /Watching #42/)
  assert.match(screen(), /1586\s+2:00/)
  app.press('w')
  assert.ok(out.includes('unobserve 42'))
  assert.ok(!out.some((l) => /^(seek |play |match )/.test(l)))
})
