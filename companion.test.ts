import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { INITIAL_FEN, parseFen } from 'chessops/fen'
import { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'
import { Desk } from './companion/desk.ts'

function fixture(game: Game = new Game()) {
  if (!(game instanceof FicsGame)) game.mode = '2P'
  const commands: string[] = []
  const desk: Desk = new Desk({
    game: () => game,
    sync: () => desk.changed(),
    draw() {},
    mode() {},
    command: (key) => commands.push(key),
    post() {},
  })
  desk.toggle(true)
  return { game, desk, commands }
}

test('spoken moves and WebMCP require a legal, unambiguous move on the current board', async () => {
  const { desk, game } = fixture()
  desk.submit('night to f three')
  assert.equal(game.history[0].san, 'Nf3')
  assert.ok('error' in (await desk.tool('chess_move', { position: INITIAL_FEN, move: 'e5' })))
  game.reset()
  game.pos = Chess.fromSetup(parseFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1').unwrap()).unwrap()
  desk.changed()
  desk.submit('a8')
  assert.equal(game.history.length, 0)
  desk.submit('knight')
  assert.equal(game.history[0].san, 'a8=N')
})

test('sign-in stays out of recall and Eve, live play and watching have no coaching', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error()
  })
  const { desk, commands } = fixture()
  const input = 'login Baron sample-only'
  desk.submit(input)
  desk.key('up')
  assert.equal(desk.state.draft, '')
  assert.deepEqual(commands, ['account'])
  assert.ok('error' in (await desk.askFromTool(input)))
  const game = new FicsGame()
  game.side = 'white'
  game.send = (text) => commands.push(text)
  const live = fixture(game).desk
  for (const phase of ['watching', 'playing'] as const) {
    game.phase = phase
    live.changed()
    live.submit('Which move wins?')
    live.action('offer:hint')
    for (const tool of ['chess_position', 'chess_move', 'chess_ask', 'chess_study'])
      assert.ok('error' in (await live.tool(tool, { question: 'Why?', move: 'e4', position: INITIAL_FEN })))
  }
  live.submit('e4')
  assert.equal(commands.at(-1), 'e2e4')
  assert.equal(fetch.mock.callCount(), 0)
})

test('a preview and a fork in review leave the original game intact', () => {
  const { desk, game } = fixture()
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) desk.submit(move)
  desk.reviewAt(3)
  const review = desk.study!
  desk.action('why')
  desk.key('preview')
  assert.ok(desk.board.pos.isCheckmate())
  desk.key('release')
  assert.equal(desk.study, review)
  for (const move of ['try 2.e4', 'Qh4+', 'g3']) desk.submit(move)
  assert.equal(desk.board.history.at(-1)?.san, 'g3')
  desk.key('escape')
  assert.equal(desk.study, review)
  assert.equal(review.index, 3)
  assert.deepEqual(
    game.history.map((m) => m.san),
    ['f3', 'e5', 'g4', 'Qh4#']
  )
})

test('Eve offers controls and verified moves only, stale offers cannot play', async (t) => {
  const { desk, game, commands } = fixture()
  const answer = { reply: 'Choose.', panel: 'preferences', san: '', candidates: ['e4', 'Qh7#', 'Nf3'] }
  t.mock.method(globalThis, 'fetch', async () => Response.json(answer))
  await desk.askFromTool('Can I mute the sound?')
  assert.deepEqual(commands, [])
  const hit = desk.draw(418).hits.find((h) => h.id === 'offer:preferences')!
  desk.click(hit.x + 1, hit.y + 1)
  desk.action('offer:resign')
  assert.deepEqual(commands, ['prefs'])
  answer.panel = 'move'
  await desk.askFromTool('Which moves?')
  assert.equal(desk.message.actions.filter(([, id]) => id.startsWith('choice:')).length, 2)
  assert.equal(game.history.length, 0)
  desk.submit('d4')
  desk.action('choice:0')
  assert.deepEqual(
    game.history.map((m) => m.san),
    ['d4']
  )
})
