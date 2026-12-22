import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INITIAL_FEN } from 'chessops/fen'
import channel from './agent/channels/chess.ts'
import tool, { reviewGame } from './agent/tools/review_game.ts'

const fool = ['f3', 'e5', 'g4', 'Qh4#']
const scholar = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']

function at(record: string[], index: number, startFen = INITIAL_FEN) {
  const state = reviewGame({ startFen, record, index })
  assert.ok('legal' in state)
  return state
}

function overview(record: string[], startFen = INITIAL_FEN) {
  const state = reviewGame({ startFen, record, index: -1 })
  assert.ok('moments' in state)
  return state
}

test("Fool's mate can be reviewed before the mistake, before mate and at the end", () => {
  assert.equal(tool.execute, reviewGame)
  const record = [...fool]
  Object.freeze(record)
  const recap = overview(record)
  assert.deepEqual(recap.outcome, { winner: 'black' })
  const moment = recap.moments[0]
  assert.equal(moment.index, 3)
  assert.equal(moment.previous, 'g4')
  assert.equal(at(record, moment.index - 1).playedNext, 'g4')
  const before = at(record, moment.index)
  assert.equal(before.turn, 'black')
  assert.equal(before.playedNext, 'Qh4#')
  assert.ok(before.legal.includes('Qh4#'))
  assert.deepEqual(before.mateInOne, ['Qh4#'])
  assert.deepEqual(before.matingChecks[0].checkers, [{ from: 'h4', king: 'e1', between: ['f2', 'g3'], defendedBy: [] }])
  const end = at(record, record.length)
  assert.ok(end.check && end.mate)
  assert.deepEqual(end.checkers, ['h4'])
  assert.deepEqual(end.legal, [])
  assert.equal(end.playedNext, undefined)
  assert.equal(end.fen, recap.fen)
  assert.equal(at(record, 0).fen, INITIAL_FEN)
  assert.deepEqual(record, fool)
})

test("Scholar's mate shows why the king cannot take on f7 and separates an unplayed mate", () => {
  const before = at(scholar, 6)
  assert.equal(before.playedNext, 'Qxf7#')
  assert.deepEqual(before.matingChecks[0].checkers, [{ from: 'f7', king: 'e8', between: [], defendedBy: ['c4'] }])
  const recap = overview(scholar)
  assert.deepEqual(recap.outcome, { winner: 'white' })
  assert.equal(recap.moments[0].capture, 'pawn')
  const missed = overview([...scholar.slice(0, -1), 'd3'])
  assert.deepEqual(missed.moments[0].mateInOne, ['Qxf7#'])
  assert.equal(missed.moments[0].playedNext, 'd3')
  assert.equal(missed.outcome, undefined)
  assert.ok(!missed.mate)
})

test('a review index starts at the supplied FEN even when the first move belongs to Black', () => {
  const startFen = at(['e4'], 1).fen
  const record = ['c5', 'Nf3', 'd6']
  const start = at(record, 0, startFen)
  assert.equal(start.turn, 'black')
  assert.equal(start.playedNext, 'c5')
  assert.equal(at(record, 2, startFen).fen, at(['e4', 'c5', 'Nf3'], 3).fen)
  assert.equal(at(record, 2, startFen).playedNext, 'd6')
})

test('the whole line must be legal even when requesting an earlier board', () => {
  const inspect = (record: string[], index = 0, startFen = INITIAL_FEN) => reviewGame({ startFen, record, index })
  assert.deepEqual(inspect(['e4', 'Ke6']), { error: 'Illegal move', index: 1 })
  assert.deepEqual(inspect([...fool, 'e4'], -1), { error: 'Illegal move', index: 4 })
  assert.deepEqual(inspect(['e4#']), { error: 'Invalid SAN', index: 0 })
  assert.ok('error' in inspect([], 0, 'invalid'))
  for (const index of [-2, 1.5, 5]) assert.ok('error' in inspect(fool, index))
  assert.deepEqual(inspect(Array(81).fill('e4')), { error: 'Invalid review request' })
})

test('an immediate recapture closes the exchange before the material balance is reported', () => {
  const recap = overview(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3'])
  assert.deepEqual(recap.material, { white: 38, black: 38 })
  assert.equal(recap.moments.length, 1)
  assert.deepEqual(recap.moments[0].exchange, { afterIndex: 4, whiteMinusBlackBefore: 0, whiteMinusBlackAfter: 0 })
  const loss = overview(['e4', 'e5', 'Qh5', 'Nf6', 'Qxh7', 'Nxh7'])
  assert.equal(loss.moments[0].exchange?.whiteMinusBlackAfter, -8)
  const ep = overview(['e4', 'a6', 'e5', 'd5', 'exd6'])
  assert.equal(ep.moments[0].capture, 'pawn')
  assert.equal(ep.moments[0].exchange?.whiteMinusBlackAfter, 1)
})

test('castling rights alone do not make an attacked path legal', () => {
  const blocked = at([], 0, 'k4r2/8/8/8/8/8/8/4K2R w K - 0 1')
  assert.equal(blocked.castlingRights, 'K')
  assert.deepEqual(blocked.legalCastles, [])
  const clear = 'k7/8/8/8/8/8/8/4K2R w K - 0 1'
  assert.deepEqual(at(['O-O'], 0, clear).legalCastles, ['O-O'])
  assert.equal(overview(['O-O'], clear).moments[0].castle, true)
})

test('an eighty-ply record has a compact chronological overview', () => {
  const checks = Array(20).fill(['Rh1+', 'Kg8', 'Rg1+', 'Kh8']).flat()
  const recap = overview(checks, '7k/8/8/8/8/8/8/K5R1 w - - 0 1')
  assert.equal(recap.plies, 80)
  assert.equal(recap.moments.length, 6)
  assert.ok(recap.moments.every((m, i, all) => m.givesCheck && (!i || m.index > all[i - 1].index)))
})

test('the review channel accepts finished games and refuses live or observed games before invoking Eve', async () => {
  const route = channel.routes[0]
  assert.ok('handler' in route)
  const handler = route.handler as unknown as (req: Request, ctx: object) => Promise<Response>
  const fen = at(fool, 4).fen
  const answer = { reply: 'Look at g4.', panel: 'review', index: 2, san: '', line: [] }
  let calls = 0
  const ctx = {
    from: () => ({
      send: async () => {
        calls++
        return {
          async *stream() {
            const callId = 'review'
            const capability = { kind: 'tool', name: 'review_game' }
            yield { type: 'call.requested', data: { callId, capability } }
            yield { type: 'call.started', data: { callId } }
            yield { type: 'call.settled', data: { callId, outcome: 'completed', output: overview(fool) } }
          },
          result: async () => ({ data: answer }),
        }
      },
    }),
  }
  const ask = (mode: string) =>
    handler(
      new Request('https://example.org/eve/v1/chess/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-chessduel': '1', accept: 'application/x-ndjson' },
        body: JSON.stringify({
          thread: crypto.randomUUID(),
          question: 'Which move?',
          startFen: INITIAL_FEN,
          fen,
          record: fool,
          mode,
        }),
      }),
      ctx
    )
  for (const mode of ['FICS', 'watching']) assert.equal((await ask(mode)).status, 400)
  assert.equal(calls, 0)
  const response = await ask('finished')
  assert.equal(response.status, 200)
  // Tool findings stay private until the Vizier chooses which point to explain.
  const events = (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.deepEqual(events, [{ stage: 'accepted' }, { stage: 'study' }, { stage: 'checked' }, { result: answer }])
  assert.equal(calls, 1)
})
