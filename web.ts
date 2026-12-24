/// <reference types="vite/client" />
import { WTerm } from '@wterm/dom'
import '@wterm/dom/src/terminal.css'
import { GhosttyCore } from '@wterm/ghostty'
import wasmPath from '@wterm/ghostty/ghostty-vt.wasm?url'
import { classic } from './projection.ts'
import { preferenceCookie, readPreferences } from './preferences.ts'
import type { Recovery } from './recovery.ts'

import { registerChessTools } from './companion/webmcp.ts'
import { accountDialog } from './web-account.ts'
import { gameFiles, rivalsKey } from './web-files.ts'
import { sheet } from './web-sheet.ts'
import { prepareIntroAudio, playIntroAudio } from './intro-audio.ts'
import { GameAudio } from './companion/audio.ts'
import { editorLine } from './companion/editor.ts'
import { Voice } from './companion/voice.ts'
import { editorBounds, contains, logical, maxExtent, rowHeight, fitImage, type Layout } from './layout.ts'

let frame: Layout = { ...classic, board: classic, scale: 1 }
const screen = document.querySelector('main')!

async function play() {
  const core = await GhosttyCore.load({ wasmPath })
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const audio = new GameAudio()
  const voice = new Voice(worker, audio)
  const files = gameFiles(worker)
  const account = accountDialog(worker, () => term.focus())
  let stopIntro: ReturnType<typeof playIntroAudio> | undefined
  let opening = false
  let playingIntro = false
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
    onData: (data) => {
      if (!account.dialog.open && !files.dialog.open) worker.postMessage({ type: 'data', data })
    },
  })
  await term.init()
  host.querySelector('textarea')!.inputMode = 'none'
  term.focus()
  const grid = host.querySelector<HTMLElement>('.term-grid')!
  function fitBoard() {
    const area = fitImage(screen.getBoundingClientRect(), frame)
    for (const [name, value] of Object.entries(area)) {
      grid.style.setProperty('--play-' + name, value + 'px')
    }
  }
  const focus = () => entry.focus({ preventScroll: true })
  window.addEventListener(
    'keydown',
    (e) => {
      if (account.dialog.open || files.dialog.open || e.isComposing) return
      if (opening) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
          if (playingIntro) stopIntro?.()
          audio.unlock()
          worker.postMessage({ type: 'data', data: e.key === 'Escape' ? '\x1b' : ' ' })
        }
        return
      }
      if (!e.repeat) audio.unlock()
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
  let boardStatus = ''
  const storageKey = 'rook-crown-board-v1'
  let recovery: Recovery | undefined
  try {
    recovery = JSON.parse(sessionStorage.getItem(storageKey) || 'null') ?? undefined
  } catch {}
  const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ''
  }
  async function reset() {
    // Stop pending saves before removing the recovery position and library.
    worker.onmessage = null
    worker.terminate()
    silence()
    account.forget()
    try {
      for (const name of ['rook-crown', 'rook-audio']) document.cookie = name + '=; Path=/; Max-Age=0'
      sessionStorage.removeItem(storageKey)
      files.reset()
      await voice.clearCache()
    } catch {
      const warning = sheet('#reset-warning', worker)
      warning.showModal()
      await new Promise((resolve) => (warning.onclose = resolve))
    }
    location.replace(location.origin + location.pathname)
  }
  worker.onmessage = ({ data }) => {
    if (data.type === 'reset') return void reset()
    if (data.type === 'ready') {
      void registerChessTools(worker).catch((error) => console.warn('WebMCP unavailable', error))
    } else if (data.type === 'login-result') {
      void account.result(data.id, data.handle, data.rejected)
    } else if (data.type === 'forget-login') {
      account.forget()
    } else if (data.type === 'account') {
      silence()
      if (data.action === 'logout') worker.postMessage({ type: 'logout' })
      else account.open(data.action === 'register')
    } else if (data.type === 'modal') {
      modal = data.active
      if (modal && !account.dialog.open && !files.dialog.open) term.focus()
    } else if (data.type === 'intro') {
      const mix = { music: saved.music, sounds: audio.settings.sounds }
      playingIntro = data.event === 'play'
      opening = data.event === 'ready' || playingIntro
      if (data.event === 'ready') {
        status.textContent = 'ChessDuel 64. Intro starts automatically. Tap to start now or press Escape to skip.'
        setTimeout(() => {
          if (opening && (mix.music || mix.sounds)) prepareIntroAudio(mix)
        }, 0)
      } else if (data.event === 'play') {
        stopIntro?.()
        term.focus()
        status.textContent = 'Tap or press any key to skip the introduction.'
        const ctx = !document.hidden && (mix.music || mix.sounds) && audio.unlock()
        if (ctx) stopIntro = playIntroAudio(ctx, 0, mix)
      } else {
        stopIntro?.(data.event === 'done')
        status.textContent =
          boardStatus || 'ChessDuel 64. Use the arrow keys and Enter to move. Press / for The Vizier.'
      }
    } else if (data.type === 'share') files.share(data.hash)
    else if (data.type === 'platform') files.install()
    else if (data.type === 'pgn') files.export(data.text)
    else if (data.type === 'import') files.import()
    else if (data.type === 'note') files.note(data.text)
    else if (data.type === 'save-library') files.save(data.entries)
    else if (data.type === 'save-rivals') files.save(data.data, rivalsKey)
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
    } else if (data.type === 'layout') {
      frame = data.frame
      fitBoard()
    } else if (data.type === 'preferences') {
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
      boardStatus = data.value
      if (!opening) status.textContent = boardStatus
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
  const measure = () => ({
    width: Math.max(1, screen.clientWidth),
    height: Math.max(1, screen.clientHeight),
  })
  const resize = () => {
    const view = window.visualViewport
    // Folding or rotating can report a non-unit scale long after the old
    // viewport disappeared. Clear old dimensions on every resize.
    // Keep deliberate pinch zoom under the browser's control.
    if (view && Math.abs(view.scale - 1) < 0.02 && view.width > 0 && view.height > 0) {
      screen.style.height = Math.min(view.height, window.innerHeight) + 'px'
      screen.style.width = Math.min(view.width, window.innerWidth) + 'px'
      screen.style.top = view.offsetTop + 'px'
      screen.style.left = view.offsetLeft + 'px'
    } else {
      for (const name of ['height', 'width', 'top', 'left']) screen.style.removeProperty(name)
    }
    document.body.style.setProperty('--view-height', screen.style.height || '100dvh')
    document.body.style.setProperty('--view-top', screen.style.top || '0px')
    fitBoard()
  }
  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('pageshow', resize)
  window.visualViewport?.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('scroll', resize)
  worker.postMessage({
    type: 'start',
    // Never sign into a challenge, a shared finish or an interrupted game.
    identity: saved.mode === 'fics' && !hash && !recovery?.live ? await account.restore() : undefined,
    touch: matchMedia('(any-pointer: coarse)').matches,
    columns: term.cols,
    rows: term.rows,
    viewport: measure(),
    saved,
    recovery,
    audio: audio.settings,
    hash,
    opening,
    entries: files.read(),
    rivals: files.read(rivalsKey),
  })
  new ResizeObserver(() => {
    fitBoard()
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
  let finger: { x: number; y: number } | undefined
  function pointer(event: PointerEvent, action: 'press' | 'move' | 'release') {
    if (!event.isPrimary || (action !== 'move' && event.button !== 0)) return
    if (action === 'press') {
      event.preventDefault()
      screen.setPointerCapture(event.pointerId)
      if (playingIntro) stopIntro?.()
      audio.unlock()
      audio.interrupt()
      if (access.hidden) term.focus()
    }
    // A touch gesture grants audio playback on release in some browsers.
    if (opening && action === 'release' && event.pointerType === 'touch') audio.unlock()
    // Measure the same rectangle the player sees. A small wobble on lift
    // should still hit the original control, even on a downscaled court.
    const rect = grid.getBoundingClientRect()
    let { clientX, clientY } = event
    if (action === 'press') finger = event.pointerType === 'touch' ? { x: clientX, y: clientY } : undefined
    else if (finger) {
      if (Math.hypot(clientX - finger.x, clientY - finger.y) < 8) {
        if (action === 'move') return
        clientX = finger.x
        clientY = finger.y
      }
      finger = undefined
    }
    const x = Math.floor(((clientX - rect.left) * frame.width) / rect.width)
    const y = Math.floor(((clientY - rect.top) * frame.height) / rect.height)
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
    if (!event.isPrimary) return
    finger = undefined
    worker.postMessage({ type: 'pointer', action: 'release', x: -1, y: -1 })
  }
}

function fail(error: unknown) {
  console.error(error)
  screen.textContent = 'Unable to load the game. Reload to try again.'
}

play().catch(fail)
