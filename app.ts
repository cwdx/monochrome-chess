import type { Desk } from './companion/desk.ts'
import { arrange, contains, logical, type Layout } from './layout.ts'
import { RecordPanel } from './record.ts'
import { createImage, drawImage, updateImage, runApp, type AppOptions, type Frame } from 'tui'
import { Game, computer, promotions } from './game.ts'
import { sequence, type Sequence } from './animation.ts'
import { H, W, classic, type Extent, center, flatHit, hit, orient } from './projection.ts'
import { Surface, CLEAR } from './ink.ts'
import { Scene } from './scene.ts'
import { MenuBar } from './menu.ts'
import { FicsGame, blitzControls, isBlitzControl } from './fics-game.ts'
import type { DragPreview } from './board-input.ts'

type PlayMode = 'otb' | 'fics'

function viewport(f: Frame) {
  const { columns, rows } = f.rect
  const aspect = f.graphics && f.cellSize ? f.cellSize.height / f.cellSize.width : 2
  const w = Math.min(297, columns, Math.round((rows * aspect * W) / H))
  const h = Math.min(297, rows, Math.round((w * H) / W / aspect))
  return { x: (columns - w) >> 1, y: (rows - h) >> 1, columns: w, rows: h }
}

export function options(g = new Game(), clock = () => new Date(), onLayout?: (frame: Layout) => void, onChanges?: () => void, onMode?: (mode: PlayMode) => void, desk?: Desk, initialView: Extent = classic) {
  const fics = g instanceof FicsGame ? g : undefined
  let scene = new Scene()
  let screen = initialView
  let frame: Layout = { ...classic, board: classic, scale: 1 }
  let record: RecordPanel | undefined
  let overlay: Surface | undefined
  const compose = (s: Surface, x = 0, y = 0) => {
    if (frame.scale === 2) s.doubleInto(rgba, frame.width, x, y)
    else s.rgba(rgba, frame.width, x, y)
  }
  let sizeChanged = true, flat = g.flat
  const menu = new MenuBar()
  if (fics && onMode && !fics.interrupted) menu.sheet = 'lobby'
  let seenResult: ReturnType<Game['result']>
  let resultShown = false
  let rgba = new Uint8Array(W * H * 4)
  const image = createImage(rgba, W, H)
  let cursor = false,
    dirty = true,
    minute = -1
  let redraw = () => {},
    quit = () => {}
  let press: { from: number; x: number; y: number; tapAgain: boolean } | undefined
  let drag: DragPreview | undefined
  // A drop has already travelled to its destination. Keep a display-only
  // position while choosing a promotion or waiting for the server to echo it.
  let dropped: Game | undefined
  function previewDrop(move: Game['history'][number]['move']) {
    const copy = new Game()
    copy.pos = g.pos.clone()
    copy.pos.play(move)
    if (g.promotion) copy.pos.board.set(move.to, { role: 'pawn', color: g.pos.turn })
    dropped = copy
  }
  const cancelDrag = () => { press = drag = undefined }
  function redrawInput() {
    dirty = true
    redraw()
  }
  let motion: Sequence | undefined,
    startAt: number | undefined,
    lastFrame = -1
  let shownClocks: string | undefined
  let shownPanel = 0
  let cpuAt: number | undefined

  function command(k: string) {
    if (!k) return
    cancelDrag()
    if (k === 'escape') {
      if (!menu.sheet || menu.sheet === 'lobby') fics?.cancelSeek()
      g.clearInput()
      if (!fics?.awaitingMove) dropped = undefined
      menu.close()
      cursor = false
      return
    }
    if (g.promotion) {
      if (k === 'left' || k === 'right') {
        menu.role = (menu.role + (k === 'left' ? 3 : 1)) % promotions.length
        return
      }
      const promotion = promotions[k === 'enter' ? menu.role : k.length === 1 ? 'qrbn'.indexOf(k) : -1]
      if (promotion) {
        const previous = g.history.at(-1)
        const move = { ...g.promotion, promotion }
        g.promote(promotion)
        menu.close()
        if (dropped) {
          if (fics?.awaitingMove) previewDrop(move)
          else dropped = undefined
        } else if (previous !== g.history.at(-1)) begin()
      }
      return
    }
    if (k === 'dismiss') { menu.close(); return }
    if (menu.sheet === 'result') {
      if (k === 'again' || k === 'enter') {
        menu.close()
        if (fics) menu.sheet = 'lobby'
        else {
          g.reset()
          motion = cpuAt = undefined
        }
      }
      return
    }
    if (k === 'local' && fics) {
      menu.close()
      if (fics.phase === 'playing') menu.sheet = 'leave'
      else onMode?.('otb')
      return
    }
    if (menu.sheet === 'leave' && (k === 'leave' || k === 'enter')) {
      fics?.resign()
      menu.close()
      onMode?.('otb')
      return
    }
    if (fics && menu.sheet === 'lobby') {
      if (k === 'left' || k === 'right') k = blitzControls[(blitzControls.indexOf(fics.control) + (k === 'left' ? 3 : 1)) % blitzControls.length]
      if (isBlitzControl(k) && fics.phase !== 'playing' && fics.phase !== 'seeking') fics.control = k
      if (k === 'o' || k === 'enter') {
        if (fics.phase === 'seeking') fics.cancelSeek()
        else if (fics.phase !== 'playing') fics.seek()
        else menu.close()
      }
      return
    }
    if (fics && menu.sheet === 'resign' && (k === 'enter' || k === 'resign')) {
      fics.resign()
      menu.close()
      return
    }
    if (menu.sheet === 'new' && k === 'enter') k = 'confirm'
    if (menu.sheet && k !== 'confirm') {
      menu.close()
      return
    }
    menu.close()
    if (k === 'q' && typeof self === 'undefined') {
      quit()
      return
    }
    if (k === 'g') {
      if (fics) menu.sheet = 'lobby'
      else onMode?.('fics')
      return
    }
    if (fics && k === 'o') {
      if (fics.phase === 'seeking') fics.cancelSeek()
      else fics.seek()
      return
    }
    if (fics && k === 'r' && fics.phase === 'playing') {
      menu.sheet = 'resign'
      return
    }
    if (fics && ['u', 'n', 'confirm', 'm', 'l', 'p', 's', 'k'].includes(k)) return
    if (k === 'u' || k === 'n' || k === 'confirm') {
      if (k === 'n' && g.history.length) {
        menu.sheet = 'new'
        return
      }
      if (k === 'u') g.undo()
      else g.reset()
      motion = cpuAt = undefined
      cursor = false
    } else if (k === '?') menu.sheet = 'help'
    else if (k === 'h') menu.sheet = 'record'
    else if (k === 'm') {
      g.mode = g.mode === 'CPU' ? '2P' : 'CPU'
      g.selected = undefined
    } else if (k === 'l') g.depth = (g.depth % 3) + 1
    else if (k === '2' || k === '3' || k === 'v') {
      const flat = k === 'v' ? !g.flat : k === '2'
      // The move is already committed. A change of board finishes its playback.
      if (g.flat !== flat) {
        g.flat = flat
        motion = undefined
      }
    } else if (['p', 's', 'k'].includes(k)) g.depth = 'psk'.indexOf(k) + 1
    else if (k === 'b') g.battle = !g.battle
    else if (k === 'f') g.flip = !g.flip
    else if ((!motion || g.flat || fics) && !cpuTurn() && g.canSelect()) {
      if (k === 'enter' || k === 'space') {
        cursor = true
        select(g.cursor)
      } else if (['up', 'down', 'left', 'right'].includes(k)) {
        const s = orient(g.cursor, g.flip)
        const u = (s % 8) + (k === 'right' ? 1 : k === 'left' ? -1 : 0)
        const v = (s >> 3) + (k === 'up' ? 1 : k === 'down' ? -1 : 0)
        if (u >= 0 && u < 8 && v >= 0 && v < 8) g.cursor = orient(8 * v + u, g.flip)
        cursor = true
      }
    }
  }

  function cpuTurn() {
    return g.mode === 'CPU' && g.pos.turn === 'black' && !g.status()
  }

  function begin() {
    motion = sequence(g.history.at(-1)!, g.battle, g.flat)
    startAt = cpuAt = undefined
    lastFrame = -1
    cursor = false
  }

  function select(square: number, snap = false) {
    if (g.flat || fics) motion = undefined
    const before = g.history.length
    const from = g.selected
    g.choose(square)
    if (g.promotion) {
      menu.sheet = 'promote'
      menu.role = 0
    }
    if (snap && from !== undefined && (fics?.awaitingMove || (g.promotion && g.pos.turn === g.pos.board.get(from)?.color))) {
      previewDrop({ from, to: square, promotion: g.promotion ? 'queen' : undefined })
    }
    if (before !== g.history.length && !snap) begin()
  }

  function squaresAt(x: number, y: number) {
    const cell = g.flat ? flatHit(x, y, scene.width) : hit(x, y, scene)
    const floor = cell === undefined ? undefined : orient(cell, g.flip)
    const id = g.flat ? -1 : scene.ids[y * scene.width + x]
    return { cell, floor, piece: id >= 0 ? id : undefined }
  }

  function dropTarget(x: number, y: number, from: number) {
    const { floor, piece } = squaresAt(x, y)
    const options = g.destinations(from)
    if (floor !== undefined && options.includes(floor)) return floor
    if (piece !== undefined && options.includes(piece) && g.isCapture(from, piece)) return piece
  }

  function pointer(x: number, y: number, action: 'press' | 'release' | 'move') {
    const px = Math.floor(x / frame.scale), py = Math.floor(y / frame.scale)
    if (desk && frame.desk && !press) {
      const r = frame.desk
      const inside = contains(r, x, y)
      if (inside || desk.pressing) {
        if (action === 'press' && menu.open >= 0) { menu.close(); redrawInput() }
        desk.pointer(px - r.x/frame.scale, py - r.y/frame.scale, action)
        return
      }
    }
    if (x < 0 || x >= scene.width || y < 0 || y >= scene.height) {
      if (action !== 'move' && press) { cancelDrag(); redrawInput() }
      if (action === 'press') {
        if (record && contains(frame.record, x, y) && !menu.sheet && !desk?.study) {
          const key = record.hit(px - frame.record.x/frame.scale, py - frame.record.y/frame.scale)
          if (key === 'desk') desk?.toggle()
          else if (key) { command(key); onChanges?.(); redrawInput() }
        }
      }
      return
    }

    // A captured drag belongs to the board, even if it crosses a menu.
    if (press && action !== 'press') {
      const { x: sx, y: sy, from, tapAgain } = press
      const farEnough = Math.hypot(x - sx, y - sy) >= 8
      if (!g.canSelect() || !g.canPick(from) || g.selected !== from) {
        cancelDrag()
        redrawInput()
        return
      }
      if (action === 'move') {
        if (!drag && !farEnough) return
        drag = { from, dx: x - sx, dy: y - sy, target: dropTarget(x, y, from) }
        redrawInput()
        return
      }
      const target = farEnough || drag ? dropTarget(x, y, from) : tapAgain ? from : undefined
      const snap = farEnough || !!drag
      cancelDrag()
      if (target !== undefined) select(target, snap)
      onChanges?.()
      redrawInput()
      return
    }
    if (desk && action === 'press' && py < 21 && px >= menu.deskLeft) {
      desk.toggle()
      return
    }
    if (desk?.study && py >= 22) {
      if (action === 'press') {
        const cell = g.flat ? flatHit(x, y, scene.width) : hit(x, y, scene)
        if (cell !== undefined) desk.puzzleSquare(orient(cell, g.flip))
      }
      return
    }
    if (desk?.study && action === 'press') desk.action('home')
    const prev = menu.open,
      hover = menu.hover
    const result = menu.pointer(g, px, py, action)
    if (result !== undefined) {
      if (!result && prev === menu.open && hover === menu.hover) return
      command(result)
    } else {
      if (action !== 'press' || (motion && !g.flat && !fics) || cpuTurn() || !g.canSelect()) return
      const { cell, floor, piece } = squaresAt(x, y)
      const options = g.selected === undefined ? [] : g.destinations(g.selected)
      let square = floor
      if (piece !== undefined && (floor === undefined || !options.includes(floor))) {
        const p = cell === undefined ? undefined : center(cell, scene)
        if (!p || floor === undefined || !g.pos.board.occupied.has(floor) || Math.hypot(x - p.x, y - p.y) > 10)
          square = piece
      }
      cursor = false
      if (square === undefined) g.clearInput()
      else if (square === g.selected) press = { from: square, x, y, tapAgain: true }
      else {
        select(square)
        if (g.selected === square && g.canPick(square)) press = { from: square, x, y, tapAgain: false }
      }
    }
    onChanges?.()
    redrawInput()
  }

  function view(f: Frame) {
    redraw = f.redraw
    if (desk && (sizeChanged || flat !== g.flat || !!frame.desk !== desk.open)) {
      frame = arrange(screen, g.flat, desk.open)
      desk.cancelPress()
      flat = g.flat
      sizeChanged = false
      cancelDrag()
      menu.open = menu.hover = -1
      if (scene.width !== frame.board.width || scene.height !== frame.board.height)
        scene = new Scene(frame.board.width, frame.board.height)
      const scale = frame.scale
      overlay = scale === 2 ? new Surface(scene.width/scale, scene.height/scale) : undefined
      record = frame.record && new RecordPanel(frame.record.width/scale, frame.record.height/scale)
      rgba = new Uint8Array(frame.width * frame.height * 4)
      onLayout?.(frame)
      dirty = true
    }
    const now = clock()
    if (motion) {
      startAt ??= f.time
      if (f.time - startAt >= motion.duration) {
        motion = undefined
        dirty = true
      }
    }
    if (!desk?.study && !motion && !menu.sheet && menu.open === -1 && cpuTurn()) {
      cpuAt ??= f.time + 250
      if (f.time >= cpuAt) {
        const reply = computer(g.pos, g.depth)
        if (reply && g.play(reply)) {
          begin()
          startAt = f.time
          onChanges?.()
        }
      }
    } else cpuAt = undefined
    const result = g.result()
    if (result?.title !== seenResult?.title || result?.detail !== seenResult?.detail) {
      resultShown = false
      seenResult = result
      dirty = true
    }
    if (!result && menu.sheet === 'result') menu.close()
    if (result && !resultShown && !motion && (!menu.sheet || menu.sheet === 'lobby' || menu.sheet === 'resign' || menu.sheet === 'leave')) {
      menu.close()
      menu.sheet = 'result'
      resultShown = dirty = true
    }
    const elapsed = f.time - (startAt ?? f.time)
    const tick = Math.floor(elapsed / (g.flat ? 24 : 40))
    const clocks = fics?.clocks()
    const clockKey = clocks && clocks.white + '/' + clocks.black + '/' + clocks.turn
    const panelTick = desk?.tick(Date.now()) ?? 0
    const repaint = dirty || clockKey !== shownClocks || minute !== now.getMinutes() || (motion && lastFrame !== tick)
    if (repaint) {
      const board = desk?.board ?? g
      if (dropped && !g.promotion && !fics?.awaitingMove) dropped = undefined
      if (dropped && !desk?.study) {
        dropped.flat = g.flat
        dropped.flip = g.flip
        scene.paint(dropped)
      } else scene.paint(board, !desk?.study && cursor, desk?.study ? undefined : motion, elapsed, desk?.study ? undefined : drag)
      overlay?.bits.fill(CLEAR)
      menu.draw(overlay ?? scene, board, now, !desk?.study && !!motion, clocks, desk && { open: desk.open, study: !!desk.study })
      shownClocks = clockKey
      scene.rgba(rgba, frame.width)
      if (overlay) compose(overlay)
      if (record && frame.record) {
        record.paint(board, !!desk?.open, !!desk?.study)
        compose(record, frame.record.x, frame.record.y)
      }
    }
    if (repaint || panelTick !== shownPanel) {
      shownPanel = panelTick
      const r = frame.desk
      if (r && desk) {
        const size = logical(r, frame.scale)
        compose(desk.draw(size.width, size.height), r.x, r.y)
      }
      updateImage(image, rgba, frame.width, frame.height)
      minute = now.getMinutes()
      lastFrame = tick
      dirty = false
    }
    drawImage(f, desk ? { x: 0, y: 0, columns: W / 8, rows: H / 16 } : viewport(f), image)
    if (motion || cpuAt !== undefined) f.animate()
  }

  const opts: AppOptions = {
    view,
    mouse: true,
    keys(key, f) {
      const m = key.mouse
      if (m) {
        const rect = viewport(f)
        if (m.button === 'left' || m.action === 'move') {
          const x = Math.floor(((m.x - rect.x + 0.5) * W) / rect.columns)
          const y = Math.floor(((m.y - rect.y + 0.5) * H) / rect.rows)
          pointer(x, y, m.action === 'release' ? 'release' : m.action === 'press' ? 'press' : 'move')
        }
        return true
      }
      if (key.ctrl || key.alt) return false
      command(key.base)
      onChanges?.()
      dirty = true
      return true
    },
  }
  return {
    ...opts,
    invalidate() {
      dirty = true
      redraw()
    },
    invoke(key: string) {
      cancelDrag()
      if (!g.promotion && key !== 'escape') menu.close()
      command(key)
      onChanges?.()
      dirty = true
      redraw()
    },
    pointer,
    setViewport(view: Extent) {
      if (screen.width === view.width && screen.height === view.height) return
      screen = view
      sizeChanged = true
      redraw()
    },
    sync(previous: (typeof g.history)[number] | undefined, direct = false) {
      if (direct) { cancelDrag(); menu.close() }
      if (fics?.phase === 'playing' && menu.sheet === 'lobby') menu.close()
      if (!g.promotion && menu.sheet === 'promote') menu.close()
      if (press && (!g.canSelect() || g.selected !== press.from || !g.canPick(press.from))) cancelDrag()
      const last = g.history.at(-1)
      if (last && previous !== last) {
        if (!press && !(dropped && last.pos.turn === fics?.side)) begin()
      } else if (!g.history.length) motion = undefined
      if (!fics?.awaitingMove && !g.promotion) dropped = undefined
      dirty = true
      redraw()
    },
    bindQuit(stop: () => void) {
      quit = stop
    },
  }
}

export function start(flat = false, onLayout?: (frame: Layout) => void, g = new Game(), onChanges?: () => void, onMode?: (mode: PlayMode) => void, desk?: Desk, initialView: Extent = classic) {
  const fics = g instanceof FicsGame ? g : undefined
  g.flat = flat
  const opts = options(g, undefined, onLayout, onChanges, onMode, desk, initialView)
  const app = runApp(opts)
  const timer = setInterval(app.redraw, fics ? 100 : 15000)
  if (desk) {
    // Wake the terminal only for visible activity or a caret blink.
    let tick = 0
    const panelTimer = setInterval(() => {
      const next = desk.tick(Date.now())
      if (tick !== next) { tick = next; app.redraw() }
    }, 125)
    void app.done().then(() => clearInterval(panelTimer))
  }
  opts.bindQuit(app.stop)
  void app.done().then(() => clearInterval(timer))
  return { ...app, invalidate: opts.invalidate, invoke: opts.invoke, sync: opts.sync, pointer: opts.pointer, setViewport: opts.setViewport }
}
