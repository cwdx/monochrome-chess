/// <reference types="vite/client" />
import { WTerm } from '@wterm/dom'
import '@wterm/dom/src/terminal.css'
import { GhosttyCore } from '@wterm/ghostty'
import wasmPath from '@wterm/ghostty/ghostty-vt.wasm?url'
import { W, H } from './projection.ts'
import { blitzControls, isBlitzControl, type FicsGame } from './fics-game.ts'
import { preferenceCookie, readPreferences } from './preferences.ts'

const screen = document.querySelector('main')!
function crop(width: number) {
  screen.style.setProperty('--aspect', String(width / H))
  screen.style.setProperty('--image-width', (W / width) * 100 + '%')
}
crop(W)

async function play() {
  const core = await GhosttyCore.load({ wasmPath })
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const host = document.querySelector<HTMLElement>('#terminal')!

  // Keep the terminal's image backing store at the original resolution.
  // The browser scales it to the viewport without resampling the artwork.
  const term = new WTerm(host, {
    core,
    cols: W / 8,
    rows: H / 16,
    autoResize: false,
    scrollbackLines: 0,
    maxImageWidth: W,
    maxImageHeight: H,
    cursorBlink: false,
    onData: (data) => worker.postMessage({ type: 'data', data }),
  })
  await term.init()
  host.querySelector('textarea')!.inputMode = 'none'
  const saved = readPreferences(document.cookie)
  const otb = document.querySelector<HTMLButtonElement>('#otb-mode')!
  const live = document.querySelector<HTMLButtonElement>('#fics-mode')!
  const control = document.querySelector<HTMLSelectElement>('#time-control')!
  const controls = document.querySelector<HTMLElement>('#live-controls')!
  const find = document.querySelector<HTMLButtonElement>('#find-opponent')!
  const resign = document.querySelector<HTMLButtonElement>('#resign-game')!
  const status = document.querySelector<HTMLOutputElement>('#live-status')!
  let mode: 'otb' | 'fics' = 'otb'
  let phase: FicsGame['phase'] = 'offline'
  for (const value of blitzControls) control.add(new Option(value, value, value === saved.control, value === saved.control))
  function setMode(next: typeof mode) {
    if (next === mode || (phase === 'playing' && !confirm('Leave the active FICS game?'))) return
    otb.disabled = live.disabled = true
    worker.postMessage({ type: 'mode', value: next })
  }
  function action(value: 'find' | 'cancel' | 'resign' | 'control') {
    if (isBlitzControl(control.value)) worker.postMessage({ type: 'fics', action: value, control: control.value })
  }
  otb.onclick = () => setMode('otb')
  live.onclick = () => setMode('fics')
  find.onclick = () => action(phase === 'seeking' ? 'cancel' : 'find')
  control.onchange = () => action('control')
  resign.onclick = () => { if (confirm('Resign this FICS game?')) action('resign') }
  worker.onmessage = ({ data }) => {
    if (data.type === 'crop') crop(data.width)
    else if (data.type === 'preferences') document.cookie = preferenceCookie(data.value) + (location.protocol === 'https:' ? '; Secure' : '')
    else if (data.type === 'mode-ready') {
      mode = data.mode
      otb.disabled = live.disabled = false
      controls.hidden = mode !== 'fics'
      otb.setAttribute('aria-pressed', String(mode === 'otb'))
      live.setAttribute('aria-pressed', String(mode === 'fics'))
      if (mode === 'otb') {
        status.textContent = ''
        phase = 'offline'
      }
      term.focus()
    } else if (data.type === 'fics-state' && mode === 'fics') {
      phase = data.phase
      const message = data.message || 'Your move'
      if (status.textContent !== message) status.textContent = message
      const playing = phase === 'playing'
      const connecting = phase === 'connecting'
      const seeking = phase === 'seeking'
      find.hidden = playing
      find.disabled = connecting
      find.textContent = seeking ? 'Cancel search' : 'Find opponent'
      control.disabled = playing || connecting || seeking
      resign.hidden = !playing
    } else if (typeof data === 'string' || data instanceof Uint8Array) term.write(data)
  }
  worker.onerror = fail
  const view = new URLSearchParams(location.search).get('view')
  const flat = view === '2d' || (view !== '3d' && saved.flat)
  const portrait = matchMedia('(max-width: 639px) and (max-aspect-ratio: 1/1)')
  worker.postMessage({ type: 'start', columns: term.cols, rows: term.rows, flat, portrait: portrait.matches, saved })
  portrait.onchange = () => worker.postMessage({ type: 'portrait', value: portrait.matches })

  // A click on a character needs more precision than a terminal cell.
  function pointer(event: PointerEvent, action: 'press' | 'move' | 'release') {
    if (!event.isPrimary || (action !== 'move' && event.button !== 0)) return
    if (action === 'press') {
      event.preventDefault()
      screen.setPointerCapture(event.pointerId)
      term.focus()
    }
    const rect = host.getBoundingClientRect()
    const x = Math.floor(((event.clientX - rect.left) * W) / rect.width)
    const y = Math.floor(((event.clientY - rect.top) * H) / rect.height)
    worker.postMessage({ type: 'pointer', action, x, y })
  }
  screen.onpointerdown = (event) => pointer(event, 'press')
  screen.onpointermove = (event) => pointer(event, 'move')
  screen.onpointerup = (event) => pointer(event, 'release')
  screen.onpointercancel = (event) => {
    if (event.isPrimary) worker.postMessage({ type: 'pointer', action: 'release', x: -1, y: -1 })
  }
}

function fail(error: unknown) {
  console.error(error)
  screen.textContent = 'Unable to load the game. Reload to try again.'
}

play().catch(fail)
