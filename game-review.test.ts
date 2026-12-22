import assert from 'node:assert/strict'
import test from 'node:test'
import { INITIAL_FEN as startFen } from 'chessops/fen'
import channel from './agent/channels/chess.ts'
import { reviewGame } from './agent/tools/review_game.ts'

const record = ['f3', 'e5', 'g4', 'Qh4#']

test('review validates the complete score and checks the tactic from the requested ply', () => {
  assert.ok('error' in reviewGame({ startFen, record: [...record, 'e4'], index: 0 }))
  const before = reviewGame({ startFen, record, index: 3 })
  assert.ok('legal' in before)
  assert.deepEqual(before.mateInOne, ['Qh4#'])
  assert.deepEqual(before.matingChecks[0].checkers[0].between, ['f2', 'g3'])
})

test('Eve rejects untrusted or live requests and streams only approved facts', async () => {
  const route = channel.routes[0]
  assert.ok('handler' in route)
  const handler = route.handler as unknown as (req: Request, ctx: object) => Promise<Response>
  const answer = { reply: 'Look at g4.', panel: 'review', index: 2, san: '', line: [] }
  const send = async () => ({
    async *stream() {
      yield { type: 'content.delta', data: { delta: 'private' } }
      const callId = 'review'
      yield { type: 'call.requested', data: { callId, capability: { kind: 'tool', name: 'review_game' } } }
      yield { type: 'call.settled', data: { callId, outcome: 'completed', output: { legal: ['Qh4#'] } } }
    },
    result: async () => ({ data: answer }),
  })
  const end = reviewGame({ startFen, record, index: -1 })
  assert.ok('moments' in end)
  const ask = (mode: string, site = 'same-origin') =>
    handler(
      new Request('https://example.org/eve/v1/chess/ask', {
        method: 'POST',
        headers: {
          'sec-fetch-site': site,
          'content-type': 'application/json',
          'x-chessduel': '1',
          accept: 'application/x-ndjson',
        },
        body: JSON.stringify({
          thread: crypto.randomUUID(),
          question: 'Which move?',
          startFen,
          fen: end.fen,
          record,
          mode,
        }),
      }),
      { from: () => ({ send }) }
    )
  assert.equal((await ask('finished', 'cross-site')).status, 403)
  for (const mode of ['FICS', 'watching']) assert.equal((await ask(mode)).status, 400)
  const stream = await (await ask('finished')).text()
  assert.deepEqual(
    stream
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s)),
    [{ stage: 'accepted' }, { stage: 'checked', legal: 1 }, { result: answer }]
  )
})
