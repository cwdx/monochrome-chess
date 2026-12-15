/// <reference types="vite/client" />
import { WTerm } from '@wterm/dom'
import '@wterm/dom/src/terminal.css'
import { GhosttyCore } from '@wterm/ghostty'
import wasmPath from '@wterm/ghostty/ghostty-vt.wasm?url'
import { W, H } from './projection.ts'
import { preferenceCookie, readPreferences } from './preferences.ts'
import type { Recovery } from './recovery.ts'

import { registerChessTools } from './companion/webmcp.ts'
import { GameAudio } from './companion/audio.ts'
import { Voice } from './companion/voice.ts'
import { inputTop, inputRight, panelHeight } from './companion/panel.ts'

let height = H, visible = W
const screen = document.querySelector('main')!
function crop(width: number) {
  visible = width
  screen.style.setProperty('--aspect', String(width / height))
  screen.style.setProperty('--image-width', (W / width) * 100 + '%')
}
crop(W)

async function play() {
  const core = await GhosttyCore.load({ wasmPath })
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const audio = new GameAudio()
  const voice = new Voice(worker, audio)
  const toggle = document.querySelector<HTMLButtonElement>('#eve-toggle')!
  const access = document.querySelector<HTMLElement>('#eve-access section')!
  const entry = document.querySelector<HTMLInputElement>('#eve-input')!
  const actions = document.querySelector<HTMLElement>('#eve-actions')!
  const send = (key: string, value?: string) => worker.postMessage({type:'desk',key,value})
  toggle.onclick = () => send('toggle')
  access.onclick = event => {
    const action = (event.target as HTMLElement).dataset.command
    if (action) send('action',action)
  }
  // The hidden native editor handles IME, selection, clipboard and mobile
  // keyboard input. The terminal worker paints the actual field and caret.
  const editor = () => worker.postMessage({
    type:'editor', draft:entry.value, focused:document.activeElement === entry && document.hasFocus(),
    start:entry.selectionStart ?? 0, end:entry.selectionEnd ?? 0, backward:entry.selectionDirection === 'backward',
  })
  entry.oninput = () => { audio.interrupt(); editor() }
  entry.onfocus = entry.onblur = editor
  entry.addEventListener('selectionchange', editor)
  entry.onselect = editor
  window.addEventListener('focus', editor)
  window.addEventListener('blur', editor)
  entry.onkeydown = event => {
    if (event.isComposing) return
    if (['Escape','Enter','Tab','PageDown','ArrowUp','ArrowDown'].includes(event.key) ||
        (!entry.value && ['ArrowRight','ArrowLeft'].includes(event.key))) {
      event.preventDefault()
      send(event.key === 'Tab' && event.shiftKey ? 'left' : event.key.toLowerCase().replace('arrow',''))
    }
  }
  const host = document.querySelector<HTMLElement>('#terminal')!

  // Keep the terminal's image backing store at the original resolution.
  // The browser scales it to the viewport without resampling the artwork.
  const term = new WTerm(host, {
    core,
    cols: W / 8,
    rows: (H + panelHeight) / 16,
    autoResize: false,
    scrollbackLines: 0,
    maxImageWidth: W,
    maxImageHeight: H + panelHeight,
    cursorBlink: false,
    onData: (data) => worker.postMessage({ type: 'data', data }),
  })
  await term.init()
  host.querySelector('textarea')!.inputMode = 'none'
  term.focus()
  const focus = () => entry.focus({preventScroll:true})
  window.addEventListener('keydown', e => {
    if (e.isComposing) return
    if (!e.repeat) audio.unlock()
    if (e.code === 'Space' && e.ctrlKey) {
      e.stopPropagation()
      e.preventDefault()
      if (!e.repeat) {
        if (access.hidden) send('toggle')
        void voice.start(false,true)
      }
    } else if (e.target !== entry && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (e.key === '/' || (e.key.toLowerCase() === 'e' && access.hidden)) {
        e.preventDefault()
        e.stopPropagation()
        if (access.hidden) send('toggle')
        else focus()
      } else if (!access.hidden && (e.key === 'Escape' || e.key.length === 1 || e.key.startsWith('Arrow') || e.key === 'Enter')) {
        if ((e.target as Element).tagName === 'BUTTON' && e.key === 'Enter') return
        e.stopPropagation()
        e.preventDefault()
        focus()
        if (e.key.length === 1) {
          entry.value += e.key
          editor()
        } else send(e.key.toLowerCase().replace('arrow',''))
      }
    }
  }, true)
  window.addEventListener('keyup', e => { if (e.code === 'Space') voice.release() })
  window.addEventListener('pagehide', () => { voice.stop(); audio.interrupt() })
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
    if (data.type === 'ready') {
      if (new URLSearchParams(location.search).get('eve') === '1') send('toggle')
      void registerChessTools(worker).catch(error => console.warn('WebMCP unavailable', error))
    } else if (data.type === 'expanded') {
      height = data.value ? H + panelHeight : H
      crop(visible)
      toggle.setAttribute('aria-expanded', String(data.value))
      access.hidden = !data.value
      screen.style.cursor = ''
      if (data.value) voice.warm()
      if (data.value && matchMedia('(pointer:fine)').matches) focus()
    } else if (data.type === 'announce') {
      access.querySelector('output')!.textContent = data.text
      actions.replaceChildren(...data.actions.map(([label, command]: string[]) => {
        const button = document.createElement('button')
        button.textContent = label
        button.dataset.command = command
        return button
      }))
      if (data.speak) audio.say(data.text)
    } else if (data.type === 'audio') audio.configure(data)
    else if (data.type === 'sound') audio.play(data.name)
    else if (data.type === 'download') voice.download(data.cpu)
    else if (data.type === 'stop-mic') voice.stop()
    else if (data.type === 'microphone') void voice.start(data.continuous)
    else if (data.type === 'focus') focus()
    else if (data.type === 'caret') {
      focus()
      entry.setSelectionRange(data.index, data.index)
      editor()
    } else if (data.type === 'clear-input') { entry.value = ''; editor() }
    else if (data.type === 'close-input') {
      entry.value = ''
      voice.stop()
      audio.interrupt()
      term.focus()
    } else if (data.type === 'crop') crop(data.width)
    else if (data.type === 'preferences') document.cookie = preferenceCookie(data.value) + (location.protocol === 'https:' ? '; Secure' : '')
    else if (data.type === 'checkpoint') {
      voice.changed()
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
  worker.postMessage({ type: 'start', columns: term.cols, rows: term.rows, flat, portrait: portrait.matches, saved, recovery, audio: audio.settings })
  const checkNetwork = () => worker.postMessage({ type: 'network', online: navigator.onLine })
  window.addEventListener('online', checkNetwork)
  window.addEventListener('offline', checkNetwork)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkNetwork()
    else { voice.stop(); audio.interrupt() }
  })
  portrait.onchange = () => worker.postMessage({ type: 'portrait', value: portrait.matches })

  // A click on a character needs more precision than a terminal cell.
  function pointer(event: PointerEvent, action: 'press' | 'move' | 'release') {
    if (!event.isPrimary || (action !== 'move' && event.button !== 0)) return
    if (action === 'press') {
      event.preventDefault()
      screen.setPointerCapture(event.pointerId)
      audio.unlock()
      audio.interrupt()
      if (access.hidden) term.focus()
    }
    const rect = host.getBoundingClientRect()
    const x = Math.floor(((event.clientX - rect.left) * W) / rect.width)
    const y = Math.floor(((event.clientY - rect.top) * height) / rect.height)
    const inField = !access.hidden && y >= H + inputTop && x < inputRight(visible)
    const cursor = inField ? 'text' : y >= H + 96 || y < 21 ? 'pointer' : ''
    if (screen.style.cursor !== cursor) screen.style.cursor = cursor
    if (action === 'press') {
      if (inField) focus()
      else if (y < H && document.activeElement === entry) term.focus()
    }
    const bounds = screen.getBoundingClientRect()
    const inside = event.clientX >= bounds.left && event.clientX < bounds.right &&
      event.clientY >= bounds.top && event.clientY < bounds.bottom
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
