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
  line: z.array(z.string().max(10)).max(6).default([]),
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
      const timeout = AbortSignal.timeout(35_000)
      const result = async (signal: AbortSignal) => {
        const answer = await turn.result({ signal })
        const checked = output.safeParse(answer.data)
        if (checked.success) return checked.data
        console.warn('No chess reply', answer.status, answer.error?.code)
      }
      if (!headers.get('accept')?.includes('application/x-ndjson')) {
        const data = await result(timeout)
        return data ? Response.json(data, { headers: { 'cache-control': 'no-store' } }) : new Response(null, { status: 503 })
      }

      // Never forward the event stream itself. Only expose the state of our
      // chess tool, a legal-move count, and the validated structured reply.
      const stop = new AbortController()
      const signal = AbortSignal.any([timeout, stop.signal, request.signal])
      const stream = new ReadableStream({
        async start(controller) {
          const encoder = new TextEncoder()
          const emit = (event: object) => {
            if (!stop.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
          }
          const checkedLine = z.object({
            fen: z.literal(snapshot.fen),
            line: z.array(z.string().regex(/^[a-hKQRBN0-8Ox=+#-]{2,10}$/)).min(1).max(6),
          })
          const calls = new Map<string, string[] | undefined>()
          let variation: string[] | undefined
          try {
            emit({ stage: 'accepted' })
            for await (const event of turn.stream({ signal })) {
              if (event.type === 'model.started') emit({ stage: 'thinking' })
              if (event.type === 'call.requested' && event.data.capability.kind === 'tool' &&
                  event.data.capability.name === 'study_position') {
                calls.set(event.data.callId, checkedLine.safeParse(event.data.input).data?.line)
              }
              if (event.type === 'call.started' && calls.has(event.data.callId)) emit({ stage: 'study' })
              if (event.type === 'call.settled' && calls.has(event.data.callId)) {
                const value = event.data.output
                const legal = value && typeof value === 'object' && 'legal' in value && Array.isArray(value.legal)
                  ? value.legal.length : undefined
                const ok = event.data.outcome === 'completed' && !(value && typeof value === 'object' && 'error' in value)
                const line = calls.get(event.data.callId)
                if (ok && line) variation = line
                calls.delete(event.data.callId)
                emit({ stage: ok ? 'checked' : 'failed', legal })
              }
            }
            const data = await result(signal)
            if (data && !data.line.length && variation) data.line = variation
            emit(data ? { result: data } : { error: true })
          } catch {
            emit({ error: true })
          } finally {
            if (!stop.signal.aborted) controller.close()
          }
        },
        cancel() { stop.abort() },
      })
      return new Response(stream, { headers: {
        'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform',
      } })
    }),
  ],
})
