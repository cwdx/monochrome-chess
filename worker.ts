import { Game } from './game.ts'
import { FicsGame, type BlitzControl } from './fics-game.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()
type Listener = (data: Uint8Array) => void
const inputs = new Set<Listener>()

// tui uses Kitty's virtual placements. wterm needs a pinned placement at
// the cursor instead. Omit the column count to preserve the image aspect.
function write(chunk: string | Uint8Array) {
  if (typeof chunk !== 'string' && decoder.decode(chunk.subarray(0, 6)) === '\x1b_Ga=t') {
    self.postMessage(chunk, { transfer: [chunk.buffer] })
    return true
  }
  let data = typeof chunk === 'string' ? chunk : decoder.decode(chunk)
  if (data.startsWith('\x1b_Ga=p,U=1,')) {
    data = '\x1b[H' + data.replace('U=1', 'C=1').replace(/,c=\d+/, '')
  } else if (data.includes('\u{10eeee}')) {
    // This full-screen image replaces the placeholder grid and its clear.
    data = '\x1b[?25l\x1b[?2026l'
  }
  self.postMessage(data)
  return true
}

const stdin = {
  isTTY: true,
  setRawMode() {},
  resume() {},
  pause() {},
  on(event: string, fn: Listener) {
    if (event === 'data') inputs.add(fn)
  },
  off(event: string, fn: Listener) {
    if (event === 'data') inputs.delete(fn)
  },
}

type Message =
  | { type: 'start'; columns: number; rows: number; flat: boolean; portrait: boolean }
  | { type: 'mode'; value: 'otb' | 'fics' }
  | { type: 'fics'; action: 'find' | 'cancel' | 'resign' | 'control'; control: BlitzControl }
  | { type: 'portrait'; value: boolean }
  | { type: 'data'; data: string }
  | { type: 'pointer'; action: 'press' | 'move' | 'release'; x: number; y: number }

let portrait = false
let app: ReturnType<typeof import('./app.ts').start> | undefined
let mount: typeof import('./app.ts').start
let mode: 'otb' | 'fics' = 'otb'
let switching = false
const local = new Game()
local.mode = '2P'
let online: FicsGame | undefined
let socket: WebSocket | undefined
let control: BlitzControl = '5+0'

function publish() {
  if (online) self.postMessage({ type: 'fics-state', phase: online.phase, message: online.status() })
}

function find() {
  const game = online
  if (!game) return
  if (game.phase === 'idle' || game.phase === 'ended') {
    game.seek(control)
    app?.sync(game.history.at(-1))
    publish()
    return
  }
  if (socket) return
  game.phase = 'connecting'
  game.message = 'Connecting to FICS…'
  const url = new URL('/api/fics', self.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = socket = new WebSocket(url)
  let autoSeek = true
  game.send = (command) => { if (ws.readyState === WebSocket.OPEN) ws.send(command) }
  ws.onmessage = ({ data }) => {
    if (socket !== ws || online !== game || typeof data !== 'string') return
    const event = JSON.parse(data)
    const previous = game.history.at(-1)
    if (typeof event.line === 'string') game.receive(event.line)
    else {
      game.guest = event.guest
      game.phase = event.phase
      game.message = event.message
      if (game.phase === 'offline') ws.close()
      if (game.phase === 'idle' && autoSeek) {
        autoSeek = false
        game.seek(control)
      }
    }
    app?.sync(previous)
    publish()
  }
  ws.onclose = () => {
    if (socket !== ws) return
    socket = undefined
    game.phase = 'offline'
    game.message = 'FICS disconnected · try Find opponent'
    app?.sync(game.history.at(-1))
    publish()
  }
  app?.sync(game.history.at(-1))
  publish()
}

function showBoard() {
  const game = online ?? local
  app = mount(game.flat, (width) => self.postMessage({ type: 'crop', width }), game)
  app.setPortrait(portrait)
  self.postMessage({ type: 'mode-ready', mode })
  publish()
}

async function changeMode(next: typeof mode) {
  if (!app || switching || next === mode) return
  switching = true
  const prior = socket
  socket = undefined
  prior?.close()
  app.stop()
  await app.done()
  mode = next
  online = next === 'fics' ? new FicsGame() : undefined
  if (online) {
    online.flat = local.flat
    online.control = control
    online.phase = 'offline'
    online.message = 'Choose a clock · Find opponent'
    online.reconnect = find
  }
  showBoard()
  switching = false
}

self.addEventListener('message', ({ data }: MessageEvent<Message>) => {
  if (data.type === 'pointer') {
    app?.pointer(data.x, data.y, data.action)
  } else if (data.type === 'data') {
    const bytes = encoder.encode(data.data)
    for (const input of inputs) input(bytes)
  } else if (data.type === 'mode') {
    changeMode(data.value).catch(reportError)
  } else if (data.type === 'fics' && online) {
    control = data.control
    online.control = control
    if (data.action === 'find') find()
    else if (data.action === 'cancel') online.cancelSeek()
    else if (data.action === 'resign') online.resign()
    app?.sync(online.history.at(-1))
    publish()
  } else if (data.type === 'portrait') {
    portrait = data.value
    app?.setPortrait(portrait)
  } else if (data.type === 'start') {
    portrait = data.portrait
    run(data.columns, data.rows, data.flat).catch(reportError)
  }
})

// As in tui's live examples, install the TTY before loading the app.
async function run(columns: number, rows: number, flat: boolean) {
  Object.assign(globalThis, {
    process: {
      stdin,
      env: process.env,
      stdout: { isTTY: true, columns, rows, write, on() {}, off() {} },
      stderr: { isTTY: false, write: console.error },
      platform: 'browser',
      argv: ['node', 'chess'],
      pid: 1,
      on() {},
      off() {},
      exit: () => self.close(),
    },
    setImmediate: (fn: () => void) => setTimeout(fn, 0),
    clearImmediate: clearTimeout,
  })
  ;({ start: mount } = await import('./app.ts'))
  local.flat = flat
  showBoard()
}
