import assert from 'node:assert/strict'
import test from 'node:test'
import { FicsGame } from './fics-game.ts'
import { Surface } from './ink.ts'
import { OpenGames } from './open-games.ts'
import { RecordPanel } from './record.ts'
import { Table } from './table.ts'

function session() {
  const game = new FicsGame()
  const sent: string[] = []
  game.send = (cmd) => sent.push(cmd)
  game.guest = 'GuestABCD'
  game.ready()
  return { game, sent }
}

const row = '42 1820P Scout 2150 Earl [ sr 60 10] 58:23 - 51:40 (38-37) W: 8'
const position =
  '<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 42 Scout Earl 0 60 10 39 39 180 180 1 none (0:00) none 0 0'

test('both player lines select the same game after paging on a small screen', () => {
  for (const y of [103, 117]) {
    const { game, sent } = session()
    game.listGames()
    game.receiveBatch([row.replace('42', '40'), row.replace('42', '41'), row, '3 games displayed'])
    const list = new OpenGames()
    const screen = new Surface(320, 242)
    list.draw(screen, game, true)
    list.command(game, 'right', true)
    list.draw(screen, game, true)
    list.pointer(120, y, 'press')
    assert.equal(list.pointer(120, y, 'release'), 'select')
    list.command(game, 'enter', true)
    assert.equal(sent.at(-1), 'observe 42')
  }
})

test('both player ratings and the game type reach the watch list and record, including narrow layouts', () => {
  const render = (gameRow: string) => {
    const { game } = session()
    game.listGames()
    game.receiveBatch([gameRow, '1 game displayed'])
    const list = new Surface(320, 242)
    new OpenGames().draw(list, game, true)
    assert.ok(game.watch(game.games![0]))
    game.receive(position)
    const panels = [
      [128, 432],
      [320, 322],
      [422, 480],
      [640, 32],
    ].map(([w, h]) => {
      const panel = new RecordPanel(w, h)
      panel.paint(game, new Table())
      const y = h < 74 ? 15 : 42
      panel.pointer(80, y, 'press')
      assert.equal(panel.pointer(80, y, 'release'), 'info')
      return panel
    })
    const images = [list, ...panels].map(s => s.bits.slice())
    game.stopWatching()
    panels[0].paint(game, new Table())
    panels[0].pointer(80, 42, 'press')
    assert.equal(panels[0].pointer(80, 42, 'release'), undefined)
    return images
  }
  const base = render(row)
  for (const updated of [row.replace('1820P', '1830P'), row.replace('2150', '----'), row.replace('sr', 'su')]) {
    render(updated).forEach((s, i) =>
      assert.ok(
        s.some((bit, j) => bit !== base[i][j]),
        updated
      )
    )
  }
})

test('an open offer displays the server rating, including a provisional suffix', () => {
  const draw = (rating: string) => {
    const { game } = session()
    game.receiveBatch(['<sc>', '<s> 7 w=Rival ti=00 rt=' + rating + ' t=2 i=1 r=u tp=lightning'])
    const screen = new Surface(320, 242)
    new OpenGames().draw(screen, game, false)
    return screen.bits
  }
  const established = draw('1520')
  assert.ok(draw('1520P').some((bit, i) => bit !== established[i]))
})
