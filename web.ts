/// <reference types="vite/client" />
import { WTerm } from '@wterm/dom'
import '@wterm/dom/src/terminal.css'
import { GhosttyCore } from '@wterm/ghostty'
import wasmPath from '@wterm/ghostty/ghostty-vt.wasm?url'
import { W, H } from './projection.ts'
import { preferenceCookie, readPreferences } from './preferences.ts'
import type { Recovery } from './recovery.ts'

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
  term.focus()
  const saved = readPreferences(document.cookie)
  const status = document.querySelector<HTMLOutputElement>('#live-status')!
  const storageKey = 'rook-crown-board-v1'
  let recovery: Recovery | undefined
  try { recovery = JSON.parse(sessionStorage.getItem(storageKey) || 'null') ?? undefined } catch {}
  const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ''
  }
  worker.onmessage = ({ data }) => {
    if (data.type === 'crop') crop(data.width)
    else if (data.type === 'preferences') document.cookie = preferenceCookie(data.value) + (location.protocol === 'https:' ? '; Secure' : '')
    else if (data.type === 'checkpoint') {
      try { sessionStorage.setItem(storageKey, JSON.stringify(data.value)) } catch {}
    } else if (data.type === 'in-game') {
      if (data.value) window.addEventListener('beforeunload', warnBeforeLeaving)
      else window.removeEventListener('beforeunload', warnBeforeLeaving)
    } else if (data.type === 'status') {
      if (status.textContent !== data.value) status.textContent = data.value
    } else if (typeof data === 'string' || data instanceof Uint8Array) term.write(data)
  }
  worker.onerror = fail
  const view = new URLSearchParams(location.search).get('view')
  const flat = view === '2d' || (view !== '3d' && saved.flat)
  const portrait = matchMedia('(max-width: 639px) and (max-aspect-ratio: 1/1)')
  worker.postMessage({ type: 'start', columns: term.cols, rows: term.rows, flat, portrait: portrait.matches, saved, recovery })
  const checkNetwork = () => worker.postMessage({ type: 'network', online: navigator.onLine })
  window.addEventListener('online', checkNetwork)
  window.addEventListener('offline', checkNetwork)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkNetwork()
  })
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
    const visible = screen.getBoundingClientRect()
    const inside = event.clientX >= visible.left && event.clientX < visible.right &&
      event.clientY >= visible.top && event.clientY < visible.bottom
    worker.postMessage({ type: 'pointer', action, x: action === 'release' && !inside ? -1 : x, y })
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
