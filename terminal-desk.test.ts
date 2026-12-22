import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { createKeyReader, widthOf } from 'tui'
import { Desk } from './companion/desk.ts'
import { FicsGame } from './fics-game.ts'
import { Game } from './game.ts'
import { eveEndpoint, terminalDesk, terminalDeskKey } from './terminal-desk.ts'

function fixture(eve?: string, game: Game = new Game()) {
  if (!(game instanceof FicsGame)) game.mode = '2P'
  const commands: string[] = []
  const desk: Desk = new Desk({
    native: true,
    eve,
    game: () => game,
    draw() {},
    sync: () => desk.changed(),
    post() {},
    mode() {},
    command: (key) => commands.push(key),
  })
  desk.toggle(true)
  desk.state.focused = true
  const reader = createKeyReader({ escapeDelay: 0 })
  function type(input: string) {
    for (const key of reader.read(input)) terminalDeskKey(desk, key)
  }
  return { desk, game, type, commands }
}

test('plain terminal editing, replay navigation and actions stay on the same board', () => {
  const { desk, game, type } = fixture()
  type('f4\x1b[H\x1b[3~e\r')
  type('c6\x7f5\r')
  assert.deepEqual(
    game.history.map((entry) => entry.san),
    ['e4', 'c5']
  )
  type('review\r\x1b[D')
  assert.match(terminalDesk(desk, 40, 5)[0], /Review 1\/2 +1\.e4/)
  type('\t\t')
  assert.match(terminalDesk(desk, 24, 4).join(' '), /\[Next\]/)
  type('\r')
  assert.equal(desk.study?.index, 2)
  type('\x1b')
  assert.equal(desk.board, game)
  type('\t')
  assert.match(terminalDesk(desk, 40, 4).join(' '), /\[Hint\]/)
  type('Nf3\r')
  assert.equal(game.history.at(-1)?.san, 'Nf3')
  type('\x1b')
  assert.equal(desk.state.focused, false)
})

test('questions are opt-in and never sent during play, observation or sign-in', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Unexpected request')
  })
  const local = fixture()
  local.type('How is the position?\r')
  assert.match(local.desk.message.body, /--eve/)
  const site = eveEndpoint('https://example.org')
  const logged = fixture(site)
  logged.type('login Bishop example-only\r')
  assert.deepEqual(logged.commands, ['account'])
  assert.equal(logged.desk.state.draft, '')
  for (const phase of ['playing', 'watching', 'idle'] as const) {
    const game = new FicsGame()
    game.phase = phase
    const { desk, type } = fixture(site, game)
    type('What should I do?\r')
    assert.equal(desk.canAsk, false)
    assert.ok('error' in (await desk.askFromTool('Why?')))
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('explicit Eve sites reject insecure URLs, credentials and unexpected routes', () => {
  assert.equal(eveEndpoint('https://example.org/'), 'https://example.org/eve/v1/chess/ask')
  const local = 'http://localhost:5173/eve/v1/chess/ask'
  assert.equal(eveEndpoint(local), local)
  for (const url of [
    'not a site',
    'http://example.org',
    'https://test:private@example.org',
    'https://example.org/other',
    'https://example.org/?secret=private',
  ]) {
    assert.throws(
      () => eveEndpoint(url),
      (error: Error) => !error.message.includes('private')
    )
  }
})

test('Node streams an answer from the selected Eve site and requires a choice to move', async (t) => {
  const requests: unknown[] = []
  const server = createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) text += chunk
    const { question, record } = JSON.parse(text)
    requests.push([req.method, req.url, req.headers.accept, req.headers['x-chessduel'], question, record])
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
    res.write('{"stage":"study"}\n')
    res.end(JSON.stringify({ result: { panel: 'move', san: 'c5', reply: 'Try c5. It contests d4.' } }) + '\n')
  })
  server.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const { desk, game, type } = fixture(eveEndpoint('http://127.0.0.1:' + address.port))
  type('e4\r')
  await desk.askFromTool('Which reply?')
  assert.deepEqual(requests, [['POST', '/eve/v1/chess/ask', 'application/x-ndjson', '1', 'Which reply?', ['e4']]])
  assert.match(terminalDesk(desk, 40, 6).join(' '), /Try c5.*Play c5/)
  assert.equal(game.history.length, 1)
  type('\t\r')
  assert.equal(game.history.at(-1)?.san, 'c5')
})

test('long replies and pasted text cannot escape the terminal panel', async (t) => {
  const reply = '\x1b]52;c;test\x07' + ' A line to consider.'.repeat(16)
  t.mock.method(globalThis, 'fetch', async () => Response.json({ reply, panel: 'none', san: '' }))
  const { desk, type } = fixture(eveEndpoint('https://example.org'))
  await desk.askFromTool('Which reply?')
  assert.match(terminalDesk(desk, 40, 4)[0], /PgDn 1\//)
  type('\x1b[6~')
  assert.match(terminalDesk(desk, 40, 4)[0], /PgDn 2\//)
  type('\x1b[5~')
  assert.match(terminalDesk(desk, 40, 4)[0], /PgDn 1\//)
  type('\x1b[200~' + '東京'.repeat(20) + '\r\n\x1b[2J\x1b[201~')
  assert.doesNotMatch(desk.state.draft, /\p{Cc}/u)
  for (const width of [12, 24, 40, 80]) {
    const rows = terminalDesk(desk, width, 5)
    assert.ok(rows.length <= 5)
    assert.ok(rows.every((row) => widthOf(row) <= width && !/\p{Cc}/u.test(row)))
    assert.ok(rows.at(-1)?.endsWith('|'))
  }
})

test('Escape cancels a pending question and keeps local play ready', async (t) => {
  let request: AbortSignal | undefined
  t.mock.method(globalThis, 'fetch', (_url: string, init: RequestInit) => {
    request = init.signal!
    return new Promise<Response>((_, reject) => request!.addEventListener('abort', () => reject(new Error())))
  })
  const { desk, game, type } = fixture(eveEndpoint('https://example.org'))
  const answer = desk.askFromTool('How should I develop?')
  assert.match(terminalDesk(desk, 40, 5).join(' '), /Plotting.*Esc cancels/)
  type('\x1b')
  assert.ok(request?.aborted)
  assert.ok('error' in await answer)
  assert.ok(desk.state.focused && !desk.state.busy)
  type('d4\r')
  assert.equal(game.history.at(-1)?.san, 'd4')
})
