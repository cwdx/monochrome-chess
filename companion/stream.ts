export const askPath = '/eve/v1/chess/ask'

export type Phase = 'connecting' | 'accepted' | 'thinking' | 'study' | 'checked' | 'failed'
export type Activity = { stage: Phase; legal?: number }
export type Answer = {
  reply: string
  panel: string
  san: string
  line?: string[]
  candidates?: string[]
  index?: number
  lesson?: string
}

export async function receive(response: Response, progress: (event: Activity) => void): Promise<Answer> {
  if (!response.headers.get('content-type')?.startsWith('application/x-ndjson')) return response.json()
  if (!response.body) throw new Error('Missing stream')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) throw new Error('Incomplete turn')
      pending += value
      const rows = pending.split('\n')
      pending = rows.pop()!
      for (const row of rows) {
        if (!row.trim()) continue
        const event = JSON.parse(row)
        if (event.result) return event.result
        if (event.error) throw new Error('No reply')
        if (['accepted', 'thinking', 'study', 'checked', 'failed'].includes(event.stage)) progress(event)
      }
    }
  } finally {
    // The terminal record ends the response. Let the transport close normally.
    reader.releaseLock()
  }
}
