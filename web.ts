/// <reference types="vite/client" />
import { WTerm } from '@wterm/dom'
import '@wterm/dom/src/terminal.css'
import { GhosttyCore } from '@wterm/ghostty'
import wasmPath from '@wterm/ghostty/ghostty-vt.wasm?url'
import { classic } from './projection.ts'
import { preferenceCookie, readPreferences } from './preferences.ts'
import type { Recovery } from './recovery.ts'

import { registerChessTools } from './companion/webmcp.ts'
import { gameFiles } from './web-files.ts'
import { prepareIntroAudio, playIntroAudio } from './intro-audio.ts'
import { GameAudio } from './companion/audio.ts'
import { editorLine } from './companion/editor.ts'
import { Voice } from './companion/voice.ts'
import { editorBounds, contains, logical, maxExtent, rowHeight, type Layout } from './layout.ts'

let frame: Layout = { ...classic, board: classic, scale: 1 }
const screen = document.querySelector('main')!

async function play() {
  const core = await GhosttyCore.load({ wasmPath })
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const audio = new GameAudio()
  const voice = new Voice(worker, audio)
  const files = gameFiles(worker)
  let stopIntro: (() => void) | undefined
  let opening = false
  let modal = false
  let focusWhenOpen = false
  let previewing = false
  const release = () => {
    if (previewing) send('release')
    previewing = false
  }
  const toggle = document.querySelector<HTMLButtonElement>('#eve-toggle')!
  const access = document.querySelector<HTMLElement>('#eve-access section')!
  const entry = document.querySelector<HTMLInputElement>('#eve-input')!
  const actions = document.querySelector<HTMLElement>('#eve-actions')!
  const send = (key: string, value?: string) => worker.postMessage({ type: 'desk', key, value })
  toggle.onclick = () => send('toggle')
  access.onclick = (event) => {
    const action = (event.target as HTMLElement).dataset.command
    if (action) send('action', action)
  }
  // The hidden native editor handles IME, selection, clipboard and mobile
  // keyboard input. The terminal worker paints the actual field and caret.
  const editor = () =>
    worker.postMessage({
      type: 'editor',
      draft: entry.value,
      focused: document.activeElement === entry && document.hasFocus(),
      start: entry.selectionStart ?? 0,
      end: entry.selectionEnd ?? 0,
      backward: entry.selectionDirection === 'backward',
    })
  entry.oninput = () => {
    audio.interrupt()
    editor()
  }
  entry.onfocus = entry.onblur = editor
  entry.addEventListener('selectionchange', editor)
  entry.onselect = editor
  window.addEventListener('focus', editor)
  window.addEventListener('blur', editor)
  entry.onkeydown = (event) => {
    if (event.isComposing) return
    if (
      ['Escape', 'Enter', 'Tab', 'PageDown', 'ArrowUp', 'ArrowDown'].includes(event.key) ||
      (!entry.value && ['ArrowRight', 'ArrowLeft'].includes(event.key))
    ) {
      event.preventDefault()
      send(event.key === 'Tab' && event.shiftKey ? 'left' : event.key.toLowerCase().replace('arrow', ''))
    }
  }
  const host = document.querySelector<HTMLElement>('#terminal')!

  // Keep the terminal grid stable. The worker fits its single Kitty image
  // to the window, independently of the terminal's character cell ratio.
  host.style.setProperty('--terminal-height', maxExtent + 'px')
  const term = new WTerm(host, {
    core,
    cols: maxExtent / 8,
    rows: maxExtent / rowHeight,
    autoResize: false,
    scrollbackLines: 0,
    maxImageWidth: maxExtent,
    maxImageHeight: maxExtent,
    cursorBlink: false,
    onData: (data) => worker.postMessage({ type: 'data', data }),
  })
  await term.init()
  host.querySelector('textarea')!.inputMode = 'none'
  term.focus()
  const focus = () => entry.focus({ preventScroll: true })
  window.addEventListener(
    'keydown',
    (e) => {
      if (files.dialog.open || e.isComposing) return
      if (!e.repeat) audio.unlock()
      if (opening) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))
          worker.postMessage({ type: 'data', data: e.key === 'Escape' ? '\x1b' : ' ' })
        return
      }
      if (modal) return
      if (e.code === 'Space' && e.altKey && !access.hidden) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) {
          previewing = true
          send('preview')
        }
        return
      }
      if (e.code === 'Space' && e.ctrlKey) {
        e.stopPropagation()
        e.preventDefault()
        if (!e.repeat) {
          if (access.hidden) send('toggle')
          void voice.start(false, true)
        }
      } else if (e.target !== entry && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (e.key === '/' || (e.key.toLowerCase() === 'e' && access.hidden)) {
          e.preventDefault()
          e.stopPropagation()
          if (access.hidden) {
            focusWhenOpen = true
            send('toggle')
          } else focus()
        }
      }
    },
    true
  )
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      voice.release()
      release()
    }
  })
  window.addEventListener('blur', release)
  const silence = () => {
    voice.stop()
    audio.interrupt()
    stopIntro?.()
    release()
  }
  window.addEventListener('pagehide', silence)
  const saved = readPreferences(document.cookie)
  if (
    matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !/(?:^|; *)rook-crown=.*?%22motion%22/i.test(document.cookie)
  ) {
    saved.motion = false
  }
  const status = document.querySelector<HTMLOutputElement>('#live-status')!
  const storageKey = 'rook-crown-board-v1'
  let recovery: Recovery | undefined
  try {
    recovery = JSON.parse(sessionStorage.getItem(storageKey) || 'null') ?? undefined
  } catch {}
  const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ''
  }
  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') {
      void registerChessTools(worker).catch((error) => console.warn('WebMCP unavailable', error))
    } else if (data.type === 'modal') {
      modal = data.active
      if (modal) term.focus()
    } else if (data.type === 'intro') {
      const mix = { music: saved.music, sounds: audio.settings.sounds }
      opening = data.event === 'ready' || data.event === 'play'
      if (data.event === 'ready') {
        status.textContent = 'ChessDuel 64. Press any key to start or Escape to skip.'
        setTimeout(() => {
          if (opening) prepareIntroAudio(mix)
        }, 0)
      } else if (data.event === 'play') {
        stopIntro?.()
        term.focus()
        status.textContent = 'Press any key to skip the introduction.'
        const ctx = !document.hidden && (mix.music || mix.sounds) && audio.unlock()
        if (ctx) stopIntro = playIntroAudio(ctx, 0, mix)
      } else {
        if (data.event === 'skip') stopIntro?.()
        status.textContent = 'ChessDuel 64. Use the arrow keys and Enter to move. Press / for The Vizier.'
      }
    } else if (data.type === 'share') files.share(data.hash)
    else if (data.type === 'pgn') files.export(data.text)
    else if (data.type === 'import') files.import()
    else if (data.type === 'note') files.note(data.text)
    else if (data.type === 'save-library') files.save(data.entries)
    else if (data.type === 'say') audio.say(data.text)
    else if (data.type === 'link-error')
      worker.postMessage({ type: 'notice', text: 'This link is invalid. Ask for a new one.' })
    else if (data.type === 'expanded') {
      toggle.setAttribute('aria-expanded', String(data.value))
      access.hidden = !data.value
      screen.style.cursor = ''
      if (data.value) voice.warm()
      if (data.value && (focusWhenOpen || matchMedia('(pointer:fine)').matches)) focus()
      focusWhenOpen = false
    } else if (data.type === 'announce') {
      access.querySelector('output')!.textContent = data.text
      actions.replaceChildren(
        ...data.actions.map(([label, command]: string[]) => {
          const button = document.createElement('button')
          button.textContent = label
          button.dataset.command = command
          return button
        })
      )
      if (data.speak) audio.say(data.text)
    } else if (data.type === 'audio') {
      if (!data.sounds) stopIntro?.()
      audio.configure(data)
    } else if (data.type === 'sound') audio.play(data.name)
    else if (data.type === 'download') voice.download(data.cpu)
    else if (data.type === 'stop-mic') voice.stop()
    else if (data.type === 'microphone') void voice.start(data.continuous)
    else if (data.type === 'focus') focus()
    else if (data.type === 'compose') {
      entry.value = data.text
      focus()
      editor()
    } else if (data.type === 'clear-input') {
      entry.value = ''
      editor()
    } else if (data.type === 'close-input') {
      entry.value = ''
      voice.stop()
      audio.interrupt()
      term.focus()
    } else if (data.type === 'layout') frame = data.frame
    else if (data.type === 'preferences') {
      if (saved.music && !data.value.music) stopIntro?.()
      Object.assign(saved, data.value)
      document.cookie = preferenceCookie(data.value) + (location.protocol === 'https:' ? '; Secure' : '')
    } else if (data.type === 'checkpoint') {
      voice.changed()
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(data.value))
      } catch {}
    } else if (data.type === 'in-game') {
      if (data.value) window.addEventListener('beforeunload', warnBeforeLeaving)
      else window.removeEventListener('beforeunload', warnBeforeLeaving)
    } else if (data.type === 'status') {
      if (!opening && status.textContent !== data.value) status.textContent = data.value
    } else if (typeof data === 'string' || data instanceof Uint8Array) term.write(data)
  }
  worker.onerror = fail
  // Consume deep links once. Reloading should restore subsequent choices.
  const url = new URL(location.href)
  const view = url.searchParams.get('view')
  const desk = url.searchParams.get('desk') ?? url.searchParams.get('eve')
  if (desk === '0' || desk === '1') {
    saved.desk = desk === '1'
    url.searchParams.delete('desk')
    url.searchParams.delete('eve')
  }
  if (view === '2d' || view === '3d') {
    saved.flat = view === '2d'
    url.searchParams.delete('view')
  }
  const hash = /^#(challenge|finish)=/.test(url.hash) ? url.hash : ''
  if (hash) url.hash = ''
  opening =
    !hash &&
    !view &&
    desk === null &&
    !saved.desk &&
    !recovery &&
    saved.mode === 'otb' &&
    saved.intro &&
    saved.motion &&
    url.searchParams.get('intro') !== '0'
  if (url.href !== location.href) history.replaceState(history.state, '', url)
  const measure = () => ({ width: screen.clientWidth, height: screen.clientHeight })
  const keyboard = () => {
    if (!window.visualViewport || window.visualViewport.scale !== 1) return
    screen.style.height = window.visualViewport.height + 'px'
    screen.style.top = window.visualViewport.offsetTop + 'px'
  }
  keyboard()
  window.visualViewport?.addEventListener('resize', keyboard)
  window.visualViewport?.addEventListener('scroll', keyboard)
  worker.postMessage({
    type: 'start',
    columns: term.cols,
    rows: term.rows,
    flat: saved.flat,
    viewport: measure(),
    saved,
    recovery,
    audio: audio.settings,
    hash,
    opening,
    entries: files.read(),
  })
  new ResizeObserver(() => {
    const value = measure()
    if (value.width > 0 && value.height > 0) worker.postMessage({ type: 'viewport', value })
  }).observe(screen)
  const checkNetwork = () => worker.postMessage({ type: 'network', online: navigator.onLine })
  window.addEventListener('online', checkNetwork)
  window.addEventListener('offline', checkNetwork)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkNetwork()
    else silence()
  })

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
    const rect = screen.getBoundingClientRect()
    const x = Math.floor(((event.clientX - rect.left) * frame.width) / rect.width)
    const y = Math.floor(((event.clientY - rect.top) * frame.height) / rect.height)
    const r = frame.desk
    const inDesk = contains(r, x, y)
    const field = inDesk ? editorBounds(logical(r, frame.scale)) : undefined
    const inField = inDesk && contains(field, (x - r.x) / frame.scale, (y - r.y) / frame.scale)
    const cursor = inField
      ? 'text'
      : (inDesk ? y - r.y < 22 * frame.scale || y - r.y >= r.height - 99 * frame.scale : y < 21)
        ? 'pointer'
        : ''
    if (screen.style.cursor !== cursor) screen.style.cursor = cursor
    if (action === 'press') {
      if (inField && !opening && !modal) {
        const pos = entry.selectionDirection === 'backward' ? entry.selectionStart : entry.selectionEnd
        const index = editorLine(entry.value, pos ?? 0, field.width).caretAt((x - r.x) / frame.scale)
        focus()
        entry.setSelectionRange(index, index)
        editor()
        return
      }
      if (!inDesk && document.activeElement === entry) term.focus()
    }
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
