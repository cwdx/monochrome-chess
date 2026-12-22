import assert from 'node:assert/strict'
import test from 'node:test'
import { widthOf } from 'tui'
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
