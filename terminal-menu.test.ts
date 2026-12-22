import assert from 'node:assert/strict'
import test from 'node:test'
import { widthOf } from 'tui'
import { Desk } from './companion/desk.ts'
import { FicsGame } from './fics-game.ts'
import { Game } from './game.ts'
import { MenuBar } from './menu.ts'
import { TerminalMenu } from './terminal-menu.ts'

function fixture(game: Game = new Game()) {
  const m = new MenuBar()
  const view = new TerminalMenu(m, game)
  const lines = (cols = 40, rows = 16) => {
    const output = view.lines(cols, rows)!
    assert.ok(output.length <= rows)
    assert.ok(output.every((line) => widthOf(line) <= cols && !/[\p{Cc}\p{Bidi_Control}]/u.test(line)))
    return output
  }
  return { m, view, lines }
}

test('Tab opens the same menus as the bitmap board, including Network and Preferences', () => {
  const { m, view, lines } = fixture()
  assert.equal(view.lines(40, 16), undefined)
  assert.equal(view.key('enter'), undefined)
  assert.equal(view.key('w'), 'watch')
  assert.equal(view.key('tab'), '')
  assert.match(lines()[0], /\[Game\]/)
  for (const key of ['right', 'tab', 'right']) view.key(key)
  assert.match(lines()[0], /\[Net\]/)
  view.key('up')
  assert.match(lines().join('\n'), /> FICS Account/)
  assert.equal(view.key('enter'), 'a')
  assert.equal(m.open, -1)
  view.key('tab')
  view.click(0, lines()[0].indexOf('Edit'))
  assert.equal(view.click(lines().findIndex((s) => s.includes('Preferences'))), 'prefs')
  m.sheet = 'prefs'
  for (let i = 0; i < 10; i++) view.key('down')
  assert.match(lines(32, 8).join('\n'), /> Quiet mode/)
  assert.equal(view.key('enter'), 'quiet')
})

test('confirmation dialogs do not accept by default and keyboard underpromotion works', () => {
  const { m, view, lines } = fixture()
  for (const s of ['new', 'leave', 'resign'] as const) {
    m.sheet = s
    assert.match(lines()[1], /> Cancel/)
    assert.equal(view.key('enter'), 'escape')
    view.key('down')
    assert.equal(view.key('enter'), s === 'new' ? 'confirm' : s)
  }
  m.sheet = 'promote'
  view.key('left')
  assert.equal(view.key('enter'), 'n')
  assert.equal(view.key('r'), 'r')
  m.sheet = 'player'
  view.key('down')
  assert.equal(view.key('enter'), 'black')
  assert.equal(view.key('k'), 'k')
  view.key('down')
  assert.equal(view.key('enter'), 'start-cpu')
})

test('account states show masked-prompt actions or profile statistics, including zeroes', () => {
  const f = new FicsGame()
  const { m, view, lines } = fixture(f)
  m.sheet = 'lobby'
  assert.equal(view.key('a'), 'account')
  assert.equal(view.key('w'), 'watch')
  m.sheet = 'account'
  assert.equal(view.key('enter'), 'login')
  view.key('down')
  assert.equal(view.key('enter'), 'register')
  f.needsLogin = true
  assert.doesNotMatch(lines().join('\n'), /Registration link|Sign in\b/)
  f.needsLogin = false
  f.guest = 'Rival'
  f.registered = true
  f.ready()
  f.receiveBatch(['Statistics for Rival:', 'Lightning 1862P 45.4 10 0 3 13'])
  const body = lines().join('\n')
  assert.match(body, /Lightning\s+1862P\s+10\s+0\s+3/)
  assert.match(body, /Sign out/)
  f.phase = 'playing'
  assert.doesNotMatch(lines().join('\n'), /Sign out/)
})

test('watch and stop watching on a small terminal with both ratings and time control', () => {
  const f = new FicsGame()
  const sent: string[] = []
  f.send = (line) => sent.push(line)
  f.guest = 'GuestABCD'
  f.ready()
  f.listGames()
  const { m, view, lines } = fixture(f)
  m.sheet = 'watch'
  for (let id = 1; id <= 8; id++) f.receive(id + ' 1820P Scout 2150 Earl [ sr 60 10] 58:23 - 51:40 (38-37) W: 8')
  f.receive('8 games displayed')
  const key = (base: string) => m.offers.command(f, view.key(base)!, true)
  key('down')
  key('pagedown')
  const list = lines()
  assert.match(list.join('\n'), /> #5\s+60\+10\s+Standard\s+Rated\n\s+W\s+Scout\s+1820P\n\s+B\s+Earl\s+2150/)
  view.click(list.findIndex((s) => s.includes('Earl')) + 3)
  key('enter')
  assert.equal(sent.at(-1), 'observe 6')
  f.receive(
    '<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 6 Scout Earl 0 60 10 39 39 180 180 1 none (0:00) none 0 0'
  )
  m.close()
  assert.equal(view.key('w'), 'stop-watch')
  m.sheet = 'lobby'
  assert.match(lines().join('\n'), /Stop watching/)
  view.key('down')
  assert.equal(view.key('enter'), 'stop-watch')
})

test('a recycled advertisement id cannot accept another player by keyboard or pointer', () => {
  const f = new FicsGame()
  const sent: string[] = []
  f.send = (line) => sent.push(line)
  f.ready()
  const { m, view, lines } = fixture(f)
  m.sheet = 'offers'
  const offer = '<s> 7 w=Rival ti=00 rt=1520P t=2 i=1 r=u tp=lightning'
  f.receiveBatch(['<sc>', offer])
  m.offers.command(f, view.key('down')!, false)
  const row = lines().findIndex((s) => s.includes('Rival'))
  assert.ok(row > 0)
  f.receiveBatch(['<sr> 7', offer.replace('Rival', 'Later')])
  assert.equal(view.click(row), '')
  m.offers.command(f, view.key('enter')!, false)
  assert.match(lines().join('\n'), /That game was taken/)
  assert.ok(!sent.includes('play 7'))
})

test('library text cannot insert terminal commands or force a line break', () => {
  const g = new Game()
  g.play({ from: 12, to: 28 })
  const { m, view, lines } = fixture(g)
  m.table.annotation(g, 1, '方'.repeat(20) + '\x1b[2J\n\x07')
  m.sheet = 'library'
  assert.match(lines().join('\n'), /方/)
  assert.equal(view.key('enter'), 'open-record')
  m.sheet = 'record'
  assert.equal(view.key('enter'), 'ply:1')
})

test('the result sheet offers a debrief only with an enabled, available Vizier', () => {
  const g = new FicsGame()
  g.phase = 'ended'
  const m = new MenuBar()
  m.sheet = 'result'
  const desk = new Desk({
    game: () => g,
    native: true,
    draw() {},
    mode() {},
    post() {},
    command() {},
    sync() {},
  })
  const view = new TerminalMenu(m, g, desk)
  const screen = () => view.lines(40, 16)!.join('\n')
  assert.doesNotMatch(screen(), /Ask The Vizier/)
  desk.port.eve = 'https://example.org/eve/v1/chess/ask'
  assert.match(screen(), /Ask The Vizier/)
  view.key('down')
  assert.equal(view.key('enter'), 'debrief')
  g.interrupted = true
  assert.doesNotMatch(screen(), /Ask The Vizier/)
})
