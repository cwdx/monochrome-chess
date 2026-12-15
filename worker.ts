import { Game } from './game.ts'
import { FicsGame, type BlitzControl } from './fics-game.ts'
import { connectBrowserFics } from './fics-browser.ts'
import { defaults, type Preferences } from './preferences.ts'
import { captureBoard, restoreBoard, type Recovery } from './recovery.ts'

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
  | { type: 'start'; columns: number; rows: number; flat: boolean; portrait: boolean; saved: Preferences; recovery?: Recovery }
  | { type: 'network'; online: boolean }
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
let closeFics: (() => void) | undefined
let control: BlitzControl = defaults.control
let requested = false
let lastPreferences = ''
let lastCheckpoint: { local: Game['pos']; tail?: Game['history'][number]; live?: Game['pos']; flip?: boolean } | undefined
let retryTimer: ReturnType<typeof setTimeout> | undefined
let attempts = 0
let connectedAt = 0
let canConnect = true
let wasPlaying = false

function checkpoint() {
  const live = online && (online.phase === 'playing' || online.interrupted) ? online : undefined
  if (lastCheckpoint && lastCheckpoint.local === local.pos && lastCheckpoint.tail === local.history.at(-1) && lastCheckpoint.live === live?.pos &&
      lastCheckpoint.flip === live?.flip) return
  lastCheckpoint = { local: local.pos, tail: local.history.at(-1), live: live?.pos, flip: live?.flip }
  const value: Recovery = {
    local: captureBoard(local),
    live: live && { board: captureBoard(live), flip: live.flip },
  }
  self.postMessage({ type: 'checkpoint', value })
}

function publish() {
  checkpoint()
  const playing = online?.phase === 'playing'
  if (playing !== wasPlaying) {
    wasPlaying = playing
    self.postMessage({ type: 'in-game', value: playing })
  }
  if (online) control = online.control
  const status = online?.premove ? 'Premove queued. Escape to cancel.' : online?.status() ?? (online ? 'Your move' : '')
  self.postMessage({ type: 'status', value: status })
  const current = online ?? local
  const value: Preferences = {
    mode, control, flat: current.flat, battle: current.battle,
    flip: local.flip, depth: local.depth, localMode: local.mode === 'CPU' ? 'CPU' : '2P',
  }
  const fingerprint = JSON.stringify(value)
  if (fingerprint !== lastPreferences) {
    lastPreferences = fingerprint
    self.postMessage({ type: 'preferences', value })
  }
}

function connect(seekWhenReady = false) {
  const game = online
  if (!game) return
  clearTimeout(retryTimer)
  retryTimer = undefined
  if (seekWhenReady) attempts = 0
  if (!canConnect) return
  requested = seekWhenReady
  if (game.phase === 'idle' || game.phase === 'ended') {
    if (requested) game.seek(control)
    requested = false
    app?.sync(game.history.at(-1))
    publish()
    return
  }
  if (game.phase !== 'offline') return
  closeFics?.()
  closeFics = connectBrowserFics(game, (previous) => {
    if (online !== game) return
    if (game.phase === 'idle' && !connectedAt) connectedAt = Date.now()
    if (requested && game.phase === 'idle') {
      game.seek(control)
      requested = false
    }
    if (game.phase === 'offline') {
      requested = false
      if (connectedAt && Date.now() - connectedAt > 15000) attempts = 0
      connectedAt = 0
      if (canConnect && attempts < 3) {
        retryTimer = setTimeout(() => connect(), 1000 * 2 ** attempts++)
      }
    }
    app?.sync(previous)
    publish()
  })
}

function makeOnline(saved?: Recovery['live']) {
  const game = new FicsGame()
  game.flat = local.flat
  game.battle = local.battle
  game.control = control
  game.phase = 'offline'
  game.message = 'Connecting to FICS…'
  game.reconnect = () => connect(true)
  if (saved && restoreBoard(game, saved.board)) {
    game.flip = saved.flip === true
    game.interrupted = true
  }
  return game
}

function showBoard() {
  const game = online ?? local
  app = mount(game.flat, (width) => self.postMessage({ type: 'crop', width }), game, publish, (next) => { void changeMode(next).catch(reportError) })
  app.setPortrait(portrait)
  publish()
}

async function changeMode(next: typeof mode) {
  if (!app || switching || next === mode) return
  switching = true
  if (online) {
    local.flat = online.flat
    local.battle = online.battle
  }
  closeFics?.()
  closeFics = undefined
  clearTimeout(retryTimer)
  retryTimer = undefined
  attempts = connectedAt = 0
  requested = false
  app.stop()
  await app.done()
  mode = next
  online = next === 'fics' ? makeOnline() : undefined
  showBoard()
  if (online) connect()
  switching = false
}

self.addEventListener('message', ({ data }: MessageEvent<Message>) => {
  if (data.type === 'pointer') {
    app?.pointer(data.x, data.y, data.action)
  } else if (data.type === 'data') {
    const bytes = encoder.encode(data.data)
    for (const input of inputs) input(bytes)
  } else if (data.type === 'network') {
    canConnect = data.online
    if (!canConnect) {
      clearTimeout(retryTimer)
      retryTimer = undefined
    } else if (online?.phase === 'offline') {
      attempts = 0
      connect()
    } else if (online?.phase === 'playing') online.send('refresh')
  } else if (data.type === 'portrait') {
    portrait = data.value
    app?.setPortrait(portrait)
  } else if (data.type === 'start') {
    portrait = data.portrait
    run(data.columns, data.rows, data.flat, data.saved, data.recovery).catch(reportError)
  }
})

// As in tui's live examples, install the TTY before loading the app.
async function run(columns: number, rows: number, flat: boolean, saved: Preferences, recovery?: Recovery) {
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
  local.battle = saved.battle
  local.flip = saved.flip
  local.depth = saved.depth
  local.mode = saved.localMode
  mode = saved.mode
  control = saved.control
  restoreBoard(local, recovery?.local)
  if (mode === 'fics') online = makeOnline(recovery?.live)
  showBoard()
  if (online) connect()
}
