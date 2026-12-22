import assert from 'node:assert/strict'
import test from 'node:test'
import { createKeyReader, widthOf } from 'tui'
import { Desk } from './companion/desk.ts'
import { Game } from './game.ts'
import { eveEndpoint, terminalDesk, terminalDeskKey } from './terminal-desk.ts'

test('terminal input, study and opt-in Eve work without browser APIs or terminal escapes', async (t) => {
  const game = new Game()
  game.mode = '2P'
  const desk: Desk = new Desk({
    native: true,
    game: () => game,
    sync: () => desk.changed(),
    draw() {},
    post() {},
    mode() {},
    command() {},
  })
  desk.toggle(true)
  desk.state.focused = true
  const reader = createKeyReader({ escapeDelay: 0 })
  function type(text: string) {
    for (const key of reader.read(text)) terminalDeskKey(desk, key)
  }
  const reply = '\x1b]52;c;test\x07' + ' A line to consider.'.repeat(16)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ reply, panel: 'none', san: '' }))
  type('e4\rc6\x7f5\rreview\r\x1b[D')
  assert.match(terminalDesk(desk, 40, 5)[0], /Review 1\/2 +1\.e4/)
  type('Which move?\r')
  assert.match(desk.message.body, /--eve/)
  assert.equal(fetch.mock.callCount(), 0)
  for (const url of ['http://example.org', 'https://test:secret@example.org', 'https://example.org/?secret'])
    assert.throws(() => eveEndpoint(url))
  desk.port.eve = eveEndpoint('https://example.org')
  await desk.askFromTool('Which reply?')
  assert.equal(fetch.mock.callCount(), 1)
  type('\x1b[200~' + '東京'.repeat(20) + '\r\n\x1b[2J\x1b[201~')
  assert.doesNotMatch(desk.state.draft, /\p{Cc}/u)
  const rows = terminalDesk(desk, 24, 5)
  assert.ok(rows.every((row) => widthOf(row) <= 24 && !/\p{Cc}/u.test(row)))
})
