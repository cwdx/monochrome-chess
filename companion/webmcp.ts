type Args = Record<string, unknown>
type ModelContext = {
  registerTool(tool: {
    name: string; description: string; inputSchema: object; annotations: { readOnlyHint: boolean }
    execute: (args: Args, context?: {signal?: AbortSignal}) => Promise<unknown>
  }, options: {signal: AbortSignal}): Promise<void> | void
}
type Host = { modelContext?: ModelContext }
const string = { type: 'string' }
const options = (...values: string[]) => ({ ...string, enum: values })

export async function registerChessTools(worker: Worker) {
  // WebMCP moved to Document. Older Chromium builds expose Navigator instead.
  const context = (document as Host).modelContext ?? (navigator as Host).modelContext
  if (!context?.registerTool) return
  const lifetime = new AbortController()
  const {signal} = lifetime
  window.addEventListener('pagehide', event => { if (!event.persisted) lifetime.abort() }, {signal})
  let serial = 0
  function register(name: string, description: string, properties: Args) {
    return context!.registerTool({
      name, description, annotations: {readOnlyHint: name === 'chess_position'},
      inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
      async execute(args = {}, call) {
        const id = ++serial
        const timeout = AbortSignal.timeout(name === 'chess_ask' ? 48_000 : 6000)
        const until = AbortSignal.any([signal, timeout, ...(call?.signal ? [call.signal] : [])])
        until.throwIfAborted()
        const result = await new Promise<Record<string,unknown>>((resolve, reject) => {
          const controller = new AbortController()
          until.addEventListener('abort', () => { controller.abort(); reject(until.reason) }, { signal: controller.signal })
          worker.addEventListener('message', ({data}) => {
            if (data.type === 'tool-result' && data.id === id) {
              controller.abort()
              resolve(data.result)
            }
          }, { signal: controller.signal })
          worker.postMessage({type:'tool', name, id, args})
        })
        if (result.error) throw new Error(String(result.error))
        return result
      },
    }, {signal})
  }
  await register('chess_position', 'Read the local ChessDuel 64 game, FEN, SAN history and legal moves. Disabled in Live Blitz.', {})
  await register('chess_move', 'Play one player-requested local SAN or UCI move. Pass the exact position from chess_position.', {move:string, position:string})
  await register('chess_view', 'Change the local board view or orientation.', {view:options('2d','3d','flip')})
  await register('chess_ask', 'Ask The Vizier a chess question at the player’s request. Sends the question and displayed position to Vercel AI Gateway. Never plays a move.', {question: { ...string, maxLength: 400 }})
  await register('chess_study', 'Open a local study with The Vizier on a copy. Use home to return to play.', {topic:options('opening','review','lesson','puzzle','hint','home')})
}
