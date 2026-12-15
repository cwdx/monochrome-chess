import { defineChannel, POST, type ChannelSendOptions } from 'eve/channels'
import { z } from 'zod'
import { parseFen } from 'chessops/fen'
import { Chess } from 'chessops/chess'

const input = z.strictObject({
  thread: z.uuid(), question: z.string().trim().min(1).max(400),
  fen: z.string().max(120), record: z.array(z.string().max(12)).max(80),
  last: z.strictObject({ fen: z.string().max(120), move: z.string().max(12), suggestion: z.string().max(12) }).optional(),
  mode: z.enum(['CPU', '2P', 'finished']),
})
const output = z.strictObject({
  reply: z.string().min(1).max(400),
  panel: z.enum(['none', 'move', 'hint', 'review', 'opening', 'puzzle', 'lesson', 'settings']),
  san: z.string().max(10),
})

// Short per-instance burst limit in addition to Eve's session budget.
const limits = new Map<string, { at: number; count: number }>()
function admit(key: string) {
  const now = Date.now()
  const slot = limits.get(key)
  if (slot && slot.at > now) return ++slot.count <= 12
  if (limits.size >= 4096) {
    for (const [id, data] of limits) if (data.at <= now) limits.delete(id)
    if (limits.size >= 4096) return false
  }
  limits.set(key, { at: now + 60_000, count: 1 })
  return true
}

export default defineChannel({
  routes: [
    POST('/eve/v1/chess/ask', async (request, { from, requestIp }) => {
      const headers = request.headers
      const site = headers.get('sec-fetch-site')
      if ((site && site !== 'same-origin') || headers.get('content-type') !== 'application/json' ||
          headers.get('x-rook-crown') !== '1') return new Response(null, { status: 403 })
      if (Number(headers.get('content-length')) > 4096) return new Response(null, { status: 413 })
      if (!admit(requestIp ?? 'local')) return new Response(null, { status: 429 })
      const body = input.safeParse(await request.json().catch(() => null))
      if (!body.success || parseFen(body.data.fen).chain(setup => Chess.fromSetup(setup)).isErr)
        return new Response(null, { status: 400 })
      const { thread, question, ...snapshot } = body.data
      const turn = await from(thread).send(question, {
        context: ['Current board: ' + JSON.stringify(snapshot)],
        auth: null,
        outputSchema: z.toJSONSchema(output, { target: 'draft-7' }) as ChannelSendOptions['outputSchema'],
      })
      const answer = await turn.result({ signal: AbortSignal.timeout(35_000) })
      const result = output.safeParse(answer.data)
      if (!result.success) {
        console.warn('No chess reply', answer.status, answer.error?.code)
        return new Response(null, { status: 503 })
      }
      return Response.json(result.data, { headers: { 'cache-control': 'no-store' } })
    }),
  ],
})
