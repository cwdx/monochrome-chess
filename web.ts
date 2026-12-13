/// <reference types="vite/client" />
import { WTerm } from '@wterm/dom'
import '@wterm/dom/src/terminal.css'
import { GhosttyCore } from '@wterm/ghostty'
import wasmPath from '@wterm/ghostty/ghostty-vt.wasm?url'
import { W, H } from './projection.ts'

const screen = document.querySelector('main')!
screen.style.setProperty('--aspect', String(W / H))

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
  worker.onmessage = ({ data }) => term.write(data)
  worker.onerror = fail
  worker.postMessage({ type: 'start', columns: term.cols, rows: term.rows })

  // A click on a character needs more precision than a terminal cell.
  function pointer(event: PointerEvent, action: 'press' | 'move' | 'release') {
    if (!event.isPrimary || (action !== 'move' && event.button !== 0)) return
    if (action === 'press') {
      event.preventDefault()
      screen.setPointerCapture(event.pointerId)
      term.focus()
    }
    const rect = screen.getBoundingClientRect()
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
