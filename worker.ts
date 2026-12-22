import { validLogin } from './fics-profile.ts'
import { Engine } from './engine.ts'
import { webEngine } from './web-engine.ts'
import { Desk } from './companion/desk.ts'
import { isLive } from './companion/commands.ts'
import { Table, canChangeAccount } from './table.ts'
import { describe } from './vizier.ts'
import { importPGN, parseLink, readEntries } from './library.ts'
import { rowHeight } from './layout.ts'
import { classic, type Extent } from './projection.ts'
import type { AudioSettings } from './companion/panel.ts'
import { FicsGame, type BlitzControl } from './fics-game.ts'
import { connectFicsSocket, loginRejected } from './fics-websocket.ts'
import type { LoginAttempt } from './web-account.ts'
import type { Preferences } from './preferences.ts'
import { captureBoard, restoreBoard, type Recovery } from './recovery.ts'

let imageRows = classic.height / rowHeight
const encoder = new TextEncoder()
const decoder = new TextDecoder()
type Listener = (data: Uint8Array) => void
const inputs = new Set<Listener>()

// tui uses Kitty's virtual placements. wterm needs a pinned placement at
// the cursor instead. Let Kitty place the source pixels at their natural size.
function write(chunk: string | Uint8Array) {
  if (typeof chunk !== 'string' && decoder.decode(chunk.subarray(0, 6)) === '\x1b_Ga=t') {
    self.postMessage(chunk, { transfer: [chunk.buffer] })
    return true
  }
  let data = typeof chunk === 'string' ? chunk : decoder.decode(chunk)
  if (data.startsWith('\x1b_Ga=p,U=1,')) {
    data =
      '\x1b[H' +
      data.replace('U=1', 'C=1').replace(
        /,c=\d+,r=\d+/,
        // Compact screens can end between cell rows. An implicit placement
        // lets wterm preserve the exact source dimensions of that bitmap.
        Number.isInteger(imageRows) ? ',r=' + imageRows : ''
      )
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
  | ({ type: 'login' } & LoginAttempt)
  | { type: 'logout' }
  | {
      type: 'start'
      identity?: LoginAttempt | null
      touch: boolean
      columns: number
      rows: number
      flat: boolean
      viewport: Extent
      saved: Preferences
      audio: AudioSettings
      recovery?: Recovery
      entries?: unknown
      rivals?: unknown
      hash: string
      opening: boolean
    }
  | { type: 'note' | 'import' | 'notice'; text: string }
  | { type: 'desk'; key: string; value?: string }
  | { type: 'voice-setup'; gpu: boolean }
  | {
      type: 'voice'
      mic: string
      listening: boolean
      partial: string
      active: boolean
      preparing: boolean
      progress?: number
    }
  | { type: 'editor'; draft: string; focused: boolean; start: number; end: number; backward: boolean }
  | { type: 'tool'; id: number; name: string; args: Record<string, unknown> }
  | { type: 'network'; online: boolean }
  | { type: 'viewport'; value: Extent }
  | { type: 'data'; data: string }
  | { type: 'pointer'; action: 'press' | 'move' | 'release'; x: number; y: number }

let viewport = classic
let app: ReturnType<typeof import('./app.ts').start> | undefined
let mount: typeof import('./app.ts').start
let switching = false
let online: FicsGame | undefined
let closeFics: (() => void) | undefined
const table = new Table()
const { local } = table
table.post = (action) => self.postMessage(action)
let lastPreferences = ''
let lastCheckpoint: unknown[] = []
let retryTimer: ReturnType<typeof setTimeout> | undefined
let attempts = 0
let connectedAt = 0
let canConnect = true
let wasPlaying = false

let desk: Desk
let expanded = false

function checkpoint() {
  // Remember the choice to require sign-in on reload, never credentials.
  const member = !!(online?.registered || online?.needsLogin)
  const live = online && (online.phase === 'playing' || online.interrupted) ? online : undefined
  const state = [member, local.pos, local.timeControl, local.status(), local.history.at(-1), live?.pos, live?.flip]
  if (state.every((value, i) => lastCheckpoint[i] === value)) return
  lastCheckpoint = state
  const value: Recovery = {
    member,
    local: captureBoard(local),
    clock: local.saveClock(),
    claim: local.claim,
    live: live && { board: captureBoard(live), flip: live.flip },
  }
  self.postMessage({ type: 'checkpoint', value })
}

function publish() {
  checkpoint()
  desk?.changed()
  const playing = online?.phase === 'playing'
  if (playing !== wasPlaying) {
    wasPlaying = playing
    self.postMessage({ type: 'in-game', value: playing })
  }
  self.postMessage({ type: 'status', value: describe(online?.rewound ?? desk.board) })
  const value = table.preferences(online, desk.open)
  const fingerprint = JSON.stringify(value)
  if (fingerprint !== lastPreferences) {
    lastPreferences = fingerprint
    self.postMessage({ type: 'preferences', value })
  }
}

function connect(identity?: LoginAttempt) {
  const game = online
  if (!game || game.phase !== 'offline' || (game.needsLogin && !identity)) return
  let id = identity?.id
  function finishLogin() {
    if (id === undefined) return
    self.postMessage({
      type: 'login-result',
      id,
      handle: game?.registered ? game.guest : undefined,
      rejected: loginRejected(game?.authError),
    })
    id = undefined
  }
  if (!canConnect) {
    if (identity) {
      finishLogin()
      game.authError = game.message = 'Offline. Reconnect and sign in again.'
      app?.sync(undefined)
      publish()
    }
    return
  }
  clearTimeout(retryTimer)
  retryTimer = undefined
  closeFics?.()
  closeFics = connectFicsSocket(
    game,
    (previous) => {
      if (online !== game) return
      if (game.registered || game.phase === 'offline') finishLogin()
      if (game.phase === 'idle' && !connectedAt) connectedAt = Date.now()
      if (game.phase === 'offline') {
        if (connectedAt && Date.now() - connectedAt > 15000) attempts = 0
        connectedAt = 0
        if (canConnect && !game.needsLogin && attempts < 3) {
          retryTimer = setTimeout(() => connect(), 1000 * 2 ** attempts++)
        }
      }
      app?.sync(previous)
      publish()
    },
    identity?.login
  )
  identity = undefined
}

function makeOnline(saved?: Recovery['live']) {
  const game = new FicsGame()
  game.flat = local.flat
  game.battle = local.battle
  game.control = table.prefs.control
  game.phase = 'offline'
  game.message = 'Connecting to FICS…'
  game.reconnect = () => {
    if (game.needsLogin) return app?.invoke('account')
    attempts = 0
    connect()
  }
  if (saved && restoreBoard(game, saved.board)) {
    game.flip = saved.flip === true
    game.interrupted = true
  }
  return game
}

function showBoard() {
  app = mount({
    desk,
    table,
    initialView: viewport,
    onChanges: publish,
    onLayout(frame) {
      imageRows = frame.height / rowHeight
      self.postMessage({ type: 'layout', frame })
    },
  })
  publish()
}

async function changeMode(next: Preferences['mode'], seek?: BlitzControl, identity?: 'guest' | LoginAttempt) {
  if (!app || switching) return
  if (seek) table.prefs.control = seek
  if (next === table.prefs.mode && identity === undefined) {
    if (seek && online) {
      online.seek(seek)
      app.invoke('g')
    }
    return
  }
  switching = true
  desk.stop()
  desk.port.engine?.close()
  if (online) {
    if (identity === 'guest' || next === 'otb') self.postMessage({ type: 'forget-login' })
    local.flat = online.flat
    local.battle = online.battle
  }
  closeFics?.()
  closeFics = undefined
  clearTimeout(retryTimer)
  retryTimer = undefined
  attempts = connectedAt = 0
  app.stop()
  await app.done()
  table.prefs.mode = next
  online = next === 'fics' ? makeOnline() : undefined
  if (identity && online) {
    table.onConnect = identity === 'guest' ? undefined : 'account'
    online.needsLogin = identity !== 'guest'
    if (online.needsLogin) online.message = 'Signing in to FICS…'
  }
  const watch = table.onConnect === 'watch'
  desk.changed()
  showBoard()
  if (online) {
    connect(identity === 'guest' ? undefined : identity)
    if (seek) online.seek(seek)
    if (watch) online.listGames()
  }
  switching = false
}

self.addEventListener('message', ({ data }: MessageEvent<Message>) => {
  if (data.type === 'login' || data.type === 'logout') {
    if (
      !online ||
      switching ||
      !canChangeAccount(online) ||
      table.invitation ||
      (data.type === 'login' && !validLogin(data.login))
    ) {
      if (data.type === 'login') self.postMessage({ type: 'login-result', id: data.id })
      return
    }
    void changeMode('fics', undefined, data.type === 'login' ? data : 'guest').catch(reportError)
  } else if (data.type === 'notice') {
    table.notice = data.text
    app?.invalidate()
  } else if (data.type === 'note' || data.type === 'import') {
    if (!app || switching || isLive(online ?? local)) return
    if (data.type === 'note') {
      table.annotation(desk.study?.record ?? online ?? local, desk.board.history.length, data.text)
      table.notice = 'Game and note saved.'
    } else {
      const item = importPGN(data.text)
      const game = table.import(item)
      if (game && item) {
        desk.reviewAt(item.ply, game)
      } else table.notice = 'Could not open PGN. Choose a standard chess game.'
    }
    app.invalidate()
    publish()
  } else if (data.type === 'tool') {
    const result = !desk || switching ? { error: 'Board loading.' } : desk.tool(data.name, data.args)
    void Promise.resolve(result).then((value) => self.postMessage({ type: 'tool-result', id: data.id, result: value }))
  } else if (data.type === 'voice-setup' && desk?.open) {
    desk.voiceSetup(data.gpu)
  } else if (data.type === 'voice' && desk) {
    if (!data.active) desk.voiceSetup()
    desk.state.preparing = data.preparing
    desk.state.active = data.active
    desk.state.progress = data.progress
    desk.state.mic = data.mic
    desk.state.listening = data.listening
    desk.state.partial = data.partial
    app?.invalidate()
  } else if (data.type === 'editor' && desk?.open) {
    const { draft, focused, start, end, backward } = data
    const state = desk.state
    if (state.draft !== draft || state.start !== start || state.end !== end || state.focused !== focused)
      state.focus = -1
    Object.assign(state, { draft, focused, start, end, backward, blinkAt: Date.now() })
    app?.invalidate()
  } else if (data.type === 'desk' && desk) {
    if (data.key === 'toggle') desk.toggle()
    else if (desk.open && !switching) {
      if (data.key === 'interrupt') {
        desk.stop()
        app?.invalidate()
      } else if (data.key === 'submit') desk.submit(data.value ?? '')
      else if (data.key === 'action' && data.value) desk.action(data.value)
      else desk.key(data.key)
    }
  } else if (data.type === 'pointer') {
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
  } else if (data.type === 'viewport') {
    viewport = data.value
    app?.setViewport(viewport)
  } else if (data.type === 'start') {
    viewport = data.viewport
    table.touch = data.touch
    run(data).catch(reportError)
  }
})

// As in tui's live examples, install the TTY before loading the app.
async function run({
  columns,
  rows,
  flat,
  saved,
  audio,
  recovery,
  identity,
  entries,
  rivals,
  hash,
  opening,
}: Extract<Message, { type: 'start' }>) {
  table.configure({ ...saved, flat })
  table.entries = readEntries(entries)
  table.rivals.load(rivals)
  table.rivals.save = (data) => self.postMessage({ type: 'save-rivals', data })
  const link = parseLink(hash)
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
  if (restoreBoard(local, recovery?.local)) {
    local.restoreClock(recovery?.clock)
    local.restoreClaim(recovery?.claim)
  }
  if (link?.kind === 'invite') {
    table.invitation = link
    table.prefs.control = link.control
    table.prefs.mode = 'fics'
  } else if (link?.kind === 'finish') table.prefs.mode = 'otb'
  if (table.prefs.mode === 'fics') online = makeOnline(link ? undefined : recovery?.live)
  if (link || recovery?.live || (identity && !validLogin(identity.login))) identity = undefined
  if (online && !link && (recovery?.member === true || identity !== undefined)) {
    online.needsLogin = true
    if (identity) online.message = 'Signing in to FICS…'
    else online.authError = online.message = 'Sign in again or continue as a guest.'
    if (!online.interrupted) table.onConnect = 'account'
  }
  if (link) (online ?? local).flat = true
  if (opening && saved.intro && saved.motion && !online && !link) {
    table.opening = 'wait'
  }
  desk = new Desk(
    {
      game: () => online ?? local,
      engine: new Engine(webEngine),
      table,
      draw() {
        if (expanded !== desk.open) {
          expanded = desk.open
          self.postMessage({ type: 'expanded', value: expanded })
          if (app) publish()
        }
        app?.invalidate()
      },
      sync(previous) {
        app?.sync(previous, true)
        publish()
      },
      command: (key) => app?.invoke(key),
      mode: (next, seek) => {
        void changeMode(next, seek).catch(reportError)
      },
      post: (event) => self.postMessage(event),
    },
    audio
  )
  desk.state.commentary = saved.commentary
  if (saved.desk && !link) desk.toggle(true)
  showBoard()
  if (online) connect(identity ?? undefined)
  identity = undefined
  if (link?.kind === 'finish') desk.openPuzzle(link.game)
  if (hash && !link) self.postMessage({ type: 'link-error' })
  self.postMessage({ type: 'ready' })
}
