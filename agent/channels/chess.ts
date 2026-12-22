import { defineChannel, POST, type ChannelSendOptions } from 'eve/channels'
import { z } from 'zod'
import { parseFen } from 'chessops/fen'
import { panels, privateInput } from '../../companion/intents.ts'
import { Chess } from 'chessops/chess'

const input = z.strictObject({
  thread: z.uuid(),
  question: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .refine((text) => !privateInput(text)),
  fen: z.string().max(120),
  record: z.array(z.string().max(12)).max(80),
  last: z
    .strictObject({ fen: z.string().max(120), move: z.string().max(12), suggestion: z.string().max(12) })
    .optional(),
  mode: z.enum(['CPU', '2P', 'finished']),
  commentary: z.boolean().optional(),
  analysis: z
    .strictObject({
      at: z.enum(['displayed', 'beforeLast']),
      line: z.array(z.string().max(12)).max(6),
      score: z.number().int().min(-40000).max(40000),
      depth: z.number().int().min(1).max(256),
      mate: z.number().int().optional(),
    })
    .optional(),
  startFen: z.string().max(120).optional(),
  study: z.enum(['Puzzle', 'Review', 'Sicilian', 'Lesson', 'Variation']).optional(),
  lesson: z.string().max(40).optional(),
  player: z.enum(['white', 'black']).optional(),
  view: z.enum(['2D', '3D', 'both']).optional(),
  result: z.string().max(100).optional(),
  level: z.enum(['Page', 'Squire', 'Knight']).optional(),
})
const output = z.strictObject({
  reply: z.string().min(1).max(400),
  panel: z.enum(panels),
  lesson: z.string().max(40).optional(),
  index: z.number().int().min(-1).max(80).optional(),
  candidates: z.array(z.string().max(10)).max(3).optional(),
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
      if (
        (site && site !== 'same-origin') ||
        headers.get('content-type') !== 'application/json' ||
        headers.get('x-chessduel') !== '1'
      )
        return new Response(null, { status: 403 })
      if (Number(headers.get('content-length')) > 4096) return new Response(null, { status: 413 })
      if (!admit(requestIp ?? 'local')) return new Response(null, { status: 429 })
      const body = input.safeParse(await request.json().catch(() => null))
      if (!body.success || parseFen(body.data.fen).chain((setup) => Chess.fromSetup(setup)).isErr)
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
        return data
          ? Response.json(data, { headers: { 'cache-control': 'no-store' } })
          : new Response(null, { status: 503 })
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
          // An exploratory line might be the very solution the player
          // asked us to hide. Only the final answer can offer a variation.
          const calls = new Set<string>()
          try {
            emit({ stage: 'accepted' })
            for await (const event of turn.stream({ signal })) {
              if (event.type === 'model.started') emit({ stage: 'thinking' })
              if (
                event.type === 'call.requested' &&
                event.data.capability.kind === 'tool' &&
                ['study_position', 'review_game'].includes(event.data.capability.name)
              ) {
                calls.add(event.data.callId)
              }
              if (event.type === 'call.started' && calls.has(event.data.callId)) emit({ stage: 'study' })
              if (event.type === 'call.settled' && calls.has(event.data.callId)) {
                const value = event.data.output
                const legal =
                  value && typeof value === 'object' && 'legal' in value && Array.isArray(value.legal)
                    ? value.legal.length
                    : undefined
                const ok =
                  event.data.outcome === 'completed' && !(value && typeof value === 'object' && 'error' in value)
                calls.delete(event.data.callId)
                emit({ stage: ok ? 'checked' : 'failed', legal })
              }
            }
            const data = await result(signal)
            emit(data ? { result: data } : { error: true })
          } catch {
            emit({ error: true })
          } finally {
            if (!stop.signal.aborted) controller.close()
          }
        },
        cancel() {
          stop.abort()
        },
      })
      return new Response(stream, {
        headers: {
          'content-type': 'application/x-ndjson; charset=utf-8',
          'cache-control': 'no-store, no-transform',
        },
      })
    }),
  ],
})
